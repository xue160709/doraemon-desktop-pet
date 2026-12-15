use super::{HashSet, Snapshot, Source, Source::*};

#[cfg(any(windows, target_os = "macos"))]
extern "C" {
    fn pet_activate(source: i32) -> i32;
}
#[cfg(target_os = "macos")]
extern "C" {
    fn pet_access();
    fn pet_music() -> i32;
    fn pet_badges(mask: i32, output: *mut i32);
}

pub(super) fn activate(source: Source) -> Result<(), ()> {
    let id = match source {
        Codex => 1,
        Claude => 2,
        Antigravity => 3,
        Deepseek => 4,
        Wechat => 5,
        Feishu => 6,
        Music => return Err(()),
    };
    #[cfg(any(windows, target_os = "macos"))]
    if unsafe { pet_activate(id) } != 0 {
        return Ok(());
    }
    Err(())
}
pub(super) fn permission() -> Result<(), ()> {
    #[cfg(target_os = "macos")]
    unsafe {
        pet_access();
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    Err(())
}

fn mask(active: &HashSet<Source>) -> i32 {
    i32::from(active.contains(&Wechat)) | (i32::from(active.contains(&Feishu)) << 1)
}

#[cfg(target_os = "macos")]
fn badges(active: &HashSet<Source>, s: &mut Snapshot) {
    let mut result = [-4; 2];
    // SAFETY: native.h writes exactly two int32_t values synchronously.
    unsafe { pet_badges(mask(active), result.as_mut_ptr()) };
    for (src, n) in [Wechat, Feishu].into_iter().zip(result) {
        if !active.contains(&src) {
            continue;
        }
        s.status.insert(
            src,
            match n {
                -2 => "permission",
                -3 => "offline",
                -1..=99999 => {
                    s.badges.insert(src, n);
                    "ready"
                }
                _ => "unavailable",
            },
        );
    }
}
#[cfg(target_os = "macos")]
fn music() -> Result<Option<&'static str>, ()> {
    match unsafe { pet_music() } {
        0 => Ok(None),
        1 => Ok(Some("Apple Music")),
        2 => Ok(Some("Spotify")),
        3 => Ok(Some("NetEase")),
        4 => Ok(Some("QQ Music")),
        _ => Err(()),
    }
}

#[cfg(windows)]
extern "C" {
    fn pet_subscribe(hwnd: *mut std::ffi::c_void, mask: i32);
    fn pet_flashes() -> i32;
}
#[cfg(windows)]
pub(super) fn register(window: &tauri::WebviewWindow, active: &HashSet<Source>) -> Result<(), ()> {
    let hwnd = window.hwnd().map_err(|_| ())?.0 as usize;
    let flags = mask(active);
    // Window subclass installation is confined to the owner thread.
    window
        .run_on_main_thread(move || unsafe { pet_subscribe(hwnd as *mut _, flags) })
        .map_err(|_| ())
}
#[cfg(windows)]
fn badges(active: &HashSet<Source>, s: &mut Snapshot) {
    let bits = unsafe { pet_flashes() };
    for (i, src) in [Wechat, Feishu].into_iter().enumerate() {
        if !active.contains(&src) {
            continue;
        }
        s.status
            .insert(src, if bits < 0 { "unavailable" } else { "flash" });
        // A flash is not an unread count. Opening the app is the best
        // available signal that its alert has been seen.
        if bits >= 0 {
            if bits & (4 << i) != 0 {
                s.badges.insert(src, 0);
            } else if bits & (1 << i) != 0 {
                s.badges.insert(src, -1);
            }
        }
    }
}
#[cfg(windows)]
fn music() -> Result<Option<&'static str>, ()> {
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager as Sessions,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Playback,
    };
    let manager = Sessions::RequestAsync()
        .and_then(|op| op.join())
        .map_err(|_| ())?;
    let list = manager.GetSessions().map_err(|_| ())?;
    for i in 0..list.Size().map_err(|_| ())? {
        let Ok(session) = list.GetAt(i) else { continue };
        if session
            .GetPlaybackInfo()
            .and_then(|x| x.PlaybackStatus())
            .ok()
            != Some(Playback::Playing)
        {
            continue;
        }
        let Ok(id) = session.SourceAppUserModelId() else {
            continue;
        };
        let app = id.to_string().to_ascii_lowercase();
        for (part, label) in [
            ("spotify", "Spotify"),
            ("applemusic", "Apple Music"),
            ("cloudmusic", "NetEase"),
            ("neteasemusic", "NetEase"),
            ("qqmusic", "QQ Music"),
            ("zunemusic", "Media Player"),
            ("foobar2000", "foobar2000"),
            ("musicbee", "MusicBee"),
        ] {
            if app.contains(part) {
                return Ok(Some(label));
            }
        }
    }
    Ok(None)
}

pub(super) fn read(active: &HashSet<Source>, s: &mut Snapshot) {
    // A zero mask releases any cached Dock handles without consulting AX.
    if cfg!(target_os = "macos") || mask(active) != 0 {
        badges(active, s)
    }
    if active.contains(&Music) {
        let playback = music();
        s.status.insert(
            Music,
            if playback.is_ok() {
                "ready"
            } else {
                "unavailable"
            },
        );
        s.player = playback.ok().flatten()
    }
}
