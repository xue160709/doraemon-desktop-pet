// WebViews may suspend JS timers while hidden. One sleeping worker keeps the
// menu-bar reminder alive, without sampling the computer or creating a service.
use std::{
    sync::mpsc::{self, RecvTimeoutError, Sender},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager};

type Deadline = Option<u64>;

struct Request {
    end: Deadline,
    app: AppHandle,
    sound: Option<String>,
    active: bool,
}

mod output;

pub struct Alarm {
    scheduler: Sender<Request>,
    output: output::Player,
}

fn sample(name: &str) -> Option<&'static [u8]> {
    macro_rules! clips {
        ($($id:literal),* $(,)?) => {
            match name {
                $($id => Some(&include_bytes!(concat!("../../assets/sounds/", $id, ".wav"))[..]),)*
                _ => None,
            }
        }
    }
    clips!(
        "head",
        "nose",
        "belly",
        "hand",
        "foot",
        "bell",
        "drop",
        "wake",
        "angry",
        "crouch",
        "jump",
        "land",
        "stomp",
        "stomp2",
        "stomp3",
        "step",
        "tip",
        "swish",
        "kick",
        "wobble",
        "spin",
        "shuffle",
        "wink",
        "kiss",
        "puzzle",
        "ha",
        "hee",
        "sniff",
        "sneeze",
        "gasp",
        "tear",
        "babble",
        "nod",
        "cheer",
        "huff",
        "yawn",
        "snore",
        "sigh",
        "whistle",
        "whistle2",
        "back",
        "done",
        "finish",
        "focus",
        "later",
        "reminder",
        "rest",
        "praise",
        "rustle",
        "split",
        "bite",
        "gulp",
        "fold",
        "stamp",
        "pencil",
        "keyleft",
        "keyright",
        "enter",
        "takeoff",
        "approach",
        "aiask",
        "aiapprove",
    )
}

fn submit_sound(player: &output::Player, pet: bool, name: Option<&str>, action: bool) -> bool {
    // A scene can prepare the device ahead of its first authored contact.
    // Preparation is silent and cannot take the timer's channel.
    let Some(name) = name else {
        return pet && action && player.prepare();
    };
    let Some(wav) = sample(name) else {
        return false;
    };
    player.play(wav, output::Cue::for_name(name, action))
}

#[tauri::command]
pub fn play_sound(
    window: tauri::WebviewWindow,
    name: Option<String>,
    action: Option<bool>,
) -> Result<bool, String> {
    if !matches!(window.label(), "panel" | "pet") {
        return Err("Unknown window".into());
    }
    Ok(submit_sound(
        &window.state::<Alarm>().output,
        window.label() == "pet",
        name.as_deref(),
        action.unwrap_or(false),
    ))
}

#[tauri::command]
pub fn stop_sound(window: tauri::WebviewWindow, action: bool) -> Result<(), String> {
    super::require_pet(&window)?;
    window.state::<Alarm>().output.stop(action);
    Ok(())
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn mark(app: &AppHandle, due: bool) {
    let items = app.state::<super::TrayItems>();
    let first = &items.0[0];
    if let Ok(label) = first.text() {
        let base = label.trim_start_matches("⏰ ");
        let _ = first.set_text(if due {
            format!("⏰ {base}")
        } else {
            base.to_string()
        });
    }
    #[cfg(target_os = "macos")]
    if let Some(tray) = app.tray_by_id("pet") {
        // On macOS tray-icon skips NSStatusBarButton.setTitle for None.
        // An explicit empty string removes the previous visible title.
        let _ = tray.set_title(Some(if due { "⏰" } else { "" }));
    }
}

pub fn install(app: AppHandle) {
    let (tx, rx) = mpsc::channel::<Request>();
    let output = output::Player::new();
    app.manage(Alarm {
        scheduler: tx,
        output: output.clone(),
    });
    std::thread::spawn(move || {
        let mut pending: Option<Request> = None;
        let mut sounded = false;
        loop {
            // Recheck wall time after wake or a system clock change. No polling
            // at all when the timer is paused or there is no pending deadline.
            let request = match &pending {
                None => match rx.recv() {
                    Ok(next) => next,
                    Err(_) => break,
                },
                Some(current) => {
                    let end = current.end.unwrap();
                    let wait = end.saturating_sub(now_ms()).min(1000);
                    match rx.recv_timeout(Duration::from_millis(wait)) {
                        Ok(next) => next,
                        Err(RecvTimeoutError::Disconnected) => break,
                        Err(RecvTimeoutError::Timeout) => {
                            if now_ms() < end {
                                continue;
                            }
                            let mut due = pending.take().unwrap();
                            let _ = due.app.emit_to("pet", "timer-wake", end);
                            due.end = Some(0);
                            due
                        }
                    }
                }
            };
            // Both WebView and native deadlines can fire. One sound per due
            // period, including a delayed sound when quiet mode ends.
            let due = request.end == Some(0);
            let _ = request.app.state::<super::TrayItems>().0[6].set_enabled(request.active);
            mark(&request.app, due);
            if !due {
                sounded = false;
            }
            if let Some(name) = request.sound.clone().filter(|_| due && !sounded) {
                sounded = true;
                if let Some(wav) = sample(&name) {
                    let accepted = output.play(wav, output::Cue::Timer);
                    #[cfg(feature = "native-check")]
                    eprintln!("Native timer sound queued: {accepted}");
                    let _ = accepted;
                }
            }
            pending = if due || request.end.is_none() {
                None
            } else {
                Some(request)
            };
        }
    });
}

#[tauri::command]
pub fn set_alarm(
    window: tauri::WebviewWindow,
    alarm: tauri::State<'_, Alarm>,
    end: Deadline,
    sound: Option<String>,
    active: Option<bool>,
) -> Result<(), String> {
    super::require_pet(&window)?;
    alarm
        .scheduler
        .send(Request {
            end,
            app: window.app_handle().clone(),
            sound,
            active: active.unwrap_or(end.is_some()),
        })
        .map_err(|e| e.to_string())
}
