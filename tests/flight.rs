// Exercise the same menu and native window as the desktop user. No mouse or
// keyboard events leave this test application.
fn check_flight(app: &AppHandle, pet: &WebviewWindow) {
    let sleep = |ms| thread::sleep(Duration::from_millis(ms));
    let toggle = || tray_action(app, "toggle").unwrap();
    let check_visible = |expected: bool, label: &str| {
        if pet.is_visible().unwrap() != expected {
            eprintln!("Unexpected window visibility: {label}");
            std::process::exit(1);
        }
        eprintln!("Window visible={expected} {label}");
    };
    let wait_until = |visible| {
        for _ in 0..140 {
            if pet.is_visible().unwrap() == visible {
                return;
            }
            sleep(25);
        }
        check_visible(visible, "waiting for window");
    };
    pet.eval(r#"
        const command=(type,value)=>window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to',{
            target:{kind:'AnyLabel',label:'pet'},event:'pet-command',payload:{type,value}
        })
        const prefs=JSON.parse(localStorage.getItem('dora-settings-v1'))||{}
        const flight=()=>$('#pet').dataset.flight
        let displayFrames=0
        requestAnimationFrame(function frame(){displayFrames++;requestAnimationFrame(frame)})
        function sole(){
          const c=$('canvas'),gl=c.getContext('webgl2'),p=new Uint8Array(4*c.width*c.height)
          gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,p)
          for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(p[4*(y*c.width+x)+3]>145)return y/c.height
          return 1
        }
        command('set',{effects:true,size:256,autonomous:false,sensing:false,sound:false})
        command('timer',{op:'cancel'})
        command('stop')
        window.flightProbe=()=>report(JSON.stringify({flight:flight(),sole:sole(),frames:displayFrames,
          mode:$('#pet').dataset.mode,visibility:document.visibilityState,width:innerWidth}))
    "#).unwrap();
    sleep(560);
    // One real note, held through an aborted trip and delivered only at the
    // end of the next round trip. Keep the test window's interactions muted.
    pet.eval(r#"
        window.__TAURI_INTERNALS__.invoke('play_sound',{name:null,action:true})
          .then(ok=>requireCheck(ok,'native silent preparation accepted'))
        command('typing')
    "#).unwrap();
    sleep(5600);
    pet.eval("requireCheck($('#pet').dataset.action==='Typing','keyboard appears after the curious look')").unwrap();
    sleep(5000);
    pet.eval("requireCheck($('#pet').dataset.action==='Relief','Enter and keyboard put away before departure')").unwrap();
    // These timing and foot-height checks specifically exercise the propeller.
    pet.eval("const originalRandom=Math.random; Math.random=()=>.25").unwrap();
    toggle();
    sleep(1120);
    check_visible(true, "in midair");
    pet.eval("flightProbe();requireCheck(flight()==='FlyOut' && sole()>.12 && sole()<1,'outbound frame moves the feet off the floor')").unwrap();
    toggle();
    sleep(230);
    pet.eval("flightProbe();requireCheck(flight()==='FlyIn' && sole()>.06,'reverse descends without resetting the body')").unwrap();
    toggle();
    sleep(180);
    toggle();
    sleep(2420);
    check_visible(true, "three reversals, no delayed hide");
    pet.eval("requireCheck(!flight() && sole()<.11,'reversed flight returns to ground')")
        .unwrap();
    pet.eval("requireCheck($('#pet').dataset.story==='typing' && $('#pet').dataset.action==='Relief','three reversals preserve the unsent note and the original playhead')").unwrap();

    toggle();
    sleep(2000);
    check_visible(true, "fully above the camera before hide");
    pet.eval("requireCheck(flight()==='FlyOut' && sole()===1,'transparent last outbound frame')")
        .unwrap();
    wait_until(false);
    sleep(320);
    toggle();
    wait_until(true);
    pet.eval("requireCheck(flight()==='FlyIn' && sole()===1,'native show starts without a grounded flash')").unwrap();
    pet.eval("Math.random=originalRandom").unwrap();
    sleep(1700);
    pet.eval("requireCheck(flight()==='FlyIn' && sole()<.11,'both feet landed before the propeller retracts')").unwrap();
    sleep(850);
    check_visible(true, "landed");
    pet.eval("requireCheck($('#pet').dataset.story==='delivered' && $('#pet').dataset.action==='Wink','full native round trip delivers the note after landing')").unwrap();
    pet.eval("requireCheck(!flight() && sole()<.11,'landing restores playback'); command('set',{effects:false})").unwrap();
    sleep(240);
    toggle();
    sleep(280);
    check_visible(false, "animation disabled");
    tray_action(app, "pocket").unwrap();
    wait_until(true);
    sleep(340);
    pet.eval("requireCheck(!flight() && sole()<.11,'instant return through the action panel'); command('set',{effects:prefs.effects??true,autonomous:prefs.autonomous??true,sensing:prefs.sensing??true,sound:prefs.sound??true,size:prefs.size??256})").unwrap();
    sleep(200);
    pet.eval("report('PASS reversible native visibility')")
        .unwrap();
    sleep(3000);
    std::process::exit(1);
}
