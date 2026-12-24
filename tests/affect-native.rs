// Isolated .affect.check WKWebViews. No system pointer or keyboard injection.
{
    // Window visibility can still describe the previous open panel. Wait for
    // the actor to confirm both the complete choice and its local record.
    let (notify, recorded) = std::sync::mpsc::channel();
    let listener = handle.listen_any("check-outcome", move |event| {
        if event.payload().contains("OK real clue recorded at the end of nod") {
            let _ = notify.send(());
        }
    });
    pet.eval("requireCheck($('#pet').dataset.ready==='true','actor WebGL ready'); $('#quick').click()").unwrap();
    wait();
    panel.eval(r#"
        $('#options').click()
        $('#story-link').click()
        $('#bond-tab').click()
        requireCheck(!$('#bond-story').hidden && $('#bond-mood').textContent.length>0,'panel received mood')
        if(!$('#forget-stories').disabled) $('#forget-stories').click()
        window.memory=$('[data-setting="rememberStories"]')
        window.moments=$('[data-setting="rememberMoments"]')
        if(moments.getAttribute('aria-checked')==='true') moments.click()
        if(memory.getAttribute('aria-checked')==='false') memory.click()
        else if(!$('#save-growth').hidden) $('#save-growth').click()
    "#).unwrap();
    wait();
    panel.eval(r#"
        requireCheck($('#save-growth').hidden && memory.getAttribute('aria-checked')==='true','opt-in received')
        requireCheck(moments.getAttribute('aria-checked')==='false' && moments.getClientRects().length>0,'separate local memory opt-in')
        moments.click()
    "#).unwrap();
    wait();
    panel.eval(r#"
        requireCheck(moments.getAttribute('aria-checked')==='true','remember moments bridged to actor')
        $('[data-choice="solve"]').click()
    "#).unwrap();
    wait();
    pet.eval(r#"
        requireCheck($('#pet').dataset.action==='PointClue' && !localStorage.getItem('dora-growth-v1'),'no credit at start')
        window.lastPetAction=$('#pet').dataset.action
        const finish=()=> {
          if($('#pet').dataset.action==='Nod') window.lastPetAction='Nod'
          if(!localStorage.getItem('dora-growth-v1')) return setTimeout(finish,100)
          const data=JSON.parse(localStorage.getItem('dora-growth-v1'))
          requireCheck(window.lastPetAction==='Nod' && data.bond.join(',')==='2,22,6' && data.days.at(-1).votes[2]===-2,'choice outcome once')
          window.beforeClue=localStorage.getItem('dora-moments-v1')
          requireCheck(JSON.parse(beforeClue)?.items?.clue?.result==='solve','real clue recorded at the end of nod')
          $('#quick').click()
        }
        finish()
    "#).unwrap();
    if recorded.recv_timeout(Duration::from_secs(45)).is_err() {
        eprintln!("Choice completion not acknowledged by the actor");
        std::process::exit(1);
    }
    handle.unlisten(listener);
    for _ in 0..100 {
        if panel.is_visible().unwrap() {break;}
        thread::sleep(Duration::from_millis(100));
    }
    if !panel.is_visible().unwrap() {
        eprintln!("Actor did not reopen the growth panel");
        std::process::exit(1);
    }
    wait();
    panel.eval(r#"
        $('#bond-more').click()
        requireCheck(!$('#bond-profile').hidden && $('.bond-meters progress').value===2 && $('#bond-emotion').textContent.length>0,'profile through native event bridge')
        $('#bond-scenes').click()
        requireCheck(!$('#bond-moments').hidden && document.querySelectorAll('[data-feeling]').length===8,'eight available moments')
        $('[data-feeling="Lonely"]').click()
    "#).unwrap();
    wait();
    pet.eval(r#"
        requireCheck($('#pet').dataset.action==='Lonely' && $('#pet').dataset.story==='feeling','play a feeling in the actor')
        window.beforeMoment=localStorage.getItem('dora-growth-v1')
        $('#quick').click()
    "#).unwrap();
    wait();
    panel.eval(r#"
        requireCheck($('[data-feeling="Lonely"]').classList.contains('present'),'current feeling reflected in the panel')
        $('#bond-more').click()
        requireCheck(($('#bond-emotion').textContent.match(/-\d+/g)||[]).length===2,'low valence and low arousal')
    "#).unwrap();
    wait();
    pet.eval(r#"
        requireCheck(window.beforeMoment===localStorage.getItem('dora-growth-v1'),'moment made no persistent change')
        requireCheck(window.beforeClue===localStorage.getItem('dora-moments-v1'),'staged loneliness did not teach a habit')
    "#).unwrap();
    wait();
    panel.eval(r#"
        $('#forget-stories').click()
        if(memory.getAttribute('aria-checked')==='true') memory.click()
    "#).unwrap();
    wait();
    pet.eval(r#"
        requireCheck($('#pet').dataset.action==='' && localStorage.getItem('dora-growth-v1')===null && !JSON.parse(localStorage.getItem('dora-settings-v1')).rememberGrowth,'cleared episode, growth and disabled saving')
        requireCheck(!localStorage.getItem('dora-moments-v1') && !JSON.parse(localStorage.getItem('dora-settings-v1')).rememberMoments,'disabled and erased shared moments')
        setTimeout(()=>report('PASS native growth'),200)
    "#).unwrap();
}
