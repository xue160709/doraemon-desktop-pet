// Restrict the UI to state changes and, by separate opt-in, the first
// structured question. No free-form tool output can become a link.
use super::{Kind::*, Signal, Source, Source::*};
use serde_json::Value;
use time::{format_description::well_known::Rfc3339, OffsetDateTime};

pub(super) fn timestamp(v: &Value) -> Option<u64> {
    let field = v
        .get("timestamp")
        .or_else(|| v.get("created_at"))
        .or_else(|| v.get("time"))?;
    if let Some(ms) = field.as_u64() {
        return Some(if ms < 10_000_000_000 { ms * 1000 } else { ms });
    }
    (OffsetDateTime::parse(field.as_str()?, &Rfc3339)
        .ok()?
        .unix_timestamp_nanos()
        / 1_000_000)
        .try_into()
        .ok()
}

fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key].as_str().unwrap_or("")
}

fn question(name: &str) -> bool {
    matches!(
        name.rsplit('.').next().unwrap_or(""),
        "request_user_input"
            | "request_user_input_async"
            | "AskUserQuestion"
            | "ask_question"
            | "ask_user_question"
    )
}

fn excerpt(source: Source, v: &Value, id: &str) -> Option<String> {
    let arg = match source {
        Codex if v["type"] == "event_msg" => &v["payload"],
        Codex => &v["payload"]["arguments"],
        Claude => &v["message"]["content"]
            .as_array()?
            .iter()
            .find(|b| b["type"] == "tool_use" && b["id"] == id && question(text(b, "name")))?
            ["input"],
        Antigravity => &v["tool_calls"]
            .as_array()?
            .iter()
            .find(|b| question(text(b, "name")))?["args"],
        Deepseek => &v["data"]["arguments"],
        _ => return None,
    };
    let parsed: Value;
    let input = if let Some(raw) = arg.as_str() {
        if raw.len() > 65536 {
            return None;
        }
        parsed = serde_json::from_str(raw).ok()?;
        &parsed
    } else {
        arg
    };
    let first = input
        .get("questions")
        .or_else(|| input.get("Questions"))?
        .as_array()?
        .first()?;
    let s = first
        .get("question")
        .or_else(|| first.get("Question"))?
        .as_str()?;
    // Exclude invisible direction overrides and flatten whitespace. Bound
    // both work and output without cutting through UTF-8 code points.
    let clean: String = s
        .chars()
        .take(512)
        .filter(|c| !matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let clean = clean.split_whitespace().collect::<Vec<_>>().join(" ");
    if clean.is_empty() {
        return None;
    }
    if clean.chars().count() > 72 {
        Some(clean.chars().take(71).chain(['…']).collect())
    } else {
        Some(clean)
    }
}

pub(super) fn record(
    source: Source,
    session: &str,
    v: &Value,
    at: u64,
    previews: bool,
    out: &mut Vec<Signal>,
) {
    let mut emit = |kind, id: &str| {
        let mut signal = Signal::new(source, session, kind, id, at);
        if previews && matches!(kind, Question | AsyncQuestion) {
            signal.excerpt = excerpt(source, v, id);
        }
        out.push(signal)
    };
    let ty = text(v, "type");
    let p = &v["payload"];
    match source {
        Codex if ty == "event_msg" => match text(p, "type") {
            "task_started" => emit(Start, ""),
            "task_complete" => emit(
                if p["error"].is_object() || p["error"].is_string() {
                    Failed
                } else {
                    Finished
                },
                "",
            ),
            "turn_aborted" => emit(Cancelled, ""),
            "user_message" => emit(Reply, ""),
            "request_user_input" if !text(p, "call_id").is_empty() => {
                emit(Question, text(p, "call_id"))
            }
            _ => {}
        },
        Codex if ty == "retained_context" && p["type"] == "verified_answer" => {
            emit(Resolved, text(p, "call_id"))
        }
        Codex if ty == "response_item" => match text(p, "type") {
            "function_call" | "custom_tool_call" => {
                let name = text(p, "name");
                if question(name) {
                    emit(
                        if name.ends_with("_async") {
                            AsyncQuestion
                        } else {
                            Question
                        },
                        text(p, "call_id"),
                    )
                } else {
                    emit(Work, "")
                }
            }
            // Async request tools return "accepted" immediately. Only a later
            // user response, cancellation or explicit resolution closes those.
            "function_call_output" | "custom_tool_call_output" => {
                let output = text(p, "output");
                let rejected = output.len() < 2048
                    && output.contains("\"accepted\"")
                    && serde_json::from_str::<Value>(output)
                        .is_ok_and(|item| item["accepted"] == false);
                emit(
                    if rejected { Resolved } else { ResultReady },
                    text(p, "call_id"),
                )
            }
            "message" if text(p, "role") == "user" => emit(Reply, ""),
            _ => {}
        },
        Claude if v["isSidechain"] != true => {
            let m = &v["message"];
            let parts = m["content"].as_array().map_or(&[][..], Vec::as_slice);
            match ty {
                "user" => {
                    let mut tool = false;
                    for b in parts.iter().filter(|b| b["type"] == "tool_result") {
                        tool = true;
                        emit(Resolved, text(b, "tool_use_id"));
                    }
                    if !tool && v["isMeta"] != true {
                        emit(Start, "")
                    }
                }
                "assistant" if v["isApiErrorMessage"] == true => emit(Failed, ""),
                "assistant" if m["stop_reason"] == "end_turn" => emit(Finished, ""),
                "assistant" if m["stop_reason"] == "max_tokens" => emit(Failed, ""),
                "assistant" => {
                    emit(Work, "");
                    for b in parts
                        .iter()
                        .filter(|b| b["type"] == "tool_use" && question(text(b, "name")))
                    {
                        emit(Question, text(b, "id"))
                    }
                }
                _ => {}
            }
        }
        Antigravity => match ty {
            "USER_INPUT" => emit(Start, ""),
            "PLANNER_RESPONSE" => {
                let calls = v["tool_calls"].as_array().map_or(&[][..], Vec::as_slice);
                if v["status"] == "ERROR" {
                    emit(Failed, "")
                } else if calls.iter().any(|b| question(text(b, "name"))) {
                    emit(Question, "ask_question")
                } else if v["status"] == "DONE" && calls.is_empty() && v["content"].is_string() {
                    emit(Finished, "")
                } else {
                    // A new invocation after the blocking question resumes work.
                    emit(Resolved, "ask_question");
                    emit(Work, "")
                }
            }
            _ => {}
        },
        Deepseek => {
            let d = &v["data"];
            match ty {
                "turn/start" => emit(Start, ""),
                "turn/end" => emit(
                    match text(&d["reason"], "kind") {
                        "completed" => Finished,
                        "aborted" | "interrupted" | "forked" => Cancelled,
                        _ => Failed,
                    },
                    "",
                ),
                "approval/asked" => emit(Approval, text(d, "id")),
                "approval/decided" => emit(Resolved, text(d, "id")),
                "tool/call" if d["name"] == "ask_user_question" => {
                    emit(Question, text(d, "callId"))
                }
                "tool/call" => emit(Work, ""),
                "tool/result" => {
                    let m = &d["message"];
                    let id = text(m, "toolCallId");
                    // A timed question can remain answerable after turn/end.
                    let pending = d["error"]["code"] == "TOOL_OUTCOME_UNKNOWN"
                        || pending_result(&m["content"]);
                    emit(if pending { Continued } else { ResultReady }, id)
                }
                "tool/ptc-dispatch"
                    if d["name"] == "ask_user_question" && pending_result(&d["content"]) =>
                {
                    emit(AsyncQuestion, text(d, "subCallId"))
                }
                "user/message" if d["source"]["kind"] == "user-question-reply" => {
                    emit(Resolved, text(&d["source"], "callId"))
                }
                _ => {}
            }
        }
        _ => {}
    }
}

fn pending_result(content: &Value) -> bool {
    content.as_array().into_iter().flatten().any(|b| {
        let s = text(b, "text");
        s.len() < 4096
            && s.contains("pending")
            && serde_json::from_str::<Value>(s).is_ok_and(|v| v["pending"] == true)
    })
}

// Supplemental hooks never decide an approval or supply an answer.
pub(super) fn hook(source: Source, v: &Value, at: u64) -> Option<Signal> {
    let ag = source == Antigravity;
    let session = v[if ag { "conversationId" } else { "session_id" }].as_str()?;
    if session.is_empty() || !matches!(source, Claude | Codex | Antigravity) {
        return None;
    }
    let event = text(
        v,
        if ag {
            "hookEventName"
        } else {
            "hook_event_name"
        },
    );
    let tool = if ag {
        text(&v["toolCall"], "name")
    } else {
        text(v, "tool_name")
    };
    let mut id = if ag {
        "ask_question"
    } else {
        text(v, "tool_use_id")
    };
    // PermissionRequest may omit tool_use_id, even when the matching
    // PostToolUse supplies it. Use the same fallback on both sides.
    let kind = match event {
        "PermissionRequest" if !question(tool) => {
            id = tool;
            Approval
        }
        "PreToolUse" if question(tool) => {
            if tool.ends_with("_async") {
                AsyncQuestion
            } else {
                Question
            }
        }
        "PostToolUse" | "PostToolUseFailure" | "PermissionDenied" => {
            if !question(tool) {
                id = tool
            }
            ResultReady
        }
        "PreInvocation" | "UserPromptSubmit" => Work,
        "Stop" => match text(v, "terminationReason") {
            "USER_CANCELED" => Cancelled,
            "ERROR"
            | "MAX_INVOCATIONS"
            | "MAX_FORCED_INVOCATIONS"
            | "MAX_TOKEN_BUDGET_EXCEEDED" => Failed,
            _ => Finished,
        },
        "StopFailure" => Failed,
        "Interrupt" | "SessionEnd" => Cancelled,
        _ => return None,
    };
    Some(Signal::new(source, session, kind, id, at))
}
