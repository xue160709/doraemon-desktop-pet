// The process that owns the backup must outlive an unexpected WebView/app
// exit. Use a private pipe, no files, registry settings or input hooks.
use super::{guard::Guard, publish_hand, AppHandle, Image};
use std::io::{Read, Write};
use std::os::windows::process::CommandExt;
use std::process::{Command, Stdio};
use std::time::Duration;
use tauri::async_runtime::{self, Mutex};

const FLAG: &str = "--round-cursor-guard";
static GUARD: Mutex<Option<Guard>> = Mutex::const_new(None);
const RESTORE_TIMEOUT: Duration = Duration::from_secs(1);

pub fn guard_mode() -> bool {
    if std::env::args_os().nth(1).as_deref() != Some(std::ffi::OsStr::new(FLAG)) {
        return false;
    }
    extern "C" {
        fn pet_arrow_start(rgba: *const u8, width: u32) -> i32;
        fn pet_arrow_stop() -> i32;
    }
    let mut input = std::io::stdin().lock();
    let mut output = std::io::stdout().lock();
    let mut byte = [0];
    if input.read_exact(&mut byte).is_err() || byte != [1] {
        return true;
    }
    let Ok(icon) = Image::from_bytes(include_bytes!("../../../dist/hand-cursor.png")) else {
        return true;
    };
    if icon.width() != icon.height() || icon.width() != 176 || icon.rgba().len() != 176 * 176 * 4 {
        return true;
    }
    // SAFETY: the C function copies a validated square RGBA buffer synchronously.
    if unsafe { pet_arrow_start(icon.rgba().as_ptr(), icon.width()) } == 1 {
        if output.write_all(&[1]).and_then(|_| output.flush()).is_ok() {
            // An explicit stop and EOF (parent death) have the same effect.
            let _ = input.read_exact(&mut byte);
        }
        if unsafe { pet_arrow_stop() } != 1 {
            std::process::exit(1);
        }
    }
    true
}

fn start() -> std::io::Result<Guard> {
    let child = Command::new(std::env::current_exe()?)
        .arg(FLAG)
        .creation_flags(0x08000000) // CREATE_NO_WINDOW
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    Guard::start(child, Duration::from_secs(5))
}

pub fn stop() {
    // If startup is still running, process exit closes the pipe as well.
    if let Ok(mut guard) = GUARD.try_lock() {
        if let Some(child) = guard.take() {
            child.stop(RESTORE_TIMEOUT);
        }
    }
}

pub fn toggle(app: AppHandle) {
    // A second click while the helper is starting still means "turn off".
    // Queue it without blocking the window thread or losing the request.
    async_runtime::spawn(async move {
        let mut guard = GUARD.lock().await;
        let _ = async_runtime::spawn_blocking(move || {
            let result = if let Some(child) = guard.take() {
                if child.stop(RESTORE_TIMEOUT) {
                    0
                } else {
                    -2
                }
            } else if let Ok(child) = start() {
                *guard = Some(child);
                1
            } else {
                -1
            };
            publish_hand(&app, result);
        })
        .await;
    });
}
