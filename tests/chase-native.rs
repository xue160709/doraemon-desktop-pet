// Feed the same local and desktop samples that the OS would return, without
// moving the user's pointer or replacing their system cursor.
static CHASE_LOCAL: std::sync::Mutex<Option<Point>> = std::sync::Mutex::new(None);
static CHASE_TARGET: std::sync::Mutex<Option<Point>> = std::sync::Mutex::new(None);
static CHASE_SAMPLES: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

pub fn chase_target() -> Option<Point> {
    let point = *CHASE_TARGET.lock().unwrap();
    if point.is_some() {
        CHASE_SAMPLES.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    }
    point
}

fn check_chase(pet: &WebviewWindow) {
    thread::spawn(|| {
        thread::sleep(Duration::from_secs(24));
        std::process::exit(1);
    });
    let set = |x, y| *CHASE_LOCAL.lock().unwrap() = Some(Point { x, y });
    let wait = |ms| thread::sleep(Duration::from_millis(ms));
    set(-120., 0.);
    pet.eval(
        r#"
        window.visited=new Set()
        window.visit=new MutationObserver(()=>{
          let p=$('#pet')
          for(let name of [p.dataset.chase,p.dataset.gesture]){
            if(!name || visited.has(name))continue
            visited.add(name)
            report('visit '+name+' '+Math.round(performance.now()))
          }
        })
        visit.observe($('#pet'),{attributes:true})
    "#,
    )
    .unwrap();
    pet.emit(
        "pet-command",
        serde_json::json!({"type":"set","value":{
            "sensing":false,"sound":false,"autonomous":false
        }}),
    )
    .unwrap();
    pet.emit("pet-command", serde_json::json!({"type":"stop"}))
        .unwrap();
    wait(700);
    let initial = position(pet).unwrap();
    let normal = size(pet).unwrap();
    let area = area(pet, false).unwrap();
    let target = Point {
        x: if initial.x > (area.left + area.right) / 2. {
            area.left + 150.
        } else {
            area.right - 150.
        },
        y: (area.top + area.bottom) / 2.,
    };
    *CHASE_TARGET.lock().unwrap() = Some(target);
    set(normal.0 * 0.254, normal.1 * 0.775);
    wait(920);
    pet.eval("requireCheck($('#pet').dataset.gesture==='hold' && !$('#pet').dataset.mouse,'ordinary cursor armed')").unwrap();
    set(-150., 0.);
    for _ in 0..80 {
        if size(pet).unwrap().0 == 96. {
            break;
        }
        wait(40);
    }
    assert_eq!(size(pet).unwrap(), (96., 108.));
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
    wait(2600);
    let at = position(pet).unwrap();
    let samples = CHASE_SAMPLES.load(std::sync::atomic::Ordering::Relaxed);
    eprintln!("chase {initial:?} -> {at:?}, target {target:?}, {samples} native samples");
    assert!((at.x - target.x).abs() < 120. && (at.y - target.y).abs() < 90.);
    pet.eval(r#"requireCheck(visited.has('slap') && visited.has('FlyOut') && visited.has('FlyIn')
          && !visited.has('Doze') && !visited.has('sleep'),'high five, takeoff and landing without dozing')
        const gl=$('canvas').getContext('webgl2'),pixel=new Uint8Array(4)
        gl.readPixels(gl.drawingBufferWidth/2,gl.drawingBufferHeight/2,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
        requireCheck(pixel[3]>0 && $('#pet').dataset.mouse,'mini window has visible model')"#).unwrap();
    for _ in 0..160 {
        if size(pet).unwrap() == normal {
            break;
        }
        wait(60);
    }
    wait(350);
    assert_eq!(size(pet).unwrap(), normal);
    let returned = position(pet).unwrap();
    assert!((initial.x - returned.x).abs() < 1.1 && (initial.y - returned.y).abs() < 1.1);
    pet.eval("requireCheck(!$('#pet').dataset.mouse && visited.has('return'),'returned without manual toggle')").unwrap();
    // Ensure pointer hit testing and the other gesture work after the return.
    set(normal.0 * 0.5, normal.1 * 0.77);
    wait(950);
    pet.eval("requireCheck($('#pocket-prize').dataset.prize==='snack' && !$('#pocket-prize').hidden,'first pocket after return')").unwrap();
    // Draw the copter on the next visit. Only the test WebView gets a
    // deterministic random source. A stop must also restore the window.
    set(-120., 0.);
    pet.eval("window.savedRandom = Math.random; Math.random = () => 0")
        .unwrap();
    wait(1700);
    set(normal.0 * 0.5, normal.1 * 0.77);
    wait(970);
    pet.eval("Math.random = window.savedRandom; requireCheck($('#pocket-prize').dataset.prize==='copter' && !$('#pocket-prize').hidden,'next pocket draws the copter')").unwrap();
    for _ in 0..90 {
        if size(pet).unwrap().0 == 96. {
            break;
        }
        wait(40);
    }
    assert_eq!(size(pet).unwrap(), (96., 108.));
    wait(400);
    pet.eval("requireCheck($('#pet').dataset.mouse && $('#pet').dataset.chase==='FlyOut','pocket launched flight')").unwrap();
    pet.emit("pet-command", serde_json::json!({"type":"stop"}))
        .unwrap();
    for _ in 0..50 {
        if size(pet).unwrap() == normal {
            break;
        }
        wait(40);
    }
    assert_eq!(size(pet).unwrap(), normal);
    let stopped = position(pet).unwrap();
    assert!((initial.x - stopped.x).abs() < 1.1 && (initial.y - stopped.y).abs() < 1.1);
    pet.eval("report('PASS automatic follow trip')").unwrap();
    wait(3000);
    std::process::exit(1);
}
