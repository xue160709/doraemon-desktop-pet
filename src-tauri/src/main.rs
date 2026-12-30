#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(feature = "native-check")]
#[path = "../../test/native.rs"]
mod native_check;

#[cfg(feature = "activity-check")]
#[path = "../../tests/activity-native.rs"]
mod activity_check;

mod activity;
mod alarm;
mod computer;
mod display;
mod mouse;
mod music;
mod updates;
mod visibility;

use display::{locate, remember, saved_screen, screen_for, Display};
use serde::{Deserialize, Serialize};
#[cfg(any(feature = "native-check", feature = "activity-check"))]
use std::fs;
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, Monitor, WebviewWindow, WindowEvent,
};

type Result<T> = std::result::Result<T, String>;

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
struct Point {
    x: f64,
    y: f64,
}

#[derive(Clone, Copy, Debug)]
struct Area {
    left: f64,
    top: f64,
    right: f64,
    bottom: f64,
}

impl Area {
    fn from_monitor(m: &Monitor) -> Self {
        let frame = m.work_area();
        let origin = frame.position.to_logical::<f64>(m.scale_factor());
        let size = frame.size.to_logical::<f64>(m.scale_factor());
        Self {
            left: origin.x,
            top: origin.y,
            right: origin.x + size.width,
            bottom: origin.y + size.height,
        }
    }
    fn contains(&self, p: Point) -> bool {
        (self.left..self.right).contains(&p.x) && (self.top..self.bottom).contains(&p.y)
    }
    fn width_limit(&self) -> u32 {
        // Round down to a slider step. Keep the entire jump and both feet
        // inside the usable desktop, excluding the menu bar and Dock.
        let width = (self.right - self.left).min((self.bottom - self.top) / 1.125);
        ((width.min(960.) / 16.).floor() as u32) * 16
    }
    fn fit(&self, p: Point, w: f64, h: f64) -> Point {
        Point {
            x: p.x.clamp(self.left, self.left.max(self.right - w)),
            y: p.y.clamp(self.top, self.top.max(self.bottom - h)),
        }
    }
    // The camera projects the ground at about 95% of the canvas height.
    fn anchored(&self, p: Point, old: f64, width: f64) -> Point {
        let delta = old - width;
        self.fit(
            Point {
                x: (p.x + delta * 0.5).round(),
                y: (p.y + delta * 1.125 * 0.95).round(),
            },
            width,
            width * 1.125,
        )
    }
    fn launch_position(&self, saved: Option<Point>, w: f64, h: f64) -> Point {
        self.fit(
            saved.unwrap_or(Point {
                x: self.right - w - 12.,
                y: self.bottom - h - 6.,
            }),
            w,
            h,
        )
    }
    fn panel(&self, pet: Point, w: f64, h: f64, pw: f64, ph: f64) -> Point {
        // Transparent margins grow with the character. Stay outside the quick
        // button (85% across) while bringing the panel closer on large sizes.
        let inset = (w * 0.145).round();
        let x = if pet.x - self.left > self.right - pet.x - w {
            pet.x - pw + inset
        } else {
            pet.x + w - inset
        };
        self.fit(
            Point {
                x,
                y: pet.y + h - ph + 6.,
            },
            pw,
            ph,
        )
    }
}

fn err(e: tauri::Error) -> String {
    e.to_string()
}
fn window(app: &AppHandle, label: &str) -> Result<WebviewWindow> {
    app.get_webview_window(label)
        .ok_or_else(|| format!("Missing window {label}"))
}
fn position(win: &WebviewWindow) -> Result<Point> {
    let p = win
        .outer_position()
        .map_err(err)?
        .to_logical::<f64>(win.scale_factor().map_err(err)?);
    Ok(Point { x: p.x, y: p.y })
}
fn size(win: &WebviewWindow) -> Result<(f64, f64)> {
    let s = win
        .outer_size()
        .map_err(err)?
        .to_logical::<f64>(win.scale_factor().map_err(err)?);
    Ok((s.width, s.height))
}
#[cfg(feature = "native-check")]
fn area(win: &WebviewWindow, primary: bool) -> Result<Area> {
    Ok(screen_for(win, primary)?.work)
}
fn place_panel(app: &AppHandle) -> Result<()> {
    let pet = window(app, "pet")?;
    let panel = window(app, "panel")?;
    let (w, h) = size(&pet)?;
    let (pw, ph) = size(&panel)?;
    let screen = screen_for(&pet, false)?;
    screen.place(&panel, screen.work.panel(position(&pet)?, w, h, pw, ph))
}
#[tauri::command]
fn pocket(app: AppHandle, open: bool) -> Result<()> {
    let panel = window(&app, "panel")?;
    if open {
        mouse::restore(&window(&app, "pet")?)?;
        show_pet(&app)?;
        place_panel(&app)?;
        panel.show().map_err(err)?;
        panel.set_focus().map_err(err)?;
    } else {
        panel.hide().map_err(err)?;
    }
    app.emit("pocket-visible", open).map_err(err)
}
fn show_pet(app: &AppHandle) -> Result<()> {
    visibility::request(app, Some(true))
}
#[tauri::command]
fn home(app: AppHandle) -> Result<()> {
    let pet = window(&app, "pet")?;
    mouse::restore(&pet)?;
    let (w, h) = size(&pet)?;
    let screen = screen_for(&pet, true)?;
    let p = screen.work.launch_position(None, w, h);
    screen.set_frame(&pet, p, w, h)?;
    remember_move(&pet, p, w, screen, true)?;
    show_pet(&app)?;
    place_panel(&app)?;
    app.emit_to("pet", "monitor-changed", ()).map_err(err)
}
#[tauri::command]
fn launch_size() -> Option<u32> {
    std::env::args().find_map(|arg| match arg.as_str() {
        "--size=s" => Some(192),
        "--size=m" => Some(256),
        "--size=l" => Some(320),
        "--size=xl" => Some(640),
        _ => None,
    })
}
// Keep the unzoomed rectangle even when the enlarged window hits a screen
// edge. Reversing the clamped move would otherwise drift on every reminder.
#[derive(Default)]
struct AlarmAnchor(std::sync::Mutex<Option<(Point, f64)>>);

#[derive(Serialize)]
struct Layout {
    limit: u32,
    width: f64,
    offset: Point,
}

fn remember_move(
    win: &WebviewWindow,
    p: Point,
    width: f64,
    screen: Display,
    home: bool,
) -> Result<()> {
    let a = screen.work;
    let anchor = win.state::<AlarmAnchor>();
    let mut normal = anchor.0.lock().unwrap();
    let saved = if let Some((ref mut origin, base)) = *normal {
        *origin = if home {
            a.launch_position(None, base, base * 1.125)
        } else {
            a.anchored(p, width, base)
        };
        *origin
    } else {
        p
    };
    drop(normal);
    remember(win, saved, screen)
}

fn validate_pet_size(width: u32, display: u32) -> Result<()> {
    let preset = matches!(width, 192 | 256 | 320);
    let extra_large = (480..=960).contains(&width) && width.is_multiple_of(16);
    if !(preset || extra_large) {
        return Err("Invalid pet size".into());
    }
    if display != width
        && (!preset || !(width..=width * 3 / 2).contains(&display) || !display.is_multiple_of(8))
    {
        return Err("Invalid reminder size".into());
    }
    Ok(())
}

#[tauri::command]
fn resize_pet(app: AppHandle, width: u32, display: u32, initial: bool) -> Result<Layout> {
    validate_pet_size(width, display)?;
    let pet = window(&app, "pet")?;
    mouse::restore(&pet)?;
    let (screen, saved) = if initial {
        saved_screen(&pet)?
    } else {
        (screen_for(&pet, false)?, None)
    };
    let a = screen.work;
    let limit = a.width_limit();
    let base = width.min(limit) as f64;
    let w = display.min(limit) as f64;
    let h = w * 1.125;
    let anchor = app.state::<AlarmAnchor>();
    let previous = *anchor.0.lock().unwrap();
    let (origin, changed) = if initial {
        (a.launch_position(saved, base, base * 1.125), false)
    } else {
        let (p, old) = match previous {
            Some(rect) => rect,
            None => (position(&pet)?, size(&pet)?.0),
        };
        // Manual changes keep the existing bottom-centre resize behaviour.
        let normal = a.fit(
            Point {
                x: p.x + (old - base) * 0.5,
                y: p.y + (old - base) * 1.125,
            },
            base,
            base * 1.125,
        );
        (normal, old != base)
    };
    let next = a.anchored(origin, base, w);
    screen.set_frame(&pet, next, w, h)?;
    *anchor.0.lock().unwrap() = (w > base).then_some((origin, base));
    if changed {
        remember(&pet, origin, screen)?;
    }
    // Use the requested frame. OS setters may commit after this command.
    let panel = window(&app, "panel")?;
    let (pw, ph) = size(&panel)?;
    screen.place(&panel, a.panel(next, w, h, pw, ph))?;
    Ok(Layout {
        limit,
        width: w,
        offset: Point {
            x: origin.x - next.x,
            y: origin.y - next.y,
        },
    })
}

#[cfg(target_os = "macos")]
fn cursor(_: &WebviewWindow) -> Result<Point> {
    extern "C" {
        fn pet_cursor(x: *mut f64, y: *mut f64);
    }
    let mut point = Point { x: 0., y: 0. };
    // SAFETY: pet_cursor writes both coordinates synchronously and retains no pointers.
    unsafe { pet_cursor(&mut point.x, &mut point.y) }
    Ok(point)
}

#[cfg(not(target_os = "macos"))]
fn cursor(win: &WebviewWindow) -> Result<Point> {
    let scale = win.scale_factor().map_err(err)?;
    let p = win.cursor_position().map_err(err)?.to_logical::<f64>(scale);
    Ok(Point { x: p.x, y: p.y })
}
#[derive(Serialize)]
struct Pointer {
    #[serde(flatten)]
    point: Point,
    buttons: u32,
}
#[tauri::command]
fn pointer(window: WebviewWindow) -> Result<Pointer> {
    require_pet(&window)?;
    let p = cursor(&window)?;
    let origin = position(&window)?;
    #[cfg(feature = "native-check")]
    if let Some(path) = native_check::pointer_path() {
        return Ok(Pointer {
            point: path,
            buttons: 0,
        });
    }
    Ok(Pointer {
        point: Point {
            x: p.x - origin.x,
            y: p.y - origin.y,
        },
        buttons: mouse::buttons(),
    })
}
pub(crate) fn require_pet(window: &WebviewWindow) -> Result<()> {
    if window.label() != "pet" {
        return Err("Pet only".into());
    }
    Ok(())
}
#[tauri::command]
fn hit_test(window: WebviewWindow, ignore: bool) -> Result<()> {
    require_pet(&window)?;
    window.set_ignore_cursor_events(ignore).map_err(err)
}
#[tauri::command]
fn drag_pet(window: WebviewWindow, grab: Point, finish: bool) -> Result<()> {
    require_pet(&window)?;
    let (w, h) = size(&window)?;
    let offset = |p: Point| Point {
        x: p.x - grab.x.clamp(0., w),
        y: p.y - grab.y.clamp(0., h),
    };
    if !finish {
        // Use the current window's scale for the drag offset. The pointer
        // itself is always mapped back to its physical desktop position.
        #[cfg(windows)]
        let (p, scale) = {
            let scale = window.scale_factor().map_err(err)?;
            let p = window
                .cursor_position()
                .map_err(err)?
                .to_logical::<f64>(scale);
            (Point { x: p.x, y: p.y }, scale)
        };
        #[cfg(not(windows))]
        let (p, scale) = (cursor(&window)?, 1.);
        return display::place(&window, offset(p), scale);
    }
    let (point, screen) = locate(&window, None)?;
    let target = screen.work.fit(offset(point), w, h);
    screen.place(&window, target)?;
    remember_move(&window, target, w, screen, false)?;
    place_panel(window.app_handle())?;
    Ok(())
}
// Keep the destination fixed in Cargo.toml. The webview cannot supply a URL or command.
#[tauri::command]
async fn open_repository(window: WebviewWindow) -> Result<()> {
    if window.label() != "panel" {
        return Err("Only the settings panel can open the repository".into());
    }
    open::that(env!("CARGO_PKG_REPOSITORY")).map_err(|e| e.to_string())
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

fn tray_action(app: &AppHandle, id: &str) -> Result<()> {
    match id {
        "pocket" => pocket(app.clone(), true),
        "cancel_timer" => app
            .emit_to(
                "pet",
                "pet-command",
                serde_json::json!({"type":"timer","value":{"op":"cancel"}}),
            )
            .map_err(err),
        "mouse" => mouse::toggle_hand(app.clone()),
        "follow" => app
            .emit_to("pet", "pet-command", serde_json::json!({"type":"mouse"}))
            .map_err(err),
        "home" => home(app.clone()),
        "toggle" => visibility::request(app, None),
        "random" | "sleep" => {
            show_pet(app)?;
            app.emit_to("pet", "pet-command", serde_json::json!({"type":id}))
                .map_err(err)
        }
        "quit" => {
            app.exit(0);
            Ok(())
        }
        _ => Ok(()),
    }
}

struct TrayItems([MenuItem<tauri::Wry>; 9]);

#[tauri::command]
fn localize_menu(
    app: AppHandle,
    items: tauri::State<'_, TrayItems>,
    labels: [String; 9],
    title: String,
) -> Result<()> {
    for (item, label) in items.0.iter().zip(labels) {
        item.set_text(label).map_err(err)?;
    }
    if let Some(tray) = app.tray_by_id("pet") {
        tray.set_tooltip(Some(&title)).map_err(err)?;
    }
    for window in app.webview_windows().values() {
        window.set_title(&title).map_err(err)?;
    }
    Ok(())
}

fn main() {
    #[cfg(target_os = "windows")]
    if mouse::windows_hand::guard_mode() {
        return;
    }
    if activity::hook_mode() {
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(mouse::Follow::default())
        .manage(AlarmAnchor::default())
        .manage(updates::Pending::default())
        .manage(activity::Activity::default())
        .manage(computer::Sampler::default())
        .invoke_handler(tauri::generate_handler![
            activity::read_activity,
            music::music_levels,
            activity::activity_access,
            activity::open_activity,
            activity::hooks::activity_hooks,
            alarm::set_alarm,
            alarm::play_sound,
            alarm::stop_sound,
            computer::computer_state,
            computer::login_item,
            localize_menu,
            open_repository,
            updates::set_auto_update,
            updates::ready_update,
            updates::check_update,
            updates::download_update,
            updates::install_update,
            updates::open_releases,
            pointer,
            hit_test,
            mouse::toggle_hand,
            mouse::hand_status,
            mouse::hand_cue,
            mouse::mouse_mode,
            mouse::mouse_step,
            drag_pet,
            pocket,
            resize_pet,
            launch_size,
            home,
            visibility::ready,
            visibility::visibility_frame,
            quit
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                mouse::install_hand(app.handle());
            }
            visibility::install(app.handle().clone());
            #[cfg(feature = "native-check")]
            native_check::install(app);
            #[cfg(feature = "activity-check")]
            activity_check::install(app);
            let item =
                |id: &str, title: &str| MenuItem::with_id(app, id, title, true, None::<&str>);
            let items = [
                item("pocket", "打开动作面板")?,
                item("random", "随机做个动作")?,
                item("sleep", "睡觉 / 叫醒")?,
                item("toggle", "隐藏 / 显示桌宠")?,
                item("home", "回到右下角")?,
                item("quit", "退出哆啦 A 梦")?,
                MenuItem::with_id(app, "cancel_timer", "结束计时", false, None::<&str>)?,
                item("mouse", "圆手指针 · 开启 / 退出")?,
                item("follow", "跟随伙伴 · 开启 / 退出")?,
            ];
            let menu = Menu::with_items(
                app,
                &[
                    &items[0],
                    &items[7],
                    &items[8],
                    &items[6],
                    &items[1],
                    &items[2],
                    &PredefinedMenuItem::separator(app)?,
                    &items[3],
                    &items[4],
                    &PredefinedMenuItem::separator(app)?,
                    &items[5],
                ],
            )?;
            app.manage(TrayItems(items));
            #[cfg(target_os = "macos")]
            let icon = include_bytes!("../icons/tray.png").as_slice();
            #[cfg(not(target_os = "macos"))]
            let icon = include_bytes!("../icons/icon.png").as_slice();
            TrayIconBuilder::with_id("pet")
                .icon_templated(Image::from_bytes(icon)?)
                .tooltip("哆啦 A 梦")
                .menu(&menu)
                .on_menu_event(|app, event| {
                    if let Err(e) = tray_action(app, event.id.as_ref()) {
                        eprintln!("Tray: {e}");
                    }
                })
                .build(app)?;
            alarm::install(app.handle().clone());
            Ok(())
        })
        .on_window_event(|win, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if win.label() == "panel" {
                    let _ = pocket(win.app_handle().clone(), false);
                } else {
                    win.app_handle().exit(0);
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("无法启动哆啦 A 梦")
        .run(|_app, _event| {
            #[cfg(target_os = "windows")]
            if matches!(_event, tauri::RunEvent::Exit) {
                mouse::windows_hand::stop();
            }
            #[cfg(target_os = "macos")]
            if matches!(_event, tauri::RunEvent::Exit) {
                mouse::stop_hand();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_presets_allow_temporary_reminder_enlargement() {
        for base in [192, 256, 320] {
            let maximum = base * 3 / 2;
            for display in (base..=maximum).step_by(8) {
                assert!(validate_pet_size(base, display).is_ok());
            }
            for display in [base - 8, base + 1, maximum + 8, u32::MAX] {
                assert!(validate_pet_size(base, display).is_err());
            }
        }
        for xl in (480..=960).step_by(16) {
            assert!(validate_pet_size(xl, xl).is_ok());
            assert!(validate_pet_size(xl, xl + 8).is_err());
        }
        for invalid in [0, 191, 224, 384, 464, 488, 961, u32::MAX] {
            assert!(validate_pet_size(invalid, invalid).is_err());
        }
    }

    #[test]
    fn upgrade_a_saved_large_window_to_extra_large() {
        let a = Area {
            left: 0.,
            top: 30.,
            right: 1920.,
            bottom: 1014.,
        };
        let old = Point { x: 1517., y: 627. };
        let new = a.launch_position(Some(old), 640., 720.);
        assert_eq!((new.x, new.y), (1280., 294.));
    }
    #[test]
    fn reminder_keeps_feet_in_place_and_fits_the_work_area() {
        let a = Area {
            left: -1440.,
            top: 30.,
            right: 0.,
            bottom: 820.,
        };
        for base in [192., 256., 320.] {
            let full = base * 1.5;
            let p = Point { x: -900., y: 310. };
            let zoom = a.anchored(p, base, full);
            assert_eq!(zoom.x + full / 2., p.x + base / 2.);
            assert!((zoom.y - p.y + (full - base) * 1.125 * 0.95).abs() <= 0.5);
            for edge in [
                Point {
                    x: a.left,
                    y: a.top,
                },
                a.launch_position(None, base, base * 1.125),
            ] {
                let z = a.anchored(edge, base, full);
                assert!(z.x >= a.left && z.y >= a.top);
                assert!(z.x + full <= a.right && z.y + full * 1.125 <= a.bottom);
            }
        }
    }
    #[test]
    fn extra_large_fits_with_dock_and_menubar() {
        for (w, h, cap) in [
            (1920., 988., 864),
            (1440., 800., 704),
            (2560., 1400., 960),
            (1280., 648., 576),
        ] {
            let a = Area {
                left: 0.,
                top: 30.,
                right: w,
                bottom: h + 30.,
            };
            assert_eq!(a.width_limit(), cap);
            assert!(cap as f64 * 1.125 <= h);
        }
    }
    #[test]
    fn clamp_to_work_area_and_flip_panel() {
        let screen = Area {
            left: -1440.,
            top: 26.,
            right: 0.,
            bottom: 870.,
        };
        let p = screen.fit(Point { x: 0., y: 920. }, 256., 288.);
        assert_eq!((p.x, p.y), (-256., 582.));
        let menu = screen.panel(p, 256., 288., 412., 492.);
        assert!(menu.x + 412. <= p.x + 37. && menu.y + 492. <= screen.bottom);
        let menu = screen.panel(Point { x: -1440., y: 10. }, 256., 288., 412., 492.);
        assert!(menu.x > -1440. + 200. && menu.y == 26.);
    }
}
