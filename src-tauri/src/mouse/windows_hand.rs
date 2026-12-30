// The process that owns the backup must outlive an unexpected WebView/app
// exit. Use a private pipe, no files, registry settings or input hooks.
use super::{AppHandle, Emitter, Image, Mutex};
use std::io::{Read, Write};
use std::os::windows::process::CommandExt;
use std::process::{Child, Command, Stdio};

const FLAG: &str = "--round-cursor-guard";
static GUARD: Mutex<Option<Child>> = Mutex::new(None);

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

fn start() -> std::io::Result<Child> {
    let mut child = Command::new(std::env::current_exe()?)
        .arg(FLAG)
        .creation_flags(0x08000000) // CREATE_NO_WINDOW
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let mut ack = [0];
    let ready = child
        .stdin
        .as_mut()
        .unwrap()
        .write_all(&[1])
        .and_then(|_| child.stdout.as_mut().unwrap().read_exact(&mut ack));
    if ready.is_err() || ack != [1] {
        let _ = child.wait();
        return Err(std::io::Error::other("Could not activate round cursor"));
    }
    Ok(child)
}

fn finish(mut child: Child) -> bool {
    drop(child.stdin.take());
    child.wait().is_ok_and(|status| status.success())
}

pub fn stop() {
    if let Some(child) = GUARD.lock().unwrap().take() {
        finish(child);
    }
}

pub fn toggle(app: AppHandle) {
    // Don't stall the window thread during helper startup.
    std::thread::spawn(move || {
        let mut guard = GUARD.lock().unwrap();
        let result = if let Some(child) = guard.take() {
            if finish(child) {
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
        drop(guard);
        let _ = app.emit_to("panel", "hand-state", result);
        let _ = app.emit_to("pet", "hand-state", result);
    });
}
