// Optional, explicit add/remove for the three command-hook clients. Signalling
// uses the pet executable in CLI mode; no shell server, Node or Python needed.
use super::{events, home, now_ms, Activity, Signal, Source, Source::*};
use serde_json::{json, Value};
use std::{
    env, fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
};
use tauri::WebviewWindow;

const SWITCH: &str = "--dora-pet-hook";
const GROUP: &str = "dora-desktop-pet";
fn slug(src: Source) -> Option<&'static str> {
    match src {
        Codex => Some("codex"),
        Claude => Some("claude"),
        Antigravity => Some("antigravity"),
        _ => None,
    }
}
fn queue(root: &Path, src: Source) -> PathBuf {
    root.join(".dora-pet").join(slug(src).expect("hook source"))
}
fn file(root: &Path, src: Source) -> PathBuf {
    let config = |key: &str, dir: &str| {
        env::var_os(key)
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .unwrap_or_else(|| root.join(dir))
    };
    match src {
        Codex => config("CODEX_HOME", ".codex").join("hooks.json"),
        Claude => config("CLAUDE_CONFIG_DIR", ".claude").join("settings.json"),
        Antigravity => root.join(".gemini/config/hooks.json"),
        _ => unreachable!(),
    }
}

// Show the actual settings location to the caller before it asks for a
// write. Keep the home path and custom directory names out of the webview.
fn location(src: Source) -> &'static str {
    let custom = |key| env::var_os(key).is_some_and(|p| Path::new(&p).is_absolute());
    match src {
        Codex if custom("CODEX_HOME") => "$CODEX_HOME/hooks.json",
        Claude if custom("CLAUDE_CONFIG_DIR") => "$CLAUDE_CONFIG_DIR/settings.json",
        Codex => "~/.codex/hooks.json",
        Claude => "~/.claude/settings.json",
        Antigravity => "~/.gemini/config/hooks.json",
        _ => unreachable!(),
    }
}

fn definition(src: Source, exe: &str) -> io::Result<Value> {
    if exe.contains(['\n', '\r', '"', '`', '$', '%', '!']) {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let command = format!("\"{exe}\" {SWITCH} {}", slug(src).unwrap());
    let handler = json!({"type":"command","command":command,"timeout":2});
    if src == Antigravity {
        let ask = json!([{"matcher":"^ask_question$","hooks":[handler]}]);
        return Ok(
            json!({"PreInvocation":[handler],"PreToolUse":ask,"PostToolUse":ask,"Stop":[handler]}),
        );
    }
    let pre = if src == Claude {
        "^AskUserQuestion$"
    } else {
        "^request_user_input(_async)?$"
    };
    let group = json!({"hooks":[handler]});
    let mut hooks = json!({
        "UserPromptSubmit":[group],"PermissionRequest":[group],
        "PreToolUse":[{"matcher":pre,"hooks":[handler]}],
        "PostToolUse":[group],"Stop":[group],"Interrupt":[group],
    });
    if src == Claude {
        hooks["PostToolUseFailure"] = json!([group]);
        hooks["StopFailure"] = json!([group]);
    }
    Ok(hooks)
}

// Match our entire generated entry, including its event and matcher. An old
// executable path can change, but never remove a group that a user extended.
fn owner_definition(group: &Value, src: Source) -> io::Result<Option<Value>> {
    let suffix = format!("\" {SWITCH} {}", slug(src).unwrap());
    for h in group["hooks"].as_array().into_iter().flatten() {
        let Some(cmd) = h["command"].as_str() else {
            continue;
        };
        if !cmd.contains(SWITCH) {
            continue;
        }
        let exe = cmd
            .strip_prefix('"')
            .and_then(|cmd| cmd.strip_suffix(&suffix))
            .ok_or(io::ErrorKind::InvalidData)?;
        return definition(src, exe).map(Some);
    }
    Ok(None)
}

// Reject malformed or conflicting files. Only our own groups are replaced,
// and the client (never this program) handles any hook trust decisions.
fn configure(path: &Path, src: Source, exe: &str, change: Option<bool>) -> io::Result<bool> {
    let invalid = || io::Error::from(io::ErrorKind::InvalidData);
    let existing = match path.symlink_metadata() {
        Ok(meta) if meta.is_file() && meta.len() <= 4_194_304 => Some(fs::read(path)?),
        Ok(_) => return Err(invalid()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => None,
        Err(e) => return Err(e),
    };
    let mut doc: Value = match &existing {
        Some(bytes) => serde_json::from_slice(bytes)?,
        None => json!({}),
    };
    let obj = doc.as_object_mut().ok_or_else(invalid)?;
    let definition = definition(src, exe)?;
    let mut found = false;
    if src == Antigravity {
        if let Some(saved) = obj.get(GROUP) {
            let expected = owner_definition(&saved["PreToolUse"][0], src)?.ok_or_else(invalid)?;
            if saved != &expected {
                return Err(invalid());
            }
            found = true;
        }
        if change == Some(true) {
            obj.insert(GROUP.into(), definition);
        } else if change == Some(false) {
            obj.remove(GROUP);
        }
    } else {
        let hooks = obj
            .entry("hooks")
            .or_insert_with(|| json!({}))
            .as_object_mut()
            .ok_or_else(invalid)?;
        for (event, groups) in definition.as_object().unwrap() {
            if let Some(list) = hooks.get_mut(event) {
                let arr = list.as_array_mut().ok_or_else(invalid)?;
                let before = arr.len();
                for i in (0..arr.len()).rev() {
                    if let Some(expected) = owner_definition(&arr[i], src)? {
                        if arr[i] != expected[event][0] {
                            return Err(invalid());
                        }
                        arr.remove(i);
                        found = true;
                    }
                }
                if before > 0 && arr.is_empty() && change == Some(false) {
                    hooks.remove(event);
                }
            }
            if change == Some(true) {
                hooks
                    .entry(event)
                    .or_insert_with(|| json!([]))
                    .as_array_mut()
                    .unwrap()
                    .push(groups[0].clone())
            }
        }
        if hooks.is_empty() {
            obj.remove("hooks");
        }
    }
    let Some(install) = change else {
        return Ok(found);
    };
    if !install && !found {
        return Ok(false);
    }
    let parent = path.parent().ok_or_else(invalid)?;
    fs::create_dir_all(parent)?;
    let mut temp = tempfile::NamedTempFile::new_in(parent)?;
    serde_json::to_writer_pretty(temp.as_file_mut(), &doc)?;
    temp.write_all(b"\n")?;
    temp.as_file().sync_all()?;
    if let Some(previous) = existing {
        if fs::read(path)? != previous {
            return Err(invalid());
        }
        temp.persist(path)?;
    } else {
        temp.persist_noclobber(path)?;
    }
    Ok(install)
}

#[tauri::command]
pub async fn activity_hooks(
    window: WebviewWindow,
    state: tauri::State<'_, Activity>,
    source: Source,
    enabled: Option<bool>,
) -> Result<(bool, &'static str), ()> {
    if window.label() != "panel" || slug(source).is_none() {
        return Err(());
    }
    let root = home(&window)?;
    let exe = env::current_exe().map_err(|_| ())?;
    let monitor = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut guard = monitor.lock().map_err(|_| ())?;
        let path = file(&root, source);
        let dir = queue(&root, source);
        if enabled.is_none() && !dir.is_dir() && !guard.enabled.contains(&source) {
            return Ok((false, location(source)));
        }
        if enabled == Some(true) {
            if !guard.enabled.contains(&source) {
                return Err(());
            }
            let mut opts = fs::DirBuilder::new();
            #[cfg(unix)]
            {
                use std::os::unix::fs::DirBuilderExt;
                opts.mode(0o700);
            }
            opts.recursive(true).create(&dir).map_err(|_| ())?;
        }
        if dir.is_dir() && !private_dir(&dir) {
            return Err(());
        }
        let on = configure(&path, source, exe.to_str().ok_or(())?, enabled).map_err(|_| ())?;
        if enabled.is_some() {
            guard.last_touch = 0;
            if on {
                let temp = tempfile::NamedTempFile::new_in(&dir).map_err(|_| ())?;
                temp.persist(dir.join("installed")).map_err(|_| ())?;
            } else {
                stop(&root, source);
                let _ = fs::remove_file(dir.join("installed"));
            }
        }
        Ok((on, location(source)))
    })
    .await
    .map_err(|_| ())?
}

fn private_dir(dir: &Path) -> bool {
    [Some(dir), dir.parent()]
        .into_iter()
        .all(|p| p.is_some_and(|p| p.symlink_metadata().is_ok_and(|m| m.is_dir())))
}

pub(super) fn stop(root: &Path, src: Source) {
    if slug(src).is_some() {
        let dir = queue(root, src);
        if private_dir(&dir) {
            let _ = fs::remove_file(dir.join("active"));
        }
    }
}

// A short-lived lease prevents an installed hook from accumulating files
// when the pet is gone. Emit only hashed identities, event kind and time.
fn deliver(dir: &Path, src: Source, input: impl Read) -> io::Result<()> {
    if !private_dir(dir) {
        return Err(io::ErrorKind::NotFound.into());
    }
    let active = dir.join("active").metadata()?.modified()?;
    if active.elapsed().map_or(true, |d| d.as_secs() > 30) {
        return Ok(());
    }
    let mut buf = Vec::new();
    input.take(4 * 1024 * 1024).read_to_end(&mut buf)?;
    let body: Value = serde_json::from_slice(&buf)?;
    if let Some(signal) = events::hook(src, &body, now_ms()) {
        let mut temp = tempfile::NamedTempFile::new_in(dir)?;
        serde_json::to_writer(temp.as_file_mut(), &signal)?;
        let name = format!(
            "{}.event",
            temp.path().file_name().unwrap().to_string_lossy()
        );
        temp.persist_noclobber(dir.join(name))?;
    }
    Ok(())
}
pub(super) fn run() -> bool {
    let mut args = env::args_os().skip(1);
    if args.next().as_deref() != Some(SWITCH.as_ref()) {
        return false;
    }
    if let Some(name) = args.next() {
        if let Some(src) = [Codex, Claude, Antigravity]
            .into_iter()
            .find(|&s| name == slug(s).unwrap())
        {
            let mut input = Vec::new();
            let _ = io::stdin()
                .lock()
                .take(4 * 1024 * 1024)
                .read_to_end(&mut input);
            if let Some(home) = env::home_dir() {
                let _ = deliver(&queue(&home, src), src, &input[..]);
            }
            if src == Antigravity {
                // Explicitly defer to the remaining hooks and normal permission checks.
                // Some desktop builds deny an empty decision on PreToolUse.
                let question = serde_json::from_slice::<Value>(&input).is_ok_and(|v| {
                    v["hookEventName"] == "PreToolUse" && v["toolCall"]["name"] == "ask_question"
                });
                let response: &[u8] = if question {
                    b"{\"decision\":\"allow\"}\n"
                } else {
                    b"{}\n"
                };
                let _ = io::stdout().lock().write_all(response);
            }
        }
    }
    true
}
pub(super) fn collect(
    root: &Path,
    src: Source,
    since: u64,
    now: u64,
    refresh: bool,
    out: &mut Vec<Signal>,
) {
    let dir = queue(root, src);
    if !private_dir(&dir) || !dir.join("installed").is_file() {
        return;
    }
    let Ok(entries) = fs::read_dir(&dir) else {
        return;
    };
    if refresh {
        if let Ok(mut tmp) = tempfile::NamedTempFile::new_in(&dir) {
            let _ = tmp.write_all(b"1");
            let _ = tmp.persist(dir.join("active"));
        }
    }
    for entry in entries
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().ends_with(".event"))
        .take(256)
    {
        if !entry.file_type().is_ok_and(|t| t.is_file())
            || !entry.metadata().is_ok_and(|m| m.len() <= 512)
        {
            continue;
        }
        let Ok(data) = fs::read(entry.path()) else {
            continue;
        };
        let Ok(event) = serde_json::from_slice::<Signal>(&data) else {
            continue;
        };
        if event.source != src
            || ![&event.session, &event.request]
                .iter()
                .all(|s| s.len() == 20 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        {
            continue;
        }
        if fs::remove_file(entry.path()).is_ok() && event.at >= since && event.at <= now + 2000 {
            out.push(event)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::activity::Kind;
    #[test]
    fn never_remove_a_modified_hook() {
        for src in [Codex, Claude, Antigravity] {
            let dir = tempfile::tempdir().unwrap();
            let path = dir.path().join("hooks.json");
            configure(&path, src, "/old/Pet", Some(true)).unwrap();
            let mut custom: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
            if src == Antigravity {
                custom[GROUP]["extra"] = json!({"keep":"custom"})
            } else {
                custom["hooks"]["PreToolUse"][0]["hooks"]
                    .as_array_mut()
                    .unwrap()
                    .push(json!({"command":"custom"}));
            }
            let bytes = serde_json::to_vec(&custom).unwrap();
            fs::write(&path, &bytes).unwrap();
            for change in [Some(true), Some(false)] {
                assert!(configure(&path, src, "/new/Pet", change).is_err());
                assert_eq!(fs::read(&path).unwrap(), bytes);
            }
        }
    }
    #[test]
    fn preserve_existing_entries_and_reject_collisions() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        for src in [Codex, Claude, Antigravity] {
            let original = json!({"keep":"mine","hooks":{"Stop":[{"hooks":[{"type":"command","command":"custom"}]}]}});
            fs::write(&path, original.to_string()).unwrap();
            let exe = "/test/Pet Name/哆啦";
            assert!(configure(&path, src, exe, Some(true)).unwrap());
            let one = fs::read(&path).unwrap();
            assert!(configure(&path, src, exe, None).unwrap());
            assert!(configure(&path, src, exe, Some(true)).unwrap());
            assert_eq!(fs::read(&path).unwrap(), one);
            assert!(!configure(&path, src, exe, Some(false)).unwrap());
            assert_eq!(
                serde_json::from_slice::<Value>(&fs::read(&path).unwrap()).unwrap(),
                original
            )
        }
        for raw in ["{broken", "[]", "{\"hooks\":{\"Stop\":{}}}"] {
            fs::write(&path, raw).unwrap();
            assert!(configure(&path, Claude, "test", Some(true)).is_err());
            assert_eq!(fs::read_to_string(&path).unwrap(), raw)
        }
    }

    #[test]
    fn reduced_delivery_has_no_bodies_and_requires_live_pet() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        for (src, v, kind) in [
            (
                Codex,
                json!({"session_id":"private","hook_event_name":"PermissionRequest","tool_name":"Bash","tool_input":"secret"}),
                Kind::Approval,
            ),
            (
                Claude,
                json!({"session_id":"private","hook_event_name":"PreToolUse","tool_name":"AskUserQuestion","tool_use_id":"private"}),
                Kind::Question,
            ),
            (
                Antigravity,
                json!({"conversationId":"private","hookEventName":"PreToolUse","toolCall":{"name":"ask_question","args":"secret"}}),
                Kind::Question,
            ),
        ] {
            let dir = queue(root, src);
            fs::create_dir_all(&dir).unwrap();
            let bytes = serde_json::to_vec(&v).unwrap();
            assert!(deliver(&dir, src, &bytes[..]).is_err());
            let mut out = Vec::new();
            collect(root, src, 0, now_ms(), true, &mut out);
            assert!(!dir.join("active").exists());
            fs::write(dir.join("installed"), []).unwrap();
            collect(root, src, 0, now_ms(), true, &mut out);
            deliver(&dir, src, &bytes[..]).unwrap();
            collect(root, src, 0, now_ms(), false, &mut out);
            collect(root, src, 0, now_ms(), false, &mut out);
            assert_eq!(out.len(), 1);
            assert_eq!(out[0].kind, kind);
            assert!(!serde_json::to_string(&out).unwrap().contains("secret"));
            stop(root, src);
            assert!(deliver(&dir, src, &bytes[..]).is_err());
        }
    }
}
