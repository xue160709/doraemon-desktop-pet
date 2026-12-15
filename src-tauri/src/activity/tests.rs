use super::{Kind::*, *};
use serde_json::{json, Value};
use std::{fs, io::Write, thread, time::Duration};

fn parse(source: Source, records: Vec<Value>) -> Vec<Kind> {
    let mut out = Vec::new();
    for v in records {
        events::record(source, "private-id", &v, 42, false, &mut out)
    }
    let data = serde_json::to_string(&out).unwrap();
    assert!(!data.contains("private") && !data.contains("secret"));
    out.into_iter().map(|e| e.kind).collect()
}
#[test]
fn codex_cli_desktop_and_failures() {
    let sequence = parse(
        Codex,
        vec![
            json!({"type":"event_msg","payload":{"type":"task_started"}}),
            json!({"type":"response_item","payload":{"type":"function_call","name":"functions.request_user_input_async","call_id":"private","arguments":"secret"}}),
            json!({"type":"response_item","payload":{"type":"function_call_output","call_id":"private","output":"{\"accepted\":true}"}}),
            json!({"type":"retained_context","payload":{"type":"verified_answer","call_id":"private"}}),
            json!({"type":"response_item","payload":{"type":"message","role":"user","content":"secret"}}),
            json!({"type":"event_msg","payload":{"type":"task_complete","error":{"message":"secret"}}}),
            json!({"type":"event_msg","payload":{"type":"turn_aborted"}}),
        ],
    );
    assert_eq!(
        sequence,
        [
            Start,
            AsyncQuestion,
            ResultReady,
            Resolved,
            Reply,
            Failed,
            Cancelled
        ]
    );
    assert!(thread_id("01234567-89ab-7cde-8123-456789abcdef"));
    assert!(!thread_id("../../fake"));
    assert_eq!(
        parse(
            Codex,
            vec![
                json!({"type":"response_item","payload":{"type":"function_call_output","call_id":"test","output":"{\"accepted\":false}"}})
            ]
        ),
        [Resolved]
    );
    assert_eq!(
        events::timestamp(&json!({"timestamp":"2026-12-15T08:00:00.000Z"})),
        Some(1797321600000)
    );
}
#[test]
fn excerpts_require_consent_and_only_use_the_first_question() {
    let q = json!({"questions":[{"question":"  选哪种\n主题？","options":[{"label":"do-not-show"}]},{"question":"do-not-show"}]});
    for (src, v) in [
        (
            Codex,
            json!({"type":"response_item","payload":{"type":"function_call","name":"request_user_input_async","call_id":"q","arguments":q.to_string()}}),
        ),
        (
            Claude,
            json!({"type":"assistant","message":{"content":[{"type":"tool_use","name":"AskUserQuestion","id":"q","input":q}]}}),
        ),
        (
            Antigravity,
            json!({"type":"PLANNER_RESPONSE","tool_calls":[{"name":"ask_question","args":{"Questions":[{"Question":"选哪种 主题？"}]}}]}),
        ),
        (
            Deepseek,
            json!({"type":"tool/call","data":{"name":"ask_user_question","callId":"q","arguments":q.to_string()}}),
        ),
    ] {
        let mut signals = vec![];
        events::record(src, "private", &v, 42, false, &mut signals);
        let disabled = serde_json::to_string(&signals).unwrap();
        assert!(!disabled.contains("excerpt") && !disabled.contains("主题"));
        signals.clear();
        events::record(src, "private", &v, 42, true, &mut signals);
        let item = signals
            .iter()
            .find(|s| matches!(s.kind, Question | AsyncQuestion))
            .unwrap();
        assert_eq!(item.excerpt.as_deref(), Some("选哪种 主题？"));
        let raw = serde_json::to_string(item).unwrap();
        assert!(!raw.contains("do-not-show"));
        assert!(serde_json::from_str::<Signal>(&raw)
            .unwrap()
            .excerpt
            .is_none());
    }
    let mut signals = vec![];
    let long = json!({"type":"response_item","payload":{"type":"function_call","name":"request_user_input","call_id":"q",
        "arguments":{"questions":[{"question":"月".repeat(200)}]}}});
    events::record(Codex, "private", &long, 42, true, &mut signals);
    let text = signals[0].excerpt.as_ref().unwrap();
    assert_eq!(text.chars().count(), 72);
    assert!(text.ends_with('…'));
}

#[test]
fn approvals_without_tool_id_can_close() {
    for src in [Codex, Claude] {
        let ask = events::hook(
            src,
            &json!({"session_id":"s","hook_event_name":"PermissionRequest","tool_name":"Bash"}),
            1,
        )
        .unwrap();
        let answer=events::hook(src,&json!({"session_id":"s","hook_event_name":"PostToolUse","tool_name":"Bash","tool_use_id":"id"}),2).unwrap();
        assert_eq!(ask.kind, Approval);
        assert_eq!(answer.kind, ResultReady);
        assert_eq!(ask.request, answer.request);
    }
}
#[test]
fn claude_questions_sidechains_and_ends() {
    assert_eq!(
        parse(
            Claude,
            vec![
                json!({"type":"user","message":{"content":"secret"}}),
                json!({"type":"assistant","message":{"stop_reason":"tool_use","content":[{"type":"tool_use","name":"AskUserQuestion","id":"private","input":"secret"}]}}),
                json!({"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"private","content":"secret"}]}}),
                json!({"type":"assistant","message":{"stop_reason":"end_turn"},"isSidechain":true}),
                json!({"type":"assistant","message":{"stop_reason":"end_turn"}}),
                json!({"type":"assistant","isApiErrorMessage":true}),
            ]
        ),
        [Start, Work, Question, Resolved, Finished, Failed]
    )
}
#[test]
fn antigravity_app_cli() {
    assert_eq!(
        parse(
            Antigravity,
            vec![
                json!({"type":"USER_INPUT","content":"secret"}),
                json!({"type":"PLANNER_RESPONSE","tool_calls":[{"name":"ask_question","args":"secret"}]}),
                json!({"type":"GENERIC","status":"ERROR","content":"secret"}),
                json!({"type":"PLANNER_RESPONSE","status":"DONE","content":"secret"}),
            ]
        ),
        [Start, Question, Finished]
    );
    for (why, kind) in [
        ("ERROR", Failed),
        ("USER_CANCELED", Cancelled),
        ("NO_TOOL_CALL", Finished),
    ] {
        assert_eq!(
            events::hook(
                Antigravity,
                &json!({"conversationId":"private","hookEventName":"Stop","terminationReason":why}),
                1
            )
            .unwrap()
            .kind,
            kind
        );
    }
}
#[test]
fn dsh_pending_reply_crosses_turn_boundary() {
    assert_eq!(
        parse(
            Deepseek,
            vec![
                json!({"type":"turn/start"}),
                json!({"type":"approval/asked","data":{"id":"private"}}),
                json!({"type":"approval/decided","data":{"id":"private"}}),
                json!({"type":"tool/call","data":{"name":"ask_user_question","callId":"private"}}),
                json!({"type":"tool/result","data":{"message":{"toolCallId":"private","content":[{"type":"text","text":"{\"pending\":true}"}]}}}),
                json!({"type":"turn/end","data":{"reason":{"kind":"completed"}}}),
                json!({"type":"user/message","data":{"source":{"kind":"user-question-reply","callId":"private"}}}),
            ]
        ),
        [Start, Approval, Resolved, Question, Continued, Finished, Resolved]
    );
}

// Run the OS watcher on real files, including a split frame, rather than
// directly calling its callback. No credentials or personal sessions needed.
#[test]
#[ignore = "needs native file change notifications"]
fn changed_sessions_only() {
    let temp = tempfile::tempdir().unwrap();
    for (src, rel, record) in [
        (
            Codex,
            "2026/12/15/rollout-2026-12-15T16-00-00-01234567-89ab-7cde-8123-456789abcdef.jsonl",
            json!({"type":"response_item","payload":{"type":"function_call","name":"request_user_input","call_id":"secret"}}),
        ),
        (
            Claude,
            "project/id.jsonl",
            json!({"type":"assistant","message":{"content":[{"type":"tool_use","name":"AskUserQuestion","id":"secret"}]}}),
        ),
        (
            Antigravity,
            "id/.system_generated/logs/transcript.jsonl",
            json!({"type":"PLANNER_RESPONSE","tool_calls":[{"name":"ask_question"}]}),
        ),
        (
            Deepseek,
            "project/id/session.v4.jsonl.zstd",
            json!({"type":"tool/call","data":{"name":"ask_user_question","callId":"secret"}}),
        ),
    ] {
        let root = temp.path().join(format!("{src:?}"));
        let path = root.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let encode = |at| {
            let mut v = record.clone();
            v["time"] = json!(at);
            let bytes = format!("{v}\n").into_bytes();
            if src == Deepseek {
                zstd::bulk::compress(&bytes, 1).unwrap()
            } else {
                bytes
            }
        };
        let mut file = fs::File::create(&path).unwrap();
        let now = now_ms();
        file.write_all(&encode(now - 120000)).unwrap();
        let mut watcher = logs::Follow::start(&root, src, now).unwrap();
        let mut events = vec![];
        let b = encode(now);
        file.write_all(&b[..b.len() / 2]).unwrap();
        thread::sleep(Duration::from_millis(300));
        assert!(watcher.drain(src, now_ms(), false, &mut events));
        assert!(events.is_empty());
        file.write_all(&b[b.len() / 2..]).unwrap();
        drop(file);
        for _ in 0..50 {
            thread::sleep(Duration::from_millis(100));
            assert!(watcher.drain(src, now_ms(), false, &mut events));
            if !events.is_empty() {
                break;
            }
        }
        assert_eq!(
            events.iter().filter(|e| e.kind == Question).count(),
            1,
            "{src:?}"
        );
        assert!(!serde_json::to_string(&events).unwrap().contains("secret"));
        assert!(watcher.drain(src, now_ms(), false, &mut events));
        assert_eq!(events.iter().filter(|e| e.kind == Question).count(), 1);
        eprintln!("{src:?}: one question, no duplicate or historical replay");
    }
}

#[test]
#[ignore = "requires interactive desktop"]
fn desktop_probes() {
    let mut s = Snapshot::default();
    platform::read(&HashSet::from([Wechat, Feishu, Music]), &mut s);
    assert_eq!(s.status.len(), 3);
    eprintln!("OS probes (no counts or titles): {:?}", s.status);
    assert_eq!(s.status[&Music], "ready")
}
