// Reload just the model WebView. The panel must keep its screen, receive
// fresh state and resume the expanded playhead without a second user click.
fn check_reload(app: &AppHandle, pet: &WebviewWindow, panel: &WebviewWindow) {
    let pet = pet.clone();
    app.once_any("check-reload", move |_| {
        pet.eval("location.reload()").unwrap();
    });
    pocket(app.clone(), true).unwrap();
    panel
        .eval(
            r#"
        ;(async()=>{
          const until=async(condition,label,ms=12000)=>{
            const deadline=performance.now()+ms
            while(!condition()){
              if(performance.now()>deadline)throw Error(label)
              await new Promise(resolve=>setTimeout(resolve,50))
            }
          }
          const root=$('#pocket')
          await until(()=>root?.dataset.mode && root.dataset.mode!=='loading','initial state')
          if($('#controls').hidden)$('#playback').click()
          if(root.dataset.mode!=='sleep')$('#sleep').click()
          await until(()=>root.dataset.mode==='sleep','sleep before reload')
          await requireCheck(!$('#controls').hidden,'expanded panel before reload')
          await window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to',{
            target:{kind:'AnyLabel',label:'pet'},event:'check-reload',payload:true
          })
          await until(()=>root.dataset.mode!=='sleep','panel did not reconnect',90000)
          await requireCheck(!$('#controls').hidden && root.isConnected,'same panel received new pet state')
          $('#cards').children[1].click()
          await until(()=>root.dataset.playing==='Angry','manual action after reload')
          const time=()=>parseFloat($('#status span').textContent)
          const initial=time()
          await until(()=>root.dataset.playing==='Angry' && time()>initial,'progress did not resume')
          await requireCheck(!$('#stop').hidden,'progress resumed after pet reload')
          await report('PASS panel survived pet reload')
        })().catch(e=>report('FAIL '+e.message))
    "#,
        )
        .unwrap();
    thread::sleep(Duration::from_secs(140));
    eprintln!("Panel reload check timed out");
    std::process::exit(1);
}
