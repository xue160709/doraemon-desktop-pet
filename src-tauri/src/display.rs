// Windows uses physical pixels for its virtual desktop. Cocoa already gives
// us global points. Keep the desktop space unambiguous, converting to logical
// units only after selecting the destination display.
use super::{err, Area, Monitor, Point, Result, WebviewWindow};
use serde::{Deserialize, Serialize};
use std::{fs, io::Write, path::Path};
use tauri::Manager;

impl Point {
    pub(super) fn scaled(self, factor: f64) -> Self {
        Self {
            x: self.x * factor,
            y: self.y * factor,
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub(super) struct Display {
    pub work: Area,
    pub scale: f64,
    // Unlike work, bounds includes task bars and the menu bar. Hovering over
    // those must not require enumerating every monitor on each mouse sample.
    bounds: Area,
}

impl Display {
    fn new(work: Area, bounds: Area, scale: f64) -> Self {
        Self {
            work,
            bounds,
            scale,
        }
    }
    fn from_monitor(m: &Monitor) -> Self {
        let scale = if cfg!(windows) { m.scale_factor() } else { 1. };
        let factor = scale / m.scale_factor();
        let x = m.position().x as f64 * factor;
        let y = m.position().y as f64 * factor;
        Self::new(
            Area::from_monitor(m),
            Area {
                left: x,
                top: y,
                right: x + m.size().width as f64 * factor,
                bottom: y + m.size().height as f64 * factor,
            },
            scale,
        )
    }
    pub fn logical(self, p: Point) -> Point {
        p.scaled(1. / self.scale)
    }
    fn distance(self, p: Point) -> f64 {
        let a = self.bounds;
        (p.x - p.x.clamp(a.left, a.right)).hypot(p.y - p.y.clamp(a.top, a.bottom))
    }
    pub fn place(self, win: &WebviewWindow, p: Point) -> Result<()> {
        place(win, p, self.scale)
    }
    pub fn restore(self, win: &WebviewWindow, point: Point, w: f64, h: f64) -> Result<()> {
        // A temporary follow may last through a DPI change or unplug.
        // Resolve the original desktop point against the current work areas.
        let saved = Saved {
            point,
            scale: Some(self.scale),
        };
        let monitors = win.available_monitors().map_err(err)?;
        let (screen, p) = match saved.resolve(monitors.iter().map(Display::from_monitor)) {
            Some((d, p)) => (d, d.work.fit(p, w, h)),
            None => {
                let d = screen_for(win, true)?;
                (d, d.work.launch_position(None, w, h))
            }
        };
        screen.set_frame(win, p, w, h)
    }
    pub fn set_frame(self, win: &WebviewWindow, p: Point, w: f64, h: f64) -> Result<()> {
        #[cfg(windows)]
        {
            self.place(win, p)?;
            win.set_size(tauri::PhysicalSize::new(
                (w * self.scale).round() as u32,
                (h * self.scale).round() as u32,
            ))
            .map_err(err)
        }
        #[cfg(not(windows))]
        {
            win.set_size(tauri::LogicalSize::new(w, h)).map_err(err)?;
            self.place(win, p)
        }
    }
}

fn nearest(displays: impl IntoIterator<Item = Display>, p: Point) -> Option<Display> {
    // At a shared edge both distances are zero. Only one half-open rectangle
    // contains the point, and it owns the scale for the target window.
    let mut best = None;
    let mut gap = f64::INFINITY;
    for d in displays {
        if d.bounds.contains(p) {
            return Some(d);
        }
        let next = d.distance(p);
        if next < gap {
            gap = next;
            best = Some(d)
        }
    }
    best
}

pub(super) fn screen_for(win: &WebviewWindow, primary: bool) -> Result<Display> {
    if !primary {
        if let Some(m) = win.current_monitor().map_err(err)? {
            return Ok(Display::from_monitor(&m));
        }
    }
    win.primary_monitor()
        .map_err(err)?
        .as_ref()
        .map(Display::from_monitor)
        .ok_or_else(|| "No display available".into())
}

pub(super) fn place(win: &WebviewWindow, p: Point, scale: f64) -> Result<()> {
    let point = p.scaled(scale);
    #[cfg(windows)]
    let target = tauri::PhysicalPosition::new(point.x.round() as i32, point.y.round() as i32);
    #[cfg(not(windows))]
    let target = tauri::LogicalPosition::new(point.x.round(), point.y.round());
    win.set_position(target).map_err(err)
}

pub(super) fn locate(win: &WebviewWindow, cached: Option<Display>) -> Result<(Point, Display)> {
    #[cfg(windows)]
    let p = {
        let p = win.cursor_position().map_err(err)?;
        Point { x: p.x, y: p.y }
    };
    #[cfg(not(windows))]
    let p = super::cursor(win)?;
    if let Some(screen) = cached.filter(|d| d.bounds.contains(p)) {
        return Ok((screen.logical(p), screen));
    }
    let monitors = win.available_monitors().map_err(err)?;
    let screen =
        nearest(monitors.iter().map(Display::from_monitor), p).ok_or("No display available")?;
    Ok((screen.logical(p), screen))
}

// Keep the old x/y format readable. A new scale disambiguates displays
// whose logical rectangles overlap, even when the DPI changed on restart.
#[derive(Serialize, Deserialize)]
struct Saved {
    #[serde(flatten)]
    point: Point,
    #[serde(default)]
    scale: Option<f64>,
}

impl Saved {
    fn resolve(&self, displays: impl IntoIterator<Item = Display>) -> Option<(Display, Point)> {
        displays.into_iter().find_map(|d| {
            let p = match self.scale {
                Some(scale) if scale.is_finite() && scale > 0. => {
                    self.point.scaled(scale / d.scale)
                }
                None => self.point,
                _ => return None,
            };
            d.bounds.contains(p.scaled(d.scale)).then_some((d, p))
        })
    }
}

fn persist(path: &Path, saved: &Saved) -> std::io::Result<()> {
    let dir = path.parent().ok_or(std::io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(dir)?;
    let mut file = tempfile::NamedTempFile::new_in(dir)?;
    file.write_all(&serde_json::to_vec(saved)?)?;
    file.persist(path)?;
    Ok(())
}
pub(super) fn remember(win: &WebviewWindow, p: Point, screen: Display) -> Result<()> {
    let dir = win.app_handle().path().app_config_dir().map_err(err)?;
    persist(
        &dir.join("position.json"),
        &Saved {
            point: p,
            scale: Some(screen.scale),
        },
    )
    .map_err(|e| e.to_string())
}
pub(super) fn saved_screen(win: &WebviewWindow) -> Result<(Display, Option<Point>)> {
    let dir = win.app_handle().path().app_config_dir().map_err(err)?;
    let saved = fs::read(dir.join("position.json"))
        .ok()
        .and_then(|s| serde_json::from_slice::<Saved>(&s).ok());
    if let Some(saved) = saved {
        let monitors = win.available_monitors().map_err(err)?;
        if let Some((screen, p)) = saved.resolve(monitors.iter().map(Display::from_monitor)) {
            return Ok((screen, Some(p)));
        }
    }
    Ok((screen_for(win, true)?, None))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn screens() -> [Display; 3] {
        let one = Area {
            left: 0.,
            top: 0.,
            right: 1920.,
            bottom: 1080.,
        };
        [
            Display::new(one, one, 1.),
            Display::new(
                Area {
                    left: 960.,
                    top: -270.,
                    right: 2880.,
                    bottom: 790.,
                },
                Area {
                    left: 1920.,
                    top: -540.,
                    right: 5760.,
                    bottom: 1620.,
                },
                2.,
            ),
            Display::new(
                Area {
                    left: -1536.,
                    top: 0.,
                    right: 0.,
                    bottom: 840.,
                },
                Area {
                    left: -1920.,
                    top: 0.,
                    right: 0.,
                    bottom: 1080.,
                },
                1.25,
            ),
        ]
    }
    #[test]
    fn mixed_dpi_edges_drag_and_home_use_desktop_coordinates() {
        for (x, scale) in [
            (-100., 1.25),
            (0., 1.),
            (1400., 1.),
            (1919., 1.),
            (1920., 2.),
            (2800., 2.),
            (6000., 2.),
        ] {
            let p = Point { x, y: 400. };
            let d = nearest(screens(), p).unwrap();
            assert_eq!(d.scale, scale);
            let logical = d.logical(p);
            assert_eq!(logical.scaled(scale).x, x);
            let drop = d.work.fit(logical, 256., 288.);
            assert!(d.bounds.contains(drop.scaled(scale)));
        }
        let home = Point { x: 1400., y: 350. };
        let [primary, right, _] = screens();
        assert!(!primary
            .work
            .contains(home.scaled(right.scale / primary.scale)));
        assert!(!right
            .work
            .contains(home.scaled(primary.scale / right.scale)));
    }
    #[test]
    fn stored_positions_round_trip_and_legacy_files_still_load() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("position.json");
        for scale in [1., 2.] {
            let point = Point { x: 1400., y: 350. };
            persist(
                &path,
                &Saved {
                    point,
                    scale: Some(scale),
                },
            )
            .unwrap();
            let saved: Saved = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
            let (screen, p) = saved.resolve(screens()).unwrap();
            assert_eq!(screen.scale, scale);
            assert_eq!(p.x, point.x);
            assert_eq!(p.y, point.y);
        }
        assert_eq!(dir.path().read_dir().unwrap().count(), 1);
        let legacy: Saved = serde_json::from_str(r#"{"x":200.0,"y":120.0}"#).unwrap();
        assert_eq!(legacy.resolve(screens()).unwrap().0.scale, 1.);
        let invalid: Saved = serde_json::from_str(r#"{"x":20,"y":10,"scale":0}"#).unwrap();
        assert!(invalid.resolve(screens()).is_none());
    }
}
