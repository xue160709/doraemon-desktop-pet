// Only compiled for "npm run test:native". Use a separate Tauri identifier
// and live WKWebViews. This never drives system mouse or keyboard input.
use super::*;
use std::{thread, time::Duration};
use tauri::Listener;
include!("flight.rs");
include!("../tests/chase-native.rs");
include!("../tests/reload-native.rs");

// Replay a fixed sweep across the face and transparent edges. Never move the
// user's cursor or bypass the native read, IPC, hit test or rendering cost.
pub fn pointer_path() -> Option<Point> {
    if let Some(p) = *CHASE_LOCAL.lock().unwrap() {
        return Some(p);
    }
    static START: std::sync::OnceLock<Option<std::time::Instant>> = std::sync::OnceLock::new();
    let start = START
        .get_or_init(|| std::env::var_os("DORA_TEST_FRAMES").map(|_| std::time::Instant::now()));
    let t = start.as_ref()?.elapsed().as_secs_f64();
    Some(Point {
        x: 128. + 475. * (t * 4.).sin(),
        y: 116. + 49. * (t * 2.7).sin(),
    })
}

#[cfg(target_os = "macos")]
fn title_matches(handle: &AppHandle, marked: bool) -> bool {
    handle
        .tray_by_id("pet")
        .unwrap()
        .with_inner_tray_icon(move |tray| {
            extern "C" {
                fn pet_tray_matches(pointer: *const std::ffi::c_void, marked: i32) -> i32;
            }
            let item = tray.ns_status_item().unwrap();
            // Inspect the actual AppKit button on the GUI thread, not the cached title.
            unsafe {
                pet_tray_matches(&*item as *const _ as *const std::ffi::c_void, marked as i32) != 0
            }
        })
        .unwrap()
}

pub fn install(app: &tauri::App) {
    assert!(app.config().identifier.ends_with(".check"));
    let handle = app.handle().clone();
    let check_deadline = std::env::var_os("DORA_TEST_REAL_TIMER").is_some();
    let measure = std::env::var_os("DORA_TEST_FRAMES").is_some();
    let flight = std::env::var_os("DORA_TEST_FLIGHT").is_some();
    let affect = std::env::var_os("DORA_TEST_AFFECT").is_some();
    if affect {
        assert!(app.config().identifier.ends_with(".affect.check"));
    }
    let mouse = std::env::var_os("DORA_TEST_MOUSE").is_some();
    let chase = std::env::var_os("DORA_TEST_CHASE").is_some();
    let reload = std::env::var_os("DORA_TEST_RELOAD").is_some();
    let expected = if reload {
        3
    } else if chase || (mouse && cfg!(target_os = "macos")) {
        7
    } else if mouse {
        3
    } else if affect {
        17
    } else if measure {
        0
    } else if flight {
        13
    } else if check_deadline {
        24
    } else {
        22
    };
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
            if count.load(std::sync::atomic::Ordering::Relaxed) != expected {
                eprintln!("Expected {expected} independent WebView acknowledgements");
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
        for attempt in 0..(if mouse || chase || reload { 900 } else { 300 }) {
            if attempt == 60 || attempt == 200 || (chase && attempt == 500) {
                for (w, file) in [(&pet, "main.js"), (&panel, "panel.js")] {
                    w.eval(format!(r#"
                      (()=>{{
                        const log=payload=>window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to',{{
                          target:{{kind:'AnyLabel',label:'pet'}},event:'check-outcome',payload
                        }})
                        const models=performance.getEntriesByType('resource').filter(r=>r.name.endsWith('.glb'))
                        log('{file} '+document.readyState+' '+document.title+' '+(document.querySelector('canvas')?.clientWidth??'-')
                          +' glb='+models.length+' ready='+(document.querySelector('#pet')?.dataset.ready??'-'))
                        if(document.querySelector('#error')?.hidden===false)log('FAIL model loading screen')
                        import('./{file}').catch(e=>log('FAIL '+e.message+' '+e.stack))
                      }})()
                    "#)).unwrap();
                }
            }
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
        if reload {
            check_reload(&handle, &pet, &panel);
            return;
        }
        if chase {
            check_chase(&pet);
            return;
        }
        #[cfg(target_os = "macos")]
        if mouse {
            thread::spawn(|| {
                thread::sleep(Duration::from_secs(30));
                std::process::exit(1);
            });
            let before = position(&pet).unwrap();
            let normal = size(&pet).unwrap();
            let check = |expected: i32| {
                let mut actual = -1;
                for _ in 0..40 {
                    let (tx, rx) = std::sync::mpsc::channel();
                    pet.run_on_main_thread(move || {
                        extern "C" {
                            fn pet_hand_check() -> i32;
                        }
                        tx.send(unsafe { pet_hand_check() }).unwrap();
                    })
                    .unwrap();
                    actual = rx.recv_timeout(Duration::from_secs(5)).unwrap();
                    if actual == expected {
                        break;
                    }
                    thread::sleep(Duration::from_millis(100));
                }
                eprintln!("Native system hand cursor {actual}, expected {expected}");
                assert_eq!(actual, expected);
                assert!(pet.is_visible().unwrap());
                assert_eq!(size(&pet).unwrap(), normal);
                let after = position(&pet).unwrap();
                assert_eq!((before.x, before.y), (after.x, after.y));
            };
            pocket(handle.clone(), true).unwrap();
            wait();
            panel.eval("requireCheck(!$('#mouse-play').hidden,'mouse button');$('#mouse-play').click()").unwrap();
            wait();
            wait();
            check(1);
            assert!(panel.is_visible().unwrap());
            panel.eval(r#"$('#mouse-play').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))
              requireCheck($('#hand-tools').open && document.querySelectorAll('[data-hand]').length===9,'tool palette')
              $('[data-hand="7"]').click()
              requireCheck($('[data-hand="7"]').classList.contains('chosen'),'prop selected')
              $('#hand-close').click()"#).unwrap();
            wait();
            check(1);
            panel.eval("$('#stop').click()").unwrap();
            wait();
            pet.eval(r#"requireCheck($('#pet').classList.contains('native-hand'),'pet received activation')
              let turns=0
              const shake=setInterval(()=>{
                window.dispatchEvent(new PointerEvent('pointermove',{clientX:++turns%2?20:220,clientY:24}))
                if(turns===12)clearInterval(shake)
              },80)"#).unwrap();
            for _ in 0..5 {
                wait();
            }
            pet.eval("requireCheck($('#pet').classList.contains('hand-dizzy'),'pet dizzy after shaking')").unwrap();
            wait();
            panel.eval("$('#random').click()").unwrap();
            wait();
            pet.eval(r#"const gl=$('canvas').getContext('webgl2'), pixel=new Uint8Array(4)
              gl.readPixels(gl.drawingBufferWidth/2,gl.drawingBufferHeight/2,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
              requireCheck(!$('#pet').dataset.mouse && pixel[3]>0 && $('#pet').dataset.ready,'full pet visible alongside hand')"#).unwrap();
            wait();
            check(1);
            tray_action(&handle, "mouse").unwrap();
            wait();
            check(0);
            panel.eval("requireCheck($('#mouse-play').getAttribute('aria-pressed')==='false','tray exit restores arrow')").unwrap();
            wait();
            pet.eval("report('PASS independent hand and pet')").unwrap();
            thread::sleep(Duration::from_secs(3));
            std::process::exit(1);
        }
        #[cfg(not(target_os = "macos"))]
        if mouse {
            thread::spawn(|| {
                thread::sleep(Duration::from_secs(16));
                std::process::exit(1);
            });
            let before = position(&pet).unwrap();
            let normal = size(&pet).unwrap();
            pocket(handle.clone(), true).unwrap();
            wait();
            panel.eval("requireCheck(!$('#mouse-play').hidden,'mouse button');$('#mouse-play').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))").unwrap();
            wait();
            wait();
            assert!(!panel.is_visible().unwrap());
            assert_eq!(size(&pet).unwrap(), (96., 108.));
            let at = position(&pet).unwrap();
            let point = cursor(&pet).unwrap();
            eprintln!("Mouse frame {at:?}, cursor {point:?}, original {before:?}");
            assert!((at.x - point.x).abs() < 125. && (at.y - point.y).abs() < 125.);
            #[cfg(target_os = "macos")]
            {
                let win = pet.clone();
                pet.run_on_main_thread(move || {
                    extern "C" {
                        fn pet_mouse_ignored(window: *mut std::ffi::c_void) -> i32;
                    }
                    assert_eq!(unsafe { pet_mouse_ignored(win.ns_window().unwrap()) }, 1);
                })
                .unwrap();
            }
            pet.eval(r#"const gl=$('canvas').getContext('webgl2'), pixel=new Uint8Array(4)
              gl.readPixels(gl.drawingBufferWidth/2,gl.drawingBufferHeight/2,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
              requireCheck($('#pet').dataset.mouse && pixel[3]>0,'visible mini model')"#).unwrap();
            wait();
            tray_action(&handle, "follow").unwrap();
            wait();
            assert_eq!(size(&pet).unwrap(), normal);
            let after = position(&pet).unwrap();
            assert_eq!((before.x, before.y), (after.x, after.y));
            pet.eval("requireCheck(!$('#pet').dataset.mouse,'tray exit')")
                .unwrap();
            wait();
            pet.eval("report('PASS mouse mode')").unwrap();
            thread::sleep(Duration::from_secs(3));
            std::process::exit(1);
        }
        if affect {
            include!("../tests/affect-native.rs");
            return;
        }
        if measure {
            pet.eval(include_str!("measure-frames.js")).unwrap();
            thread::sleep(Duration::from_secs(55));
            eprintln!("Native frame probe timed out");
            std::process::exit(1);
        }
        if flight {
            check_flight(&handle, &pet);
            return;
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
          requireCheck($('#controls').hidden && $('#stop').hidden,'automatic greeting leaves playback controls hidden')
          $('#cards').children[1].click()
        "#).unwrap();
        wait();
        pet.eval(
            "requireCheck($('#pet').dataset.action==='Angry','panel plays a clip on the pet')",
        )
        .unwrap();
        panel
            .eval(
                r#"
          $('#playback').click()
          const initialTime = parseFloat($('#status span').textContent)
        "#,
            )
            .unwrap();
        wait();
        panel.eval(r#"
          requireCheck($('#stop').clientWidth>0 && parseFloat($('#status span').textContent)>initialTime,
            'manual playback reveals Stop and advances the expanded playhead')
          $('#pause').click(); $('#faces').click(); $('#cards').children[1].click()
        "#).unwrap();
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
          requireCheck($('#language').clientWidth>0 && !$('#repository').clientWidth &&
            $('#settings').scrollHeight<=$('#settings').clientHeight,'language is visible and advanced details are tucked away')
          $('#about').click()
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
        panel.eval("$('#about-close').click()").unwrap();
        let (w, h) = size(&pet).unwrap();
        if (w, h) != (192., 216.) {
            eprintln!("Invalid native size {w}x{h}");
            std::process::exit(1);
        }
        let max = area(&pet, false).unwrap().width_limit();
        let check_panel = || {
            let (w, h) = size(&pet).unwrap();
            let (pw, ph) = size(&panel).unwrap();
            let expected = area(&pet, false)
                .unwrap()
                .panel(position(&pet).unwrap(), w, h, pw, ph);
            let actual = position(&panel).unwrap();
            let error = (actual.x - expected.x)
                .abs()
                .max((actual.y - expected.y).abs());
            eprintln!("Panel at width {w}: delta {error} pt");
            if error > 1.0 {
                std::process::exit(1);
            }
        };
        check_panel();
        for width in [256u32, 320, 640, 192, 640] {
            panel
                .eval(format!("$('[data-width=\"{width}\"]').click()"))
                .unwrap();
            wait();
            check_panel();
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
            check_panel();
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
            .eval(
                r#"
          $('#system-link').click()
          if ($('[data-setting="sensing"]').getAttribute('aria-checked')==='false')
            $('[data-setting="sensing"]').click()
        "#,
            )
            .unwrap();
        wait();
        panel
            .eval(
                r#"
          requireCheck($('#idle').innerText!=='—' && Number($('#screens').innerText)>0 &&
            !!$('#login').dataset.status,'computer readings and login query')
          $('[data-setting="sensing"]').click()
        "#,
            )
            .unwrap();
        wait();
        panel
            .eval(
                r#"
          requireCheck($('#idle').innerText==='—' && $('#screens').innerText==='—' &&
            $('[data-setting="applications"]').disabled,'disable clears computer readings')
          $('[data-setting="sensing"]').click()
        "#,
            )
            .unwrap();
        wait();
        pet.eval(r#"
          window.__TAURI_INTERNALS__.invoke('computer_state',{applications:true}).then(s=>{
            requireCheck(s.idleSeconds!=null && s.cpu!=null && s.displays>0 &&
              ['pet','coding','reading','slides','calls','music','video','browser','design','chat','files','other'].includes(s.application),
              'native sample contains only an application category')
          })
        "#).unwrap();
        panel
            .eval(
                r#"
          $('#options').click()
          if ($('[data-setting="sound"]').getAttribute('aria-checked')==='true')
            $('[data-setting="sound"]').click()
          $('[data-width="192"]').click()
          $('#options').click()
          $('#clock').click()
          if (!$('#counting').hidden) $('#cancel-time').click()
        "#,
            )
            .unwrap();
        wait();
        let normal = position(&pet).unwrap();
        let location = pet
            .app_handle()
            .path()
            .app_config_dir()
            .unwrap()
            .join("position.json");
        let saved = fs::read(&location).ok();
        panel
            .eval("$('#pomodoro').click(); $('#begin').click()")
            .unwrap();
        wait();
        panel.eval(r#"
          requireCheck(!$('#counting').hidden && $('#dial').dataset.stage==='focus','focus timer started')
          $('#secondary-time').click()
        "#).unwrap();
        wait();
        assert_eq!(size(&pet).unwrap(), (288., 324.));
        assert_eq!(fs::read(&location).ok(), saved);
        check_panel();
        pet.eval(
            r#"
          const box=$('#alarm').getBoundingClientRect()
          requireCheck(!$('#alarm').hidden && box.width>0 && box.left>=0 && box.right<=innerWidth &&
            box.bottom<=innerHeight,'alert fits small native window')
          $('#snooze-time').click()
          requireCheck(!$('#ack').hidden && $('#ack').dataset.kind==='later' &&
            $('#ack .later').offsetWidth>0 && $('#alarm').hidden,'snooze shows the five-minute clock')
        "#,
        )
        .unwrap();
        wait();
        panel.eval(r#"
          requireCheck(/^0[45]:/.test($('#dial strong').innerText),'snooze reaches the other window')
          $('#options').click()
          $('#options').click()
        "#).unwrap();
        wait();
        assert_eq!(size(&pet).unwrap(), (192., 216.));
        let restored = position(&pet).unwrap();
        assert_eq!((restored.x, restored.y), (normal.x, normal.y));
        assert_eq!(fs::read(&location).ok(), saved);
        check_panel();
        eprintln!("Pomodoro 192 -> 288 -> 192 with original position and preferences");
        tray_action(&handle, "cancel_timer").unwrap();
        wait();
        pet.eval("if(JSON.parse(localStorage.getItem('dora-timer-v1')).timer) report('FAIL tray cancel')").unwrap();
        pet.eval(r#"window.__TAURI_INTERNALS__.invoke('set_alarm',{end:Date.now()+180,sound:'reminder'})"#)
            .unwrap();
        wait();
        let marked = handle.state::<TrayItems>().0[0]
            .text()
            .unwrap()
            .starts_with("⏰ ");
        #[cfg(target_os = "macos")]
        let marked = marked && title_matches(&handle, true);
        pet.eval(format!("requireCheck({marked},'native deadline marked the tray');window.__TAURI_INTERNALS__.invoke('set_alarm',{{end:null}})")).unwrap();
        wait();
        let cleared = !handle.state::<TrayItems>().0[0]
            .text()
            .unwrap()
            .starts_with("⏰ ");
        #[cfg(target_os = "macos")]
        let cleared = cleared && title_matches(&handle, false);
        pet.eval(format!(
            "requireCheck({cleared},'cancel removed tray menu marker')"
        ))
        .unwrap();
        pet.eval(r#"
          const callNative=(...args)=>window.__TAURI_INTERNALS__.invoke(...args)
          callNative('stop_sound',{action:false})
            .then(()=>callNative('play_sound',{name:'tip',action:true}))
            .then(ok=>{requireCheck(ok,'native footfall PCM queued');return callNative('stop_sound',{action:true})})
        "#).unwrap();
        panel
            .eval(
                r#"
          $('[data-width="256"]').click()
          $('#story-link').click()
          $('#join-duet').click()
        "#,
            )
            .unwrap();
        wait();
        pet.eval("requireCheck($('#pet').dataset.action==='TapWait','independent story clip plays from settings')").unwrap();
        if panel.is_visible().unwrap() {
            eprintln!("Panel did not close");
            std::process::exit(1);
        }
        if check_deadline {
            // Measure the DOM change in the pet's WebView, without Playwright
            // polling, screenshot overhead, or a change to the production clock.
            pet.eval(
                r#"
              const alarmNode=$('#alarm')
              const timerObserver=new MutationObserver(()=>{
                if(alarmNode.hidden) return
                timerObserver.disconnect()
                const timer=JSON.parse(localStorage.getItem('dora-timer-v1')).timer
                const latency=Date.now()-timer.end
                requireCheck(timer.status==='due' && latency>=0 && latency<2000,
                  'one-minute native alert latency (ms) '+latency)
              })
              timerObserver.observe(alarmNode,{attributes:true,attributeFilter:['hidden']})
              $('#quick').click()
            "#,
            )
            .unwrap();
            wait();
            panel
                .eval(
                    r#"
              $('#clock').click()
              $('#reminders').click()
              $('#plan').elements.type.value='every'
              $('#plan').elements.type.dispatchEvent(new Event('input',{bubbles:true}))
              $('#plan').elements.minutes.value=1
              $('#begin').click()
            "#,
                )
                .unwrap();
            wait();
            panel.eval("$('#close').click()").unwrap();
            let before = position(&pet).unwrap();
            thread::sleep(Duration::from_secs(63));
            assert_eq!(size(&pet).unwrap(), (384., 432.));
            thread::sleep(Duration::from_secs(29));
            assert_eq!(size(&pet).unwrap(), (296., 333.));
            pet.eval(
                r#"
                  if ($('#alarm').hidden) report('FAIL compact alert missing')
                  $('#confirm-time').click()
                  requireCheck(!$('#ack').hidden && $('#ack').dataset.kind==='praise' &&
                    $('#ack .thumb').getBoundingClientRect().width>0 && $('#alarm').hidden &&
                    JSON.parse(localStorage.getItem('dora-timer-v1')).timer.status==='running',
                    'one-minute stand reminder stays actionable and restarts after confirmation')
                "#,
            )
            .unwrap();
            wait();
            wait();
            assert_eq!(size(&pet).unwrap(), (256., 288.));
            let after = position(&pet).unwrap();
            assert_eq!((before.x, before.y), (after.x, after.y));
            eprintln!("Stand reminder 256 -> 384 -> 296 -> 256, position restored");
            tray_action(&handle, "cancel_timer").unwrap();
            wait();
        }
        pet.eval("report('PASS WebGL, pocket, controls, window size, hide')")
            .unwrap();
        thread::sleep(Duration::from_secs(3));
        eprintln!("No native check completion received");
        std::process::exit(1);
    });
}
