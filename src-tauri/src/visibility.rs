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

    fn pending_change(&self, generation: u32, immediate: bool) -> Option<Change> {
        if !self.pending || self.generation != generation {
            return None;
        }
        Some(self.change(immediate))
    }

    fn complete(&mut self, generation: u32) {
        if self.generation == generation {
            self.pending = false;
        }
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
    let Some(change) = state
        .gate
        .lock()
        .unwrap()
        .pending_change(generation, immediate)
    else {
        return Ok(());
    };
    let pet = window(app, "pet")?;
    // A stalled renderer may not have received the hide request at all.
    // Always hide, even if recovering a temporary follow rectangle fails.
    let restored = if change.visible {
        Ok(())
    } else {
        super::mouse::restore(&pet)
    };
    if change.visible != pet.is_visible().map_err(err)? {
        if change.visible {
            pet.show().map_err(err)?;
        } else {
            pet.hide().map_err(err)?;
        }
    }
    app.emit_to("pet", "pet-visible", change).map_err(err)?;
    restored?;
    // Leave failed attempts pending for the watchdog. Never hold the gate
    // across a window operation, or clear a newer request on its behalf.
    state.gate.lock().unwrap().complete(generation);
    Ok(())
}

fn commit_now(app: &AppHandle, generation: u32) -> Result<()> {
    commit(app, generation, true).inspect_err(|_| {
        let _ = app.state::<Visibility>().deadlines.send(generation);
    })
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
        if let Err(error) = pocket(app.clone(), false) {
            eprintln!("Closing pocket: {error}");
        }
    }
    if !ready {
        return Ok(());
    }
    if change.immediate || app.emit_to("pet", "pet-visibility", change).is_err() {
        return commit_now(app, change.generation);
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
    commit_now(&app, generation)?;
    // A context recovery reloads the pet without recreating the panel.
    // Restore the open panel's subscriptions after the pet starts listening.
    if animated == Some(true)
        && window(&app, "panel").is_ok_and(|panel| panel.is_visible().unwrap_or(false))
    {
        let _ = app.emit("pocket-visible", true);
    }
    Ok(())
}

#[tauri::command]
pub fn visibility_frame(window: WebviewWindow, generation: u32, immediate: bool) -> Result<()> {
    super::require_pet(&window)?;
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
        assert_eq!(gate.pending_change(leave.generation, false), None);
        assert_eq!(gate.request(Some(true)), None);
        let out_again = gate.request(None).unwrap();
        assert_eq!(gate.pending_change(return_early.generation, true), None);
        assert!(
            !gate
                .pending_change(out_again.generation, false)
                .unwrap()
                .visible
        );
        gate.complete(out_again.generation);
        assert_eq!(gate.pending_change(out_again.generation, true), None);
        let show = gate.request(Some(true)).unwrap();
        assert!(gate.pending_change(show.generation, false).unwrap().visible);
    }
    #[test]
    fn failed_window_change_can_be_retried_and_stale_completion_is_harmless() {
        let mut gate = Gate::default();
        let hide = gate.request(Some(false)).unwrap();
        // First attempt failed between reading the ticket and notifying JS.
        assert!(gate.pending_change(hide.generation, false).is_some());
        assert_eq!(gate.pending_change(hide.generation, true), Some(hide));
        let show = gate.request(Some(true)).unwrap();
        gate.complete(hide.generation);
        assert_eq!(gate.pending_change(show.generation, true), Some(show));
        gate.complete(show.generation);
        assert_eq!(gate.pending_change(show.generation, true), None);
    }
}
