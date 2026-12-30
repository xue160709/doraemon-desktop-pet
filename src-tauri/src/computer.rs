//! Native snapshots are deliberately lossy. Bundle IDs and executable names
//! are transient and never enter IPC, files, or diagnostic logs.
use serde::Serialize;
use tauri::async_runtime::{spawn_blocking, Mutex};

#[repr(C)]
struct RawSample {
    cpu_idle: u64,
    cpu_total: u64,
    slept_ms: i64,
    idle_seconds: i32,
    battery: i32,
    external_power: i32,
    saving: i32,
    hot: i32,
    memory_busy: i32,
    fullscreen: i32,
    quiet: i32,
    displays: i32,
    app: [u8; 256],
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
extern "C" {
    fn pet_sample(out: *mut RawSample, applications: i32);
    fn pet_login(request: i32) -> i32;
}

impl RawSample {
    fn unknown() -> Self {
        Self {
            cpu_idle: 0,
            cpu_total: 0,
            slept_ms: -1,
            idle_seconds: -1,
            battery: -1,
            external_power: -1,
            saving: -1,
            hot: -1,
            memory_busy: -1,
            fullscreen: -1,
            quiet: -1,
            displays: -1,
            app: [0; 256],
        }
    }

    fn read(applications: bool) -> Self {
        let mut out = Self::unknown();
        #[cfg(any(target_os = "macos", target_os = "windows"))]
        // SAFETY: native.h matches the repr(C) layout and writes only within
        // this initialized buffer. The pointer is not retained by either OS.
        unsafe {
            pet_sample(&mut out, applications as i32)
        }
        out
    }
}

fn category(id: &[u8]) -> Option<&'static str> {
    let raw = id.split(|&b| b == 0).next()?;
    let mut buf = [0u8; 256];
    let slice = buf.get_mut(..raw.len())?;
    slice.copy_from_slice(raw);
    slice.make_ascii_lowercase();
    Some(match std::str::from_utf8(slice).ok()? {
        "" => return None,
        "@self" => "pet",
        "com.apple.finder" | "explorer.exe" => "files",
        "com.microsoft.vscode"
        | "com.todesktop.230313mzl4w4u92"
        | "com.openai.codex"
        | "com.anthropic.claudefordesktop"
        | "com.google.antigravity"
        | "com.deepseek.dsh"
        | "antigravity.exe"
        | "claude.exe"
        | "deepseek harness.exe"
        | "com.apple.dt.xcode"
        | "com.apple.terminal"
        | "com.googlecode.iterm2"
        | "cursor.exe"
        | "code.exe"
        | "codex.exe"
        | "devenv.exe"
        | "windowsterminal.exe" => "coding",
        "com.microsoft.word"
        | "com.microsoft.excel"
        | "com.apple.iwork.pages"
        | "com.apple.preview"
        | "com.apple.notes"
        | "md.obsidian"
        | "winword.exe"
        | "excel.exe"
        | "obsidian.exe"
        | "notepad.exe"
        | "acrord32.exe" => "reading",
        "com.microsoft.powerpoint" | "com.apple.iwork.keynote" | "powerpnt.exe" => "slides",
        "us.zoom.xos"
        | "com.microsoft.teams2"
        | "com.microsoft.teams"
        | "zoom.exe"
        | "teams.exe"
        | "ms-teams.exe"
        | "wemeetapp.exe"
        | "com.tencent.meeting" => "calls",
        "com.apple.music"
        | "com.spotify.client"
        | "spotify.exe"
        | "music.exe"
        | "com.netease.163music"
        | "com.tencent.qqmusicmac"
        | "qqmusic.exe"
        | "applemusic.exe"
        | "cloudmusic.exe" => "music",
        "org.videolan.vlc"
        | "com.colliderli.iina"
        | "com.apple.quicktimeplayerx"
        | "vlc.exe"
        | "mpv.exe"
        | "potplayermini64.exe"
        | "wmplayer.exe" => "video",
        "com.google.chrome"
        | "com.apple.safari"
        | "org.mozilla.firefox"
        | "com.microsoft.edgemac"
        | "chrome.exe"
        | "msedge.exe"
        | "firefox.exe"
        | "brave.exe" => "browser",
        "com.figma.desktop" | "com.adobe.photoshop" | "figma.exe" | "photoshop.exe" => "design",
        "com.tencent.xinwechat"
        | "com.tencent.qq"
        | "com.tencent.wechat"
        | "com.electron.lark"
        | "com.bytedance.lark"
        | "com.bytedance.feishu"
        | "com.larksuite.lark"
        | "com.larksuite.larkapp"
        | "feishu.exe"
        | "lark.exe"
        | "com.tinyspeck.slackmacgap"
        | "wechat.exe"
        | "weixin.exe"
        | "qq.exe"
        | "slack.exe" => "chat",
        _ => "other",
    })
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    idle_seconds: Option<u32>,
    battery: Option<u8>,
    external_power: Option<bool>,
    saving: Option<bool>,
    hot: Option<bool>,
    memory_busy: Option<bool>,
    cpu: Option<u8>,
    fullscreen: Option<bool>,
    quiet: Option<bool>,
    displays: Option<u32>,
    application: Option<&'static str>,
    woke: bool,
}

fn flag(value: i32) -> Option<bool> {
    match value {
        0 => Some(false),
        1 => Some(true),
        _ => None,
    }
}

#[derive(Default)]
pub struct Sampler(Mutex<Counters>);

#[derive(Default)]
struct Counters(Option<(u64, u64, i64)>);

impl Counters {
    fn sample(&mut self, raw: RawSample, applications: bool) -> Snapshot {
        let prev = self.0.replace((raw.cpu_idle, raw.cpu_total, raw.slept_ms));
        let woke = prev.is_some_and(|(_, _, ms)| ms >= 0 && raw.slept_ms - ms >= 2000);
        let cpu = prev.and_then(|(idle, total, _)| {
            if woke || total == 0 {
                return None;
            }
            let idle = raw.cpu_idle.checked_sub(idle)?;
            let total = raw.cpu_total.checked_sub(total)?;
            if total == 0 || idle > total {
                return None;
            }
            Some(((total - idle) as f64 * 100.0 / total as f64).round() as u8)
        });
        Snapshot {
            idle_seconds: raw.idle_seconds.try_into().ok(),
            battery: raw.battery.try_into().ok().filter(|n| *n <= 100),
            external_power: flag(raw.external_power),
            saving: flag(raw.saving),
            hot: flag(raw.hot),
            memory_busy: flag(raw.memory_busy),
            cpu,
            fullscreen: if applications {
                flag(raw.fullscreen)
            } else {
                None
            },
            quiet: flag(raw.quiet),
            displays: raw.displays.try_into().ok().filter(|n| *n > 0),
            application: if applications {
                category(&raw.app)
            } else {
                None
            },
            woke,
        }
    }
}

#[tauri::command]
pub async fn computer_state(
    window: tauri::WebviewWindow,
    sampler: tauri::State<'_, Sampler>,
    applications: bool,
) -> Result<Snapshot, String> {
    super::require_pet(&window)?;
    // Power and window-server queries can block. Preserve sample order
    // across a quick disable/re-enable without stalling window commands.
    let mut counters = sampler.0.lock().await;
    let raw = spawn_blocking(move || RawSample::read(applications))
        .await
        .map_err(|error| error.to_string())?;
    Ok(counters.sample(raw, applications))
}

#[tauri::command]
pub async fn login_item(
    window: tauri::WebviewWindow,
    enabled: Option<bool>,
) -> Result<&'static str, String> {
    if window.label() != "panel" {
        return Err("Panel only".into());
    }
    spawn_blocking(move || login_status(enabled))
        .await
        .map_err(|error| error.to_string())
}

fn login_status(enabled: Option<bool>) -> &'static str {
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    // SAFETY: the native function takes one enum-like integer, no user paths.
    let status = unsafe { pet_login(enabled.map_or(-1, i32::from)) };
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let status = -1;
    match status {
        0 => "off",
        1 => "on",
        2 => "approval",
        _ => "unavailable",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names_stay_native() {
        assert_eq!(category(b"com.microsoft.VSCode"), Some("coding"));
        assert_eq!(category(b"Code.EXE\0unread"), Some("coding"));
        assert_eq!(category(b"not-code.exe"), Some("other"));
        assert_eq!(category(b""), None);
    }

    #[test]
    fn deltas_and_unknowns() {
        let mut sampler = Counters::default();
        let mut read = |idle, total, ms| {
            let mut raw = RawSample::unknown();
            raw.cpu_idle = idle;
            raw.cpu_total = total;
            raw.slept_ms = ms;
            raw.battery = 255;
            raw.app[..8].copy_from_slice(b"Code.exe");
            sampler.sample(raw, false)
        };
        let first = read(400, 1000, 50);
        assert!(first.application.is_none() && first.battery.is_none() && first.cpu.is_none());
        assert_eq!(read(450, 1200, 51).cpu, Some(75));
        assert_eq!(read(450, 1200, 51).cpu, None);
        assert_eq!(read(500, 1300, 51).cpu, Some(50));
        assert_eq!(read(10, 20, 52).cpu, None);
        let wake = read(15, 40, 5020);
        assert!(wake.woke && wake.cpu.is_none());
        assert!(!read(18, 60, 5021).woke);
    }

    #[test]
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    #[ignore = "requires an interactive desktop with system counters"]
    fn native_read_only_smoke() {
        let mut sampler = Counters::default();
        let first = sampler.sample(RawSample::read(false), false);
        assert!(first.application.is_none() && first.fullscreen.is_none());
        // Some hosts return the same tick counters to adjacent callers.
        // Require a real delta within one normal sampling interval.
        for _ in 0..5 {
            std::thread::sleep(std::time::Duration::from_millis(300));
            let next = sampler.sample(RawSample::read(false), false);
            assert!(next.application.is_none() && next.fullscreen.is_none());
            assert!(next.idle_seconds.is_some() && next.displays.is_some());
            if next.cpu.is_some() {
                return;
            }
        }
        panic!("No CPU counter change across five native samples");
    }
}
