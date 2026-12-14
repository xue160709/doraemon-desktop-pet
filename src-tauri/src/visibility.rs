// The tray owns the requested visibility. The WebView owns the flight pose.
// Commit the physical window only for the ticket that is still current.
use super::{err, pocket, window, Result};
use serde::Serialize;
use std::{
    sync::{
        mpsc::{self, RecvTimeoutError, Sender},
        Mutex,
    },
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
struct Change {
    generation: u32,
    visible: bool,
    immediate: bool,
}

#[derive(Default)]
struct Gate {
    generation: u32,
    hidden: bool,
    ready: bool,
    animated: bool,
    pending: bool,
}
impl Gate {
    fn change(&self, immediate: bool) -> Change {
        Change {
            generation: self.generation,
            visible: !self.hidden,
            immediate,
        }
    }

    fn request(&mut self, target: Option<bool>) -> Option<Change> {
        let hidden = target.map_or(!self.hidden, |visible| !visible);
        if hidden == self.hidden {
            return None;
        }
        self.hidden = hidden;
        self.generation = self.generation.wrapping_add(1);
        self.pending = true;
        Some(self.change(!self.animated))
    }

    fn accept(&mut self, generation: u32, immediate: bool) -> Option<Change> {
        if !self.pending || self.generation != generation {
            return None;
        }
        self.pending = false;
        Some(self.change(immediate))
    }
}

struct Visibility {
    gate: Mutex<Gate>,
    deadlines: Sender<u32>,
}

pub fn install(app: AppHandle) {
    // A suspended or failed renderer must never leave the tray unusable.
    // One sleeping watcher replaces the previous deadline on rapid toggles.
    let (tx, rx) = mpsc::channel();
    app.manage(Visibility {
        gate: Mutex::default(),
        deadlines: tx,
    });
    std::thread::spawn(move || {
        while let Ok(mut generation) = rx.recv() {
            loop {
                match rx.recv_timeout(Duration::from_secs(5)) {
                    Ok(next) => generation = next,
                    Err(RecvTimeoutError::Disconnected) => return,
                    Err(RecvTimeoutError::Timeout) => {
                        let handle = app.clone();
                        let _ = app.run_on_main_thread(move || {
                            if let Err(e) = commit(&handle, generation, true) {
                                eprintln!("Visibility recovery: {e}");
                            }
                        });
                        break;
                    }
                }
            }
        }
    });
}

fn commit(app: &AppHandle, generation: u32, immediate: bool) -> Result<()> {
    let state = app.state::<Visibility>();
    let Some(change) = state.gate.lock().unwrap().accept(generation, immediate) else {
        return Ok(());
    };
    let pet = window(app, "pet")?;
    if change.visible != pet.is_visible().map_err(err)? {
        if change.visible {
            pet.show().map_err(err)?;
        } else {
            pet.hide().map_err(err)?;
        }
    }
    app.emit_to("pet", "pet-visible", change).map_err(err)
}

pub fn request(app: &AppHandle, target: Option<bool>) -> Result<()> {
    let state = app.state::<Visibility>();
    let (change, ready) = {
        let mut gate = state.gate.lock().unwrap();
        let Some(change) = gate.request(target) else {
            return Ok(());
        };
        (change, gate.ready)
    };
    if !change.visible {
        pocket(app.clone(), false)?;
    }
    if !ready {
        return Ok(());
    }
    if change.immediate || app.emit_to("pet", "pet-visibility", change).is_err() {
        return commit(app, change.generation, true);
    }
    state
        .deadlines
        .send(change.generation)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn ready(app: AppHandle, animated: Option<bool>) -> Result<()> {
    let generation = {
        let state = app.state::<Visibility>();
        let mut gate = state.gate.lock().unwrap();
        gate.ready = true;
        gate.animated = animated.unwrap_or(false);
        gate.pending = true;
        gate.generation
    };
    commit(&app, generation, true)
}

#[tauri::command]
pub fn visibility_frame(window: WebviewWindow, generation: u32, immediate: bool) -> Result<()> {
    if window.label() != "pet" {
        return Err("Pet only".into());
    }
    commit(window.app_handle(), generation, immediate)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn latest_request_owns_the_window_even_before_the_first_hide_finishes() {
        let mut gate = Gate::default();
        assert_eq!(gate.request(Some(true)), None);
        let leave = gate.request(None).unwrap();
        assert!(!leave.visible);
        let return_early = gate.request(None).unwrap();
        assert!(return_early.visible);
        assert_eq!(gate.accept(leave.generation, false), None);
        assert_eq!(gate.request(Some(true)), None);
        let out_again = gate.request(None).unwrap();
        assert_eq!(gate.accept(return_early.generation, true), None);
        assert!(!gate.accept(out_again.generation, false).unwrap().visible);
        assert_eq!(gate.accept(out_again.generation, true), None);
        let show = gate.request(Some(true)).unwrap();
        assert!(gate.accept(show.generation, false).unwrap().visible);
    }
}
