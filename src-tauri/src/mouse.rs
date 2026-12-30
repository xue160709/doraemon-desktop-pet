// A temporary window frame. No position/settings writes while following.
use super::*;
mod chase;
#[cfg(any(windows, all(unix, test)))]
mod guard;
#[cfg(target_os = "windows")]
pub mod windows_hand;
use chase::{Chase, Motion};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Instant;

const W: f64 = 96.;
const H: f64 = 108.;
#[derive(Default)]
pub struct Follow(Mutex<Option<Session>>);
struct Session {
    original: Point,
    size: (f64, f64),
    chase: Chase,
    home: Point,
    screen: Display,
    last: Instant,
    original_screen: Display,
}

#[derive(Serialize)]
pub struct Sample {
    point: Point,
    buttons: u32,
    motion: Motion,
}

pub(super) fn buttons() -> u32 {
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    {
        extern "C" {
            fn pet_mouse_buttons() -> u32;
        }
        // Only the current three button bits; no event tap or input history.
        unsafe { pet_mouse_buttons() & 7 }
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        0
    }
}

fn destination(screen: Area, p: Point, right: &mut bool) -> Point {
    if p.x + W + 14. > screen.right {
        *right = false;
    } else if p.x - W - 14. < screen.left {
        *right = true;
    }
    screen.fit(
        Point {
            x: p.x + if *right { 14. } else { -W - 14. },
            y: p.y - H * 0.42,
        },
        W,
        H,
    )
}

// Restore both the rectangle and event ownership. A failed OS call leaves
// the session available for a retry by the panel, tray or next resize.
pub fn restore(win: &WebviewWindow) -> Result<()> {
    let state = win.state::<Follow>();
    let mut lock = state.0.lock().map_err(|_| "Mouse state unavailable")?;
    if let Some(s) = lock.as_ref() {
        let rect = s
            .original_screen
            .restore(win, s.original, s.size.0, s.size.1);
        let clicks = win.set_ignore_cursor_events(false).map_err(err);
        rect?;
        clicks?;
        *lock = None;
    }
    Ok(())
}

#[tauri::command]
pub fn mouse_mode(window: WebviewWindow, enabled: bool, source: Option<String>) -> Result<()> {
    require_pet(&window)?;
    if !enabled {
        return restore(&window);
    }
    let state = window.state::<Follow>();
    let mut lock = state.0.lock().map_err(|_| "Mouse state unavailable")?;
    if lock.is_some() {
        return Ok(());
    }
    let original = position(&window)?;
    let original_screen = screen_for(&window, false)?;
    let size = size(&window)?;
    let (point, screen) = locate(&window, None)?;
    #[cfg(feature = "native-check")]
    let (point, screen) = if let Some(p) = native_check::chase_target() {
        (p, original_screen)
    } else {
        (point, screen)
    };
    let home = Point {
        x: original.x + (size.0 - W) / 2.,
        y: original.y + (size.1 - H) * 0.95,
    };
    let temporary = matches!(source.as_deref(), Some("hand" | "copter"));
    let current = if temporary {
        screen
            .work
            .fit(home.scaled(original_screen.scale / screen.scale), W, H)
    } else {
        destination(screen.work, point, &mut true)
    };
    let chase = Chase::new(
        current,
        point,
        temporary,
        source.as_deref() == Some("copter"),
    );
    // Keep the original rectangle available even when a window operation fails.
    window.set_ignore_cursor_events(true).map_err(err)?;
    *lock = Some(Session {
        original,
        original_screen,
        size,
        chase,
        home,
        screen,
        last: Instant::now(),
    });
    drop(lock);
    if let Err(error) = screen.set_frame(&window, current, W, H) {
        // Do not rely on an IPC reply reaching the WebView to undo a
        // half-applied start (e.g. if it reloads during this command).
        restore(&window)?;
        return Err(error);
    }
    Ok(())
}

#[tauri::command]
pub fn mouse_step(window: WebviewWindow) -> Result<Sample> {
    require_pet(&window)?;
    let state = window.state::<Follow>();
    let mut lock = state.0.lock().map_err(|_| "Mouse state unavailable")?;
    let s = lock.as_mut().ok_or("Mouse mode ended")?;
    let (point, screen) = locate(&window, Some(s.screen))?;
    #[cfg(feature = "native-check")]
    let test_target = native_check::chase_target();
    #[cfg(feature = "native-check")]
    let (point, screen) = test_target.map_or((point, screen), |p| (p, s.screen));
    let before = s.chase.at;
    let changed = screen.scale != s.screen.scale;
    if changed {
        s.chase.rescale(s.screen.scale / screen.scale);
    }
    s.screen = screen;
    let now = Instant::now();
    let buttons = buttons();
    #[cfg(feature = "native-check")]
    let buttons = if test_target.is_some() { 0 } else { buttons };
    let motion = s.chase.step(
        screen.work,
        point,
        buttons,
        s.home.scaled(s.original_screen.scale / screen.scale),
        (now - s.last).as_secs_f64(),
    );
    s.last = now;
    let next = s.chase.at;
    if !motion.done {
        let physical = |p: Point| ((p.x * screen.scale).round(), (p.y * screen.scale).round());
        if changed {
            screen.set_frame(&window, next, W, H)?;
        } else if physical(next) != physical(before) {
            screen.place(&window, next)?;
        }
    }
    Ok(Sample {
        point,
        buttons,
        motion,
    })
}

#[test]
fn flips_at_edges_without_flapping() {
    let a = Area {
        left: -1280.,
        top: 20.,
        right: 0.,
        bottom: 900.,
    };
    let mut right = true;
    for (x, y, expected) in [
        (-5., 10., false),
        (-400., 450., false),
        (-1279., 900., true),
    ] {
        let p = destination(a, Point { x, y }, &mut right);
        assert_eq!(right, expected);
        assert!(p.x >= a.left && p.x + W <= a.right && p.y >= a.top && p.y + H <= a.bottom);
        assert!(p.x > x || p.x + W < x);
    }
}

// Cocoa owns the cursor independently of both WebViews, including while the pet sleeps.
static HAND_ACTIVE: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub fn hand_status() -> bool {
    HAND_ACTIVE.load(Ordering::Acquire)
}

#[cfg(any(target_os = "macos", windows))]
fn publish_hand(app: &AppHandle, result: i32) {
    HAND_ACTIVE.store(result == 1, Ordering::Release);
    let _ = app.emit_to("panel", "hand-state", result);
    let _ = app.emit_to("pet", "hand-state", result);
}

#[cfg(target_os = "macos")]
pub fn install_hand(app: &AppHandle) {
    static OWNER: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();
    extern "C" fn interrupted(result: i32) {
        if let Some(app) = OWNER.get() {
            publish_hand(app, result);
        }
    }
    extern "C" {
        fn pet_hand_on_interrupt(callback: extern "C" fn(i32));
        #[cfg(not(any(feature = "native-check", feature = "activity-check")))]
        fn pet_hand_recover();
    }
    let _ = OWNER.set(app.clone());
    // The notification runs on the AppKit main queue. Only the function
    // pointer is retained by Objective-C. Test webviews use isolated profiles.
    unsafe {
        pet_hand_on_interrupt(interrupted);
        #[cfg(not(any(feature = "native-check", feature = "activity-check")))]
        pet_hand_recover();
    }
}

#[cfg(target_os = "macos")]
pub fn stop_hand() {
    extern "C" {
        fn pet_hand_stop();
    }
    unsafe { pet_hand_stop() }
}

#[tauri::command]
pub fn toggle_hand(app: AppHandle) -> Result<()> {
    #[cfg(target_os = "macos")]
    {
        let handle = app.clone();
        app.run_on_main_thread(move || {
            extern "C" {
                fn pet_hand_toggle(data: *const u8, len: usize) -> i32;
            }
            static IMAGE: &[u8] = include_bytes!("../../dist/hand-cursor.png");
            let result = unsafe { pet_hand_toggle(IMAGE.as_ptr(), IMAGE.len()) };
            publish_hand(&handle, result);
        })
        .map_err(err)
    }
    #[cfg(target_os = "windows")]
    {
        windows_hand::toggle(app);
        Ok(())
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    app.emit_to("pet", "pet-command", serde_json::json!({"type":"mouse"}))
        .map_err(err)
}

#[tauri::command]
pub fn hand_cue(window: WebviewWindow, kind: i32, prize: Option<String>) -> Result<()> {
    if !(0..=15).contains(&kind) || (window.label() != "pet" && window.label() != "panel") {
        return Err("Invalid hand gesture".into());
    }
    #[cfg(not(target_os = "macos"))]
    let _ = prize;
    #[cfg(target_os = "macos")]
    window
        .run_on_main_thread(move || {
            extern "C" {
                fn pet_hand_cue(kind: i32, prize: i32);
            }
            unsafe {
                pet_hand_cue(
                    kind,
                    match prize.as_deref() {
                        Some("copter") => 7,
                        Some("lens") => 8,
                        Some("pencil") => 9,
                        Some("grow") => 11,
                        Some("shrink") => 12,
                        Some("snack") => 14,
                        _ => 0,
                    },
                );
            }
        })
        .map_err(err)?;
    Ok(())
}
