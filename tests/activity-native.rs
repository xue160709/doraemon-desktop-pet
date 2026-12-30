// Only included by the "activity-check" test target. Exercise the released
// pet and panel JS over actual IPC, watching a temporary home on disk.
use super::*;
use std::{
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
use tauri::Listener;

// Window visibility survives a reload, but the previous document's event
// listeners do not. Wait for the new WebView to observe a specific state.
fn wait_for(view: &WebviewWindow, condition: &str, label: &str, seconds: u64) {
    use std::sync::atomic::{AtomicUsize, Ordering};
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let event = format!(
        "activity-check-ready-{}",
        NEXT.fetch_add(1, Ordering::Relaxed)
    );
    let (send, recv) = std::sync::mpsc::channel();
    view.app_handle().once_any(event.clone(), move |_| {
        let _ = send.send(());
    });
    let probe = format!(
        r#"(()=>{{
          if(window.resettingActivity || !window.__TAURI_INTERNALS__ || !({condition}))return
          window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to',{{
            target:{{kind:'AnyLabel',label:'pet'}},event:'{event}',payload:true
          }})
        }})()"#
    );
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(seconds) {
        let _ = view.eval(&probe);
        if recv.recv_timeout(Duration::from_millis(150)).is_ok() {
            return;
        }
    }
    eprintln!("Timed out waiting for {label} in {}", view.label());
    std::process::exit(1);
}

pub fn install(app: &tauri::App) {
    assert!(app.config().identifier.ends_with(".activity.check"));
    let root = std::path::PathBuf::from(std::env::var_os("DORA_ACTIVITY_FIXTURE").unwrap());
    assert!(root.join("test-home").is_file());
    let handle = app.handle().clone();
    let count = std::sync::atomic::AtomicUsize::new(0);
    app.listen_any("check-activity", move |event| {
        let s = event.payload();
        eprintln!("Native check {s}");
        if s.contains("OK ") {
            count.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        }
        if s.contains("FAIL") {
            std::process::exit(1)
        }
        if s.contains("PASS") {
            if count.load(std::sync::atomic::Ordering::Relaxed) != 17 {
                std::process::exit(1)
            }
            handle.exit(0);
        }
    });
    let handle = app.handle().clone();
    thread::spawn(move || {
        let pet = window(&handle, "pet").unwrap();
        let panel = window(&handle, "panel").unwrap();
        let ready = "document.querySelector('#pet')?.dataset.ready==='true'";
        wait_for(&pet, ready, "initial model", 120);
        if !pet.is_visible().unwrap_or(false) {
            eprintln!("Pet is hidden after startup");
            std::process::exit(1)
        }
        eprintln!("Native window ready");
        for w in [&pet, &panel] {
            w.eval(r#"
              window.resettingActivity=true
              localStorage.setItem('dora-language','zh')
              localStorage.setItem('dora-settings-v1','{"sound":false,"alarmSound":false,"sensing":false}')
              localStorage.removeItem('dora-sources-v1')
              localStorage.removeItem('dora-question-previews-v1')
              location.reload()
            "#).unwrap();
        }
        wait_for(&pet, ready, "reloaded model", 120);
        wait_for(
            &panel,
            "document.querySelector('#cards button')",
            "reloaded panel",
            30,
        );
        for w in [&pet, &panel] {
            w.eval(
                r#"
              window.report=message=>window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to',{
                target:{kind:'AnyLabel',label:'pet'},event:'check-activity',payload:message
              })
              window.requireCheck=(test,label)=>report((test?'OK ':'FAIL ')+label)
              window.$=selector=>document.querySelector(selector)
              addEventListener('error',e=>report('FAIL '+e.message))
              addEventListener('unhandledrejection',e=>report('FAIL '+e.reason))
            "#,
            )
            .unwrap();
        }
        check_activity(&handle, &pet, &panel, &root);
    });
}

fn check_activity(
    app: &AppHandle,
    pet: &WebviewWindow,
    panel: &WebviewWindow,
    root: &std::path::Path,
) {
    use serde_json::json;
    use std::io::Write;
    let run = || {
        let wait = |ms| thread::sleep(Duration::from_millis(ms));
        let tmp = root.canonicalize().unwrap();
        assert!(tmp.starts_with(std::env::temp_dir().canonicalize().unwrap()));
        assert!(tmp.join("test-home").is_file());
        let files=[
            ".codex/sessions/2026/12/15/rollout-2026-12-15T12-00-00-01234567-89ab-7cde-8123-456789abcdef.jsonl",
            ".claude/projects/test/id.jsonl",
            ".gemini/antigravity-cli/brain/session/.system_generated/logs/transcript.jsonl",
            ".dsh/sessions/test/id/session.v4.jsonl.zstd",
        ].map(|rel|tmp.join(rel));
        for path in &files {
            fs::create_dir_all(path.parent().unwrap()).unwrap()
        }
        let append = |index: usize, mut value: serde_json::Value| {
            let time = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_millis() as u64;
            value["time"] = json!(time);
            let data = format!("{value}\n").into_bytes();
            let raw = if index == 3 {
                zstd::bulk::compress(&data, 1).unwrap()
            } else {
                data
            };
            fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(&files[index])
                .unwrap()
                .write_all(&raw)
                .unwrap();
        };
        pocket(app.clone(), true).unwrap();
        wait_for(
            panel,
            "$('#pocket').dataset.mode!=='loading'",
            "panel state",
            15,
        );
        panel
            .eval(
                r#"
          $('#moves').click()
          $('#sing').click()
        "#,
            )
            .unwrap();
        wait_for(pet, "$('#pet').dataset.action==='Sing'", "singing", 15);
        wait_for(
            panel,
            "$('#pocket').dataset.playing==='Sing'",
            "singing controls",
            15,
        );
        pet.eval(
            r#"
          requireCheck($('#pet').dataset.action==='Sing','sing from native action panel')
        "#,
        )
        .unwrap();
        panel.eval(r#"
          requireCheck(!$('#stop').hidden && $('#pocket').dataset.playing==='Sing','sing stop and panel state')
          $('#faces').click()
          $('#groups button:last-child').click()
          $('#cards button:last-child').click()
        "#).unwrap();
        wait_for(
            pet,
            "$('#pet').dataset.face==='34'",
            "singing expression",
            15,
        );
        pet.eval(r#"
          requireCheck($('#pet').dataset.face==='34' && $('#pet').dataset.action!=='Sing','sing expression replaces mic')
        "#).unwrap();
        panel
            .eval(r#"$('#natural').click();$('#moves').click()"#)
            .unwrap();
        panel.eval(r#"
          $('#options').click();$('#system-link').click();$('#activity-link').click();$('#sources-tab').click()
          requireCheck(!$('#activity-sources').hidden && document.querySelectorAll('[data-source] [aria-checked=true]').length===0,'off by default')
          window.tapSource=s=>$('[data-source="'+s+'"] [role=switch]').click()
          for(const s of ['codex','claude','antigravity','deepseek']) tapSource(s)
        "#).unwrap();
        wait_for(
            panel,
            r#"[...document.querySelectorAll('[data-source] [aria-checked=true]')].filter(b=>b.parentElement.querySelector('p').textContent==='正在监听').length===4 && !$('[data-source=claude] .hook').disabled"#,
            "four subscriptions and Hook control",
            20,
        );
        panel.eval(r#"
          requireCheck([...document.querySelectorAll('[data-source] [aria-checked=true]')].filter(b=>b.parentElement.querySelector('p').textContent==='正在监听').length===4,'four native subscriptions')
          $('[data-source=claude] .hook').click();$('#hook-confirm').click()
        "#).unwrap();
        wait_for(
            panel,
            "$('[data-source=claude] .hook').textContent==='卸载 Hook'",
            "Hook installation",
            15,
        );
        let settings = tmp.join(".claude/settings.json");
        assert!(fs::read_to_string(&settings)
            .unwrap()
            .contains("--dora-pet-hook claude"));
        let lease = tmp.join(".dora-pet/claude/active");
        for _ in 0..40 {
            if lease.is_file() {
                break;
            }
            wait(100);
        }
        assert!(lease.is_file());
        let mut child = Command::new(std::env::current_exe().unwrap())
            .args(["--dora-pet-hook", "claude"])
            .env("HOME", &tmp)
            .env("USERPROFILE", &tmp)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let payload = json!({"session_id":"id","tool_use_id":"ask","tool_name":"AskUserQuestion","hook_event_name":"PreToolUse","tool_input":"secret"});
        child
            .stdin
            .take()
            .unwrap()
            .write_all(payload.to_string().as_bytes())
            .unwrap();
        let result = child.wait_with_output().unwrap();
        assert!(result.status.success() && result.stdout.is_empty());
        wait_for(pet, "!$('#activity-notice').hidden && $('#activity-notice strong').textContent.includes('Claude Code')", "Hook delivery", 15);
        pet.eval(r#"requireCheck(!$('#activity-notice').hidden && $('#activity-notice strong').textContent.includes('Claude Code'),'standalone Hook delivery')"#).unwrap();
        panel
            .eval(
                r#"
          requireCheck($('[data-source=claude] .hook').textContent==='卸载 Hook','explicit install')
          $('[data-source=claude] .hook').click();$('#hook-confirm').click()
          $('#events-tab').click()
        "#,
            )
            .unwrap();
        wait_for(panel, "!$('[data-source=claude] .hook').disabled && $('[data-source=claude] .hook').textContent==='添加 Hook'", "Hook removal", 15);
        assert!(!lease.exists());
        assert!(!fs::read_to_string(&settings)
            .unwrap()
            .contains("--dora-pet-hook"));
        append(
            0,
            json!({"type":"response_item","payload":{"type":"function_call","name":"request_user_input_async","call_id":"q","arguments":"secret"}}),
        );
        append(
            0,
            json!({"type":"response_item","payload":{"type":"function_call_output","call_id":"q","output":"accepted"}}),
        );
        append(
            1,
            json!({"type":"assistant","message":{"content":[{"type":"tool_use","name":"AskUserQuestion","id":"ask"}]}}),
        );
        append(
            2,
            json!({"type":"PLANNER_RESPONSE","tool_calls":[{"name":"ask_question","args":{"questions":[{"question":"secret"}]}}]}),
        );
        append(
            3,
            json!({"type":"approval/asked","data":{"id":"permission"}}),
        );
        wait_for(
            pet,
            "$('#activity-view').textContent.includes('4')",
            "four pending requests",
            20,
        );
        assert!(!lease.exists());
        pet.eval(r#"
          requireCheck(!$('#activity-notice').hidden && $('#activity-notice').dataset.kind==='question','question has priority')
          requireCheck($('#activity-view').textContent.includes('4'),'four pending requests')
          $('#activity-view').click()
        "#).unwrap();
        wait_for(
            panel,
            "!$('#activity-list').hidden && document.querySelectorAll('.activity-item').length===4",
            "activity list",
            15,
        );
        panel.eval(r#"
          requireCheck(!$('#activity-list').hidden && document.querySelectorAll('.activity-item').length===4 && !$('#activity-list').textContent.includes('secret'),'panel routed without text')
        "#).unwrap();
        append(
            0,
            json!({"type":"response_item","payload":{"type":"message","role":"user","content":"private"}}),
        );
        append(
            1,
            json!({"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"ask"}]}}),
        );
        append(
            2,
            json!({"type":"PLANNER_RESPONSE","status":"DONE","content":"secret"}),
        );
        wait_for(
            pet,
            "$('#activity-notice').dataset.kind==='approval'",
            "approval after replies",
            15,
        );
        pet.eval(r#"
          requireCheck($('#activity-notice').dataset.kind==='approval' && !$('#activity-notice').hidden,'answers clear independently')
          $('#activity-later').click()
        "#).unwrap();
        wait_for(
            panel,
            "$('#activity-list').textContent.includes('已暂缓')",
            "snoozed approval",
            15,
        );
        panel.eval(r#"
          requireCheck($('#activity-list').textContent.includes('已暂缓'),'snooze retained in panel')
        "#).unwrap();
        append(
            3,
            json!({"type":"approval/decided","data":{"id":"permission"}}),
        );
        wait_for(
            panel,
            "!document.querySelector('.activity-item[data-kind=approval]')",
            "resolved approval",
            15,
        );
        panel.eval(r#"
          requireCheck(!document.querySelector('.activity-item[data-kind=approval]'),'resolved approval removed')
          $('#sources-tab').click()
          $('#question-previews button').click()
          $('#events-tab').click()
        "#).unwrap();
        wait_for(
            panel,
            "$('#question-previews button').getAttribute('aria-checked')==='true'",
            "preview opt-in",
            15,
        );
        append(
            1,
            json!({"type":"assistant","message":{"content":[{"type":"tool_use","name":"AskUserQuestion","id":"again","input":{"questions":[{"question":"示例提问","options":[{"label":"secret"}]}]}}]}}),
        );
        wait_for(
            panel,
            "$('.question-excerpt')?.textContent==='示例提问'",
            "enabled question preview",
            15,
        );
        pet.eval(r#"
          requireCheck(!$('#activity-notice').hidden && !$('#activity-notice').textContent.includes('示例提问') && !JSON.stringify(localStorage).includes('示例提问'),'excerpt excluded from bubble and storage')
        "#).unwrap();
        panel.eval(r#"
          requireCheck($('.question-excerpt')?.textContent==='示例提问' && !$('#activity-list').textContent.includes('secret'),'opted-in question only')
          $('#sources-tab').click()
          $('#question-previews button').click()
          $('#events-tab').click()
        "#).unwrap();
        wait_for(
            panel,
            "!$('.question-excerpt') && !!$('.activity-item[data-kind=question]')",
            "preview revocation",
            15,
        );
        panel.eval(r#"
          requireCheck(!$('.question-excerpt') && !!$('.activity-item[data-kind=question]'),'revocation keeps pending state without text')
          $('#sources-tab').click()
          for(const s of ['codex','claude','antigravity','deepseek']) tapSource(s)
        "#).unwrap();
        wait_for(
            pet,
            "localStorage.getItem('dora-sources-v1')==='[]' && $('#activity-notice').hidden",
            "opt-out",
            15,
        );
        pet.eval(r#"
          requireCheck(localStorage.getItem('dora-sources-v1')==='[]' && $('#activity-notice').hidden,'no state after opt-out')
          report('PASS')
        "#).unwrap();
    };
    if std::panic::catch_unwind(std::panic::AssertUnwindSafe(run)).is_err() {
        std::process::exit(1)
    }
    thread::sleep(Duration::from_secs(5));
    std::process::exit(1)
}
