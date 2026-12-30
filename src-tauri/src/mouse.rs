// A temporary window frame. No position/settings writes while following.
use super::*;
mod chase;
#[cfg(target_os = "windows")]
pub mod windows_hand;
use chase::{Chase, Motion};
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
    screen: Area,
    last: Instant,
    scale: f64,
    original_scale: f64,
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

// On Windows the pointer is reported in physical desktop coordinates. Use
// the target monitor's scale for both the pointer and the temporary window.
#[cfg(target_os = "windows")]
fn locate(win: &WebviewWindow, cached: Option<(Area, f64)>) -> Result<(Point, Area, f64)> {
    let p = win.cursor_position().map_err(err)?;
    let logical = |scale: f64| Point {
        x: p.x / scale,
        y: p.y / scale,
    };
    if let Some((screen, scale)) = cached {
        if screen.contains(logical(scale)) {
            return Ok((logical(scale), screen, scale));
        }
    }
    let monitor = win
        .available_monitors()
        .map_err(err)?
        .into_iter()
        .min_by_key(|m| {
            let a = Area::from_monitor(m);
            let q = logical(m.scale_factor());
            ((q.x - q.x.clamp(a.left, a.right)).hypot(q.y - q.y.clamp(a.top, a.bottom))
                * m.scale_factor()) as u64
        })
        .ok_or("No display available")?;
    let scale = monitor.scale_factor();
    Ok((logical(scale), Area::from_monitor(&monitor), scale))
}

#[cfg(not(target_os = "windows"))]
fn locate(win: &WebviewWindow, cached: Option<(Area, f64)>) -> Result<(Point, Area, f64)> {
    let p = cursor(win)?;
    if let Some((a, scale)) = cached {
        if a.contains(p) {
            return Ok((p, a, scale));
        }
    }
    let screen = win
        .available_monitors()
        .map_err(err)?
        .iter()
        .map(Area::from_monitor)
        .min_by_key(|a| {
            (p.x - p.x.clamp(a.left, a.right)).hypot(p.y - p.y.clamp(a.top, a.bottom)) as u64
        })
        .unwrap_or(area(win, false)?);
    Ok((p, screen, 1.))
}

fn place(win: &WebviewWindow, p: Point, _scale: f64) -> Result<()> {
    #[cfg(target_os = "windows")]
    return win
        .set_position(tauri::PhysicalPosition::new(
            (p.x * _scale).round() as i32,
            (p.y * _scale).round() as i32,
        ))
        .map_err(err);
    #[cfg(not(target_os = "windows"))]
    move_to(win, p)
}

pub fn restore(win: &WebviewWindow) -> Result<()> {
    let state = win.state::<Follow>();
    let mut lock = state.0.lock().unwrap();
    if let Some(s) = lock.as_ref() {
        place(win, s.original, s.original_scale)?;
        win.set_size(LogicalSize::new(s.size.0, s.size.1))
            .map_err(err)?;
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
    let mut lock = state.0.lock().unwrap();
    if lock.is_some() {
        return Ok(());
    }
    let original = position(&window)?;
    let original_scale = window.scale_factor().map_err(err)?;
    let size = size(&window)?;
    let (point, screen, scale) = locate(&window, None)?;
    #[cfg(feature = "native-check")]
    let (point, screen, scale) = if let Some(p) = native_check::chase_target() {
        (p, area(&window, false)?, original_scale)
    } else {
        (point, screen, scale)
    };
    let home = Point {
        x: original.x + (size.0 - W) / 2.,
        y: original.y + (size.1 - H) * 0.95,
    };
    let temporary = matches!(source.as_deref(), Some("hand" | "copter"));
    let current = if temporary {
        screen.fit(home, W, H)
    } else {
        destination(screen, point, &mut true)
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
        original_scale,
        size,
        chase,
        home,
        screen,
        scale,
        last: Instant::now(),
    });
    window.set_size(LogicalSize::new(W, H)).map_err(err)?;
    place(&window, current, scale)
}

#[tauri::command]
pub fn mouse_step(window: WebviewWindow) -> Result<Sample> {
    require_pet(&window)?;
    let state = window.state::<Follow>();
    let mut lock = state.0.lock().unwrap();
    let s = lock.as_mut().ok_or("Mouse mode ended")?;
    let (point, screen, scale) = locate(&window, Some((s.screen, s.scale)))?;
    #[cfg(feature = "native-check")]
    let (point, screen, scale) = if let Some(p) = native_check::chase_target() {
        (p, s.screen, s.scale)
    } else {
        (point, screen, scale)
    };
    let before = s.chase.at;
    let changed = scale != s.scale;
    if changed {
        s.chase.at.x *= s.scale / scale;
        s.chase.at.y *= s.scale / scale;
    }
    s.scale = scale;
    s.screen = screen;
    let now = Instant::now();
    let buttons = buttons();
    #[cfg(feature = "native-check")]
    let buttons = if native_check::chase_target().is_some() {
        0
    } else {
        buttons
    };
    let motion = s
        .chase
        .step(screen, point, buttons, s.home, (now - s.last).as_secs_f64());
    s.last = now;
    let next = s.chase.at;
    if !motion.done
        && (changed || next.x.round() != before.x.round() || next.y.round() != before.y.round())
    {
        place(&window, next, scale)?;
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
            let _ = handle.emit_to("panel", "hand-state", result);
            let _ = handle.emit_to("pet", "hand-state", result);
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
