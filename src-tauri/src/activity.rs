// The pet owns the active subscriptions. Sources and short question excerpts
// are separate opt-ins. The panel never receives raw logs, commands or paths.
mod events;
pub mod hooks;
mod logs;
mod platform;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{Manager, WebviewWindow};

#[derive(Debug, Hash, PartialEq, Eq, Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Codex,
    Claude,
    Antigravity,
    Deepseek,
    Wechat,
    Feishu,
    Music,
}
use Source::*;
const AGENTS: [Source; 4] = [Codex, Claude, Antigravity, Deepseek];

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
enum Kind {
    Start,
    Work,
    Question,
    AsyncQuestion,
    Continued,
    Approval,
    Reply,
    Resolved,
    ResultReady,
    Finished,
    Failed,
    Cancelled,
}

#[derive(Debug, Serialize, Deserialize)]
struct Signal {
    source: Source,
    session: String,
    kind: Kind,
    request: String,
    at: u64,
    #[serde(skip_deserializing)]
    background: bool,
    // Optional excerpts come only from the live log parser. Files from
    // hooks cannot provide a preview, even if a file was edited by hand.
    #[serde(skip_deserializing, skip_serializing_if = "Option::is_none")]
    excerpt: Option<String>,
    #[serde(skip)]
    thread: Option<String>,
}
fn hash(id: &str) -> String {
    let digest = Sha256::digest(id.as_bytes());
    digest[..10].iter().map(|x| format!("{x:02x}")).collect()
}
fn thread_id(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(i, b)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
}
impl Signal {
    fn new(source: Source, id: &str, kind: Kind, request: &str, at: u64) -> Self {
        Self {
            source,
            session: hash(id),
            kind,
            request: hash(request),
            at,
            background: false,
            excerpt: None,
            thread: (source == Codex && thread_id(id)).then(|| id.to_owned()),
        }
    }
}
fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[derive(Default, Serialize)]
pub struct Snapshot {
    events: Vec<Signal>,
    status: HashMap<Source, &'static str>,
    badges: HashMap<Source, i32>,
    player: Option<&'static str>,
}

#[derive(Default)]
struct Monitor {
    logs: HashMap<PathBuf, (Source, logs::Follow)>,
    threads: HashMap<String, String>,
    enabled: HashSet<Source>,
    since: HashMap<Source, u64>,
    last_touch: u64,
}
#[derive(Default)]
pub struct Activity(Arc<Mutex<Monitor>>);

impl Monitor {
    fn sample(&mut self, home: &Path, enabled: HashSet<Source>, previews: bool) -> Snapshot {
        let mut sample = Snapshot::default();
        let now = now_ms();
        if !enabled.contains(&Codex) {
            self.threads.clear()
        }
        self.logs
            .retain(|path, (src, _)| enabled.contains(src) && path.is_dir());
        self.since.retain(|src, _| enabled.contains(src));
        let refresh = self.enabled != enabled || now.abs_diff(self.last_touch) > 12000;
        if refresh {
            self.last_touch = now
        }
        for &source in self.enabled.difference(&enabled) {
            hooks::stop(home, source)
        }
        self.enabled = enabled;
        for src in AGENTS.into_iter().filter(|s| self.enabled.contains(s)) {
            let since = *self.since.entry(src).or_insert(now);
            let mut status = "missing";
            for root in logs::roots(home, src) {
                if !root.is_dir() {
                    continue;
                }
                if !self.logs.contains_key(&root) {
                    match logs::Follow::start(&root, src, since) {
                        Ok(w) => {
                            self.logs.insert(root.clone(), (src, w));
                        }
                        Err(_) => {
                            status = "unavailable";
                            continue;
                        }
                    }
                }
                let (_, watch) = self.logs.get_mut(&root).unwrap();
                if !watch.drain(src, now, previews, &mut sample.events) {
                    status = "unavailable"
                } else if status != "unavailable" {
                    status = "ready"
                }
            }
            if src != Deepseek {
                hooks::collect(home, src, since, now, refresh, &mut sample.events);
            }
            sample.status.insert(src, status);
        }
        // Apply the same classification to hook and rollout copies.
        for (src, watch) in self.logs.values() {
            if *src == Codex {
                for event in &mut sample.events {
                    if event.source == Codex && watch.children.contains(&event.session) {
                        event.background = true;
                    }
                }
            }
        }
        sample.events.sort_by_key(|e| e.at);
        for event in &sample.events {
            if let Some(id) = &event.thread {
                if self.threads.len() >= 256 {
                    if let Some(k) = self.threads.keys().next().cloned() {
                        self.threads.remove(&k);
                    }
                }
                self.threads.insert(event.session.clone(), id.clone());
            }
        }
        platform::read(&self.enabled, &mut sample);
        sample
    }
}

fn home(window: &WebviewWindow) -> Result<PathBuf, ()> {
    #[cfg(feature = "activity-check")]
    if let Some(path) = std::env::var_os("DORA_ACTIVITY_FIXTURE") {
        return Ok(path.into());
    }
    window.app_handle().path().home_dir().map_err(|_| ())
}

#[tauri::command]
pub async fn read_activity(
    window: WebviewWindow,
    state: tauri::State<'_, Activity>,
    enabled: Vec<Source>,
    previews: Option<bool>,
) -> Result<Snapshot, ()> {
    super::require_pet(&window).map_err(|_| ())?;
    let root = home(&window)?;
    let monitor = state.0.clone();
    let active: HashSet<_> = enabled.into_iter().collect();
    #[cfg(windows)]
    platform::register(&window, &active)?;
    tauri::async_runtime::spawn_blocking(move || {
        monitor.lock().unwrap_or_else(|p| p.into_inner()).sample(
            &root,
            active,
            previews == Some(true),
        )
    })
    .await
    .map_err(|_| ())
}

#[tauri::command]
pub fn activity_access(window: WebviewWindow) -> Result<(), ()> {
    if window.label() != "panel" {
        return Err(());
    }
    platform::permission()
}

#[tauri::command]
pub async fn open_activity(
    window: WebviewWindow,
    state: tauri::State<'_, Activity>,
    source: Source,
    session: String,
) -> Result<(), ()> {
    if !matches!(window.label(), "panel" | "pet") {
        return Err(());
    }
    let monitor = state.0.clone();
    let thread = tauri::async_runtime::spawn_blocking(move || {
        let monitor = monitor.lock().map_err(|_| ())?;
        if !monitor.enabled.contains(&source) {
            return Err(());
        }
        Ok(if source == Codex {
            monitor.threads.get(&session).cloned()
        } else {
            None
        })
    })
    .await
    .map_err(|_| ())??;
    if let Some(id) = thread {
        return open::that(format!("codex://threads/{id}")).map_err(|_| ());
    }
    platform::activate(source)
}

pub fn hook_mode() -> bool {
    hooks::run()
}

#[cfg(test)]
mod tests;
