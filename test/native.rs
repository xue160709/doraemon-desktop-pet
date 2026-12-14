// Only compiled for "npm run test:native". Use a separate Tauri identifier
// and live WKWebViews. This never drives system mouse or keyboard input.
use super::*;
use std::{thread, time::Duration};
use tauri::Listener;

pub fn install(app: &tauri::App) {
    assert!(app.config().identifier.ends_with(".check"));
    let handle = app.handle().clone();
    let count = std::sync::atomic::AtomicUsize::new(0);
    app.listen_any("check-outcome", move |event| {
        let s = event.payload();
        eprintln!("Native check {s}");
        if s.contains("OK ") {
            count.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        }
        if s.contains("FAIL") {
            std::process::exit(1);
        }
        if s.contains("PASS") {
            if count.load(std::sync::atomic::Ordering::Relaxed) != 8 {
                eprintln!("Expected eight independent WebView acknowledgements");
                std::process::exit(1);
            }
            handle.exit(0);
        }
    });
    let handle = app.handle().clone();
    thread::spawn(move || {
        let pet = window(&handle, "pet").unwrap();
        let panel = window(&handle, "panel").unwrap();
        let setup = r#"
          window.report = message => window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to',{
            target:{kind:'AnyLabel',label:'pet'},event:'check-outcome',payload:message
          })
          window.requireCheck = (test, label) => report((test?'OK ':'FAIL ')+label)
          window.$ = selector => document.querySelector(selector)
          window.addEventListener('error',e=>report('FAIL '+e.message))
          window.addEventListener('unhandledrejection',e=>report('FAIL '+e.reason))
        "#;
        for _ in 0..300 {
            if pet.is_visible().unwrap_or(false) {
                break;
            }
            thread::sleep(Duration::from_millis(100));
        }
        if !pet.is_visible().unwrap_or(false) {
            eprintln!("Pet failed to start");
            std::process::exit(1);
        }
        let wait = || thread::sleep(Duration::from_millis(470));
        wait();
        for w in [&pet, &panel] {
            w.eval(setup).unwrap();
        }
        pet.eval(
            r#"
          const canvas=$('canvas'), gl=canvas.getContext('webgl2')
          const pixel=new Uint8Array(4)
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
          requireCheck(pixel[3]===0,'transparent corners')
          gl.readPixels(canvas.width/2,canvas.height/2,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
          requireCheck(pixel[3]===255 && $('#pet').dataset.ready,'opaque 3D model')
          canvas.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:2}))
          canvas.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,button:2}))
        "#,
        )
        .unwrap();
        wait();
        if !panel.is_visible().unwrap() {
            eprintln!("Panel did not open");
            std::process::exit(1);
        }
        panel.eval(r#"
          requireCheck($('#cards').children.length===8 && $('#pocket').dataset.mode!=='loading','panel received pet state')
          $('#cards').children[1].click()
        "#).unwrap();
        wait();
        pet.eval(
            "requireCheck($('#pet').dataset.action==='Angry','panel plays a clip on the pet')",
        )
        .unwrap();
        panel
            .eval("$('#pause').click(); $('#faces').click(); $('#cards').children[1].click()")
            .unwrap();
        wait();
        pet.eval("requireCheck($('#pet').dataset.paused==='true' && $('#pet').dataset.face==='1','pause and pin expression')").unwrap();
        panel
            .eval("$('#natural').click(); $('#sleep').click()")
            .unwrap();
        wait();
        pet.eval("requireCheck($('#pet').dataset.mode==='sleep','sleep')")
            .unwrap();
        panel
            .eval("$('#sleep').click(); $('#close').click()")
            .unwrap();
        wait();
        pet.eval("requireCheck($('#pet').dataset.action==='Startle','wake'); $('#quick').click()")
            .unwrap();
        wait();
        if !panel.is_visible().unwrap() {
            eprintln!("Quick button failed");
            std::process::exit(1);
        }
        panel
            .eval("$('#options').click(); $('[data-width=\"192\"]').click()")
            .unwrap();
        wait();
        panel
            .eval(format!(
                r#"
          const source = $('#repository')
          requireCheck(source.href === '{}' && source.clientWidth > 0 && source.target === '_blank',
            'visible GitHub link matches native browser destination')
        "#,
                env!("CARGO_PKG_REPOSITORY")
            ))
            .unwrap();
        // Opening an external browser is opt-in for local integration checks.
        if std::env::var_os("DORA_TEST_OPEN_REPOSITORY").is_some() {
            panel.eval("$('#repository').click()").unwrap();
            thread::sleep(Duration::from_secs(2));
            panel
                .eval("if ($('#repository-error').open) report('FAIL system browser launch')")
                .unwrap();
        }
        let (w, h) = size(&pet).unwrap();
        if (w, h) != (192., 216.) {
            eprintln!("Invalid native size {w}x{h}");
            std::process::exit(1);
        }
        let max = area(&pet, false).unwrap().width_limit();
        for width in [256u32, 320, 640] {
            panel
                .eval(format!("$('[data-width=\"{width}\"]').click()"))
                .unwrap();
            wait();
            let expect = width.min(max) as f64;
            let actual = size(&pet).unwrap();
            eprintln!("Native size {width}: {actual:?}");
            if actual != (expect, expect * 1.125) {
                std::process::exit(1);
            }
        }
        if max > 640 {
            panel.eval("const zoom=$('#zoom');zoom.value=zoom.max;zoom.dispatchEvent(new Event('change'))").unwrap();
            wait();
            let (w, h) = size(&pet).unwrap();
            let a = area(&pet, false).unwrap();
            let p = position(&pet).unwrap();
            eprintln!("Native zoom maximum: {w} x {h}");
            if w != max as f64
                || p.x < a.left
                || p.y < a.top
                || p.x + w > a.right
                || p.y + h > a.bottom
            {
                std::process::exit(1);
            }
            panel
                .eval("zoom.value=640;zoom.dispatchEvent(new Event('change'))")
                .unwrap();
            wait();
        }
        panel
            .eval("$('[data-width=\"256\"]').click(); $('#close').click()")
            .unwrap();
        wait();
        if panel.is_visible().unwrap() {
            eprintln!("Panel did not close");
            std::process::exit(1);
        }
        pet.eval("report('PASS WebGL, pocket, controls, window size, hide')")
            .unwrap();
        thread::sleep(Duration::from_secs(3));
        eprintln!("No native check completion received");
        std::process::exit(1);
    });
}
