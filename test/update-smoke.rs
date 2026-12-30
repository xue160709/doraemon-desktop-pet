// Copied into an isolated native-check build by update-macos.mjs.
use super::*;
use std::{thread, time::Duration};
use tauri::Listener;

pub fn pointer_path() -> Option<Point> {
    None
}

pub fn chase_target() -> Option<Point> {
    None
}

pub fn install(app: &tauri::App) {
    assert!(app.config().identifier.ends_with(".update.check"));
    let handle = app.handle().clone();
    let version = handle.package_info().version.to_string();
    let output = std::env::var("PET_UPDATE_RECEIPT").unwrap();
    let direct = std::env::var("PET_UPDATE_AUTO_FROM")
        .ok()
        .map(|old| old == version);
    let exit = handle.clone();
    app.listen_any("check-outcome", move |event| {
        use std::io::Write;
        let s = event.payload();
        let mut file = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&output)
            .unwrap();
        writeln!(file, "{} {}", version, s).unwrap();
        if s.contains("TAMPER") {
            let path = exit.path().app_cache_dir().unwrap().join("pending-update");
            fs::OpenOptions::new()
                .append(true)
                .open(path)
                .unwrap()
                .write_all(b"bad")
                .unwrap();
        } else if s.contains("DEFERRED") {
            exit.request_restart();
        } else if s.contains("PASS") || s.contains("FAIL") {
            exit.exit(0);
        }
    });
    thread::spawn(move || {
        let panel = window(&handle, "panel").unwrap();
        let pet = window(&handle, "pet").unwrap();
        for _ in 0..150 {
            if pet.is_visible().unwrap_or(false) {
                break;
            }
            thread::sleep(Duration::from_millis(100));
        }
        thread::sleep(Duration::from_millis(400));
        let setup = r#"
          window.$=s=>document.querySelector(s)
          window.report=payload=>window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to',{
            target:{kind:'AnyLabel',label:'pet'},event:'check-outcome',payload
          })
          window.waitFor=async (fn,what)=>{
            for(let n=0;n<800;n++){
              if(fn())return
              await new Promise(r=>setTimeout(r,50))
            }
            throw Error(what+' timeout '+($('#update-status')?.textContent??''))
          }
          window.addEventListener('error',e=>report('FAIL '+e.message))
          window.addEventListener('unhandledrejection',e=>report('FAIL '+e.reason))
        "#;
        pet.eval(setup).unwrap();
        panel.eval(setup).unwrap();
        // Second scenario uses the real pet button and a hidden settings panel.
        if let Some(before_update) = direct {
            if before_update {
                panel
                    .eval("window.__TAURI_INTERNALS__.invoke('set_auto_update',{enabled:true})")
                    .unwrap();
                pet.eval(
                    r#"
                  (async()=>{
                    try {
                      await waitFor(()=>!$('#update-notice').hidden,'restart prompt')
                      await report('confirmed pet restart')
                      $('#notice-restart').click()
                    } catch(e){await report('FAIL '+e)}
                  })()
                "#,
                )
                .unwrap();
            } else {
                pet.eval("report('PASS restarted directly from the pet')")
                    .unwrap();
            }
            thread::sleep(Duration::from_secs(50));
            handle.exit(1);
            return;
        }
        // Only the first boot is automatic. No settings UI may be opened by
        // a network failure, a corrupt response, or a successful download.
        pet.eval(
            r#"
          (async()=>{
            try {
              if(!localStorage.getItem('pet-smoke-marker')){
                await waitFor(()=>!$('#update-notice').hidden,'verified download prompt')
                await report('pet prompt '+$('#update-notice strong').textContent)
                $('#notice-later').click()
                if(!$('#update-notice').hidden)throw Error('Later did not dismiss the prompt')
              }
              await window.__TAURI_INTERNALS__.invoke('pocket',{open:true})
            } catch(e){await report('FAIL '+e)}
          })()
        "#,
        )
        .unwrap();
        panel
            .eval(
                r#"
          window.autoLeak=false
          new MutationObserver(()=>{
            const dialog=$('#update-dialog')
            if(dialog.open || (dialog.dataset.phase && dialog.dataset.phase!=='ready'))
              window.autoLeak=true
          }).observe($('#update-dialog'),{attributes:true,attributeFilter:['open','data-phase']})
        "#,
            )
            .unwrap();
        for _ in 0..420 {
            if panel.is_visible().unwrap_or(false) {
                break;
            }
            thread::sleep(Duration::from_millis(100));
        }
        panel.eval(r#"
          (async()=>{
            const wait=phase=>waitFor(()=>$('#update-dialog').dataset.phase===phase,phase)
            const click=()=>$('#update-action').click()
            const marker=localStorage.getItem('pet-smoke-marker')
            try {
              if(autoLeak || $('#update-dialog').open)throw Error('automatic UI leaked')
              $('#options').click()
              if(marker==='ready'){
                $('#check-update').click()
                await wait('latest')
                if($('#auto-check').getAttribute('aria-checked')!=='false')throw Error('toggle lost')
                await report('PASS restarted with preferences and latest version')
                return
              }
              await waitFor(()=>$('.has-update'),'verified cache')
              $('#check-update').click()
              await wait('ready')
              if(!marker){
                await report('background failures silent and Later kept the signed update')
                $('#auto-check').click()
                await waitFor(()=>$('#auto-check').getAttribute('aria-checked')==='false','toggle')
                $('#update-later').click()
                localStorage.setItem('pet-smoke-marker','deferred')
                await new Promise(r=>setTimeout(r,600))
                await report('DEFERRED relaunch without installing')
                return
              }
              if(marker!=='deferred')throw Error('unknown stage')
              await report('TAMPER after verified cache restore')
              await new Promise(r=>setTimeout(r,200))
              click()
              await wait('error')
              await report('rejected cached data '+$('#update-status').textContent)
              click()
              await wait('available')
              click()
              await wait('error')
              await report('rejected manual download '+$('#update-status').textContent)
              click()
              await wait('available')
              click()
              await wait('ready')
              $('#update-later').click()
              if($('#update-dialog').open)throw Error('dialog still open')
              $('#check-update').click()
              await wait('ready')
              localStorage.setItem('pet-smoke-marker','ready')
              await new Promise(r=>setTimeout(r,600))
              await report('confirmed manual restart')
              click()
              await wait('error')
              throw Error($('#update-status').textContent)
            } catch(e){await report('FAIL '+e)}
          })()
        "#).unwrap();
        thread::sleep(Duration::from_secs(60));
        handle.exit(1);
    });
}
