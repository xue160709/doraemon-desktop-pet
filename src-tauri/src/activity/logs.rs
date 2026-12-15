// OS change notifications avoid walking thousands of dormant conversations.
// Only a changed, recognized file is opened. Cursors retain offsets, not text.
use super::{events, Signal, Source, Source::*};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use std::{
    collections::{HashMap, HashSet},
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
const MAX_READ: u64 = 2 * 1024 * 1024;
const MAX_FRAME: usize = 8 * 1024 * 1024;

pub(super) fn roots(home: &Path, source: Source) -> Vec<PathBuf> {
    let under = |key: &str, default: &str| {
        std::env::var_os(key)
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .unwrap_or_else(|| home.join(default))
    };
    match source {
        Codex => vec![under("CODEX_HOME", ".codex").join("sessions")],
        Claude => vec![under("CLAUDE_CONFIG_DIR", ".claude").join("projects")],
        Antigravity => ["antigravity", "antigravity-cli", "antigravity-ide"]
            .map(|d| home.join(".gemini").join(d).join("brain"))
            .into(),
        Deepseek => vec![under("DSH_HOME", ".dsh").join("sessions")],
        _ => vec![],
    }
}

fn session<'a>(src: Source, path: &'a Path) -> Option<&'a str> {
    let parts: Vec<_> = path.iter().map(|s| s.to_str()).collect::<Option<_>>()?;
    let id = match (src, parts.as_slice()) {
        (Codex, [_, _, _, name]) if name.starts_with("rollout-") => {
            let stem = name.strip_suffix(".jsonl")?;
            stem.get(stem.len().checked_sub(36)?..)?
        }
        (Claude, [_, name]) => name.strip_suffix(".jsonl")?,
        (Antigravity, [id, ".system_generated", "logs", "transcript.jsonl"]) => id,
        (Deepseek, [_, id, name])
            if name.starts_with("session.")
                && (name.ends_with(".jsonl") || name.ends_with(".jsonl.zstd")) =>
        {
            id
        }
        (Deepseek, [_, name]) => name.trim_end_matches(".zstd").strip_suffix(".jsonl")?,
        _ => return None,
    };
    (!id.is_empty()
        && id.len() <= 128
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b)))
    .then_some(id)
}

// The first record can be far outside the incremental tail of a resumed
// session. Parse only its bounded metadata line, once per tracked file.
fn codex_child(path: &Path) -> bool {
    use std::io::{BufRead, BufReader};
    let Ok(file) = File::open(path) else {
        return false;
    };
    let mut head = Vec::new();
    if BufReader::new(file.take(256 * 1024))
        .read_until(b'\n', &mut head)
        .is_err()
    {
        return false;
    }
    serde_json::from_slice::<serde_json::Value>(&head).is_ok_and(|v| {
        v["type"] == "session_meta"
            && v["payload"]["source"]
                .get("subagent")
                .is_some_and(|s| !s.is_null())
    })
}

pub(super) struct Follow {
    _watcher: RecommendedWatcher,
    root: PathBuf,
    changed: Arc<Mutex<HashSet<PathBuf>>>,
    cursors: HashMap<PathBuf, (u64, u64)>,
    pub(super) children: HashSet<String>,
    sizes: HashMap<PathBuf, u64>,
    since: u64,
}

impl Follow {
    pub(super) fn start(root: &Path, source: Source, since: u64) -> notify::Result<Self> {
        let root = root.canonicalize()?;
        let dir = root.clone();
        let changed = Arc::new(Mutex::new(HashSet::new()));
        let queue = changed.clone();
        let mut watcher =
            notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
                let Ok(event) = res else { return };
                if event.kind.is_access() {
                    return;
                }
                if let Ok(mut set) = queue.lock() {
                    for path in event.paths {
                        if set.len() < 256
                            && path
                                .strip_prefix(&dir)
                                .ok()
                                .and_then(|p| session(source, p))
                                .is_some()
                        {
                            set.insert(path);
                        }
                    }
                }
            })?;
        watcher.watch(&root, RecursiveMode::Recursive)?;
        Ok(Self {
            _watcher: watcher,
            root,
            changed,
            cursors: HashMap::new(),
            children: HashSet::new(),
            sizes: HashMap::new(),
            since,
        })
    }
    pub(super) fn drain(
        &mut self,
        source: Source,
        now: u64,
        previews: bool,
        out: &mut Vec<Signal>,
    ) -> bool {
        let mut paths =
            std::mem::take(&mut *self.changed.lock().unwrap_or_else(|e| e.into_inner()));
        // Codex Desktop keeps its rollout open while waiting for a reply.
        // A filesystem notification can arrive only after the reply. Check
        // lengths too, without reading unchanged or pre-subscription logs.
        if source == Codex {
            codex_changes(&self.root, self.since, now, &mut self.sizes, &mut paths);
        }
        let mut ok = true;
        for path in paths {
            let Some(id) = path
                .strip_prefix(&self.root)
                .ok()
                .and_then(|p| session(source, p))
            else {
                continue;
            };
            // Never follow a relocated file, symlink, device, or named pipe.
            if path.canonicalize().as_deref().ok() != Some(&path) || !path.is_file() {
                self.cursors.remove(&path);
                self.children.remove(&super::hash(id));
                continue;
            }
            let offset = self.cursors.get(&path).map(|p| p.0).unwrap_or(0);
            if source == Codex && offset == 0 && codex_child(&path) {
                self.children.insert(super::hash(id));
            }
            let read = tail(&path, offset, |line| {
                let Ok(v) = serde_json::from_slice::<serde_json::Value>(line) else {
                    return;
                };
                let Some(at) = events::timestamp(&v) else {
                    return;
                };
                // Antigravity records time only to the second.
                if at.saturating_add(u64::from(source == Antigravity) * 999) >= self.since
                    && at <= now + 5000
                {
                    events::record(source, id, &v, at, previews, out)
                }
            });
            match read {
                Ok(pos) => {
                    self.cursors.insert(path, (pos, now));
                }
                Err(_) => ok = false,
            }
        }
        while self.cursors.len() > 256 {
            if let Some((key, _)) = self.cursors.iter().min_by_key(|(_, v)| v.1) {
                if source == Codex {
                    if let Some(id) = key
                        .strip_prefix(&self.root)
                        .ok()
                        .and_then(|p| session(Codex, p))
                    {
                        self.children.remove(&super::hash(id));
                    }
                }
                self.cursors.remove(&key.clone());
            }
        }
        ok
    }
}

fn codex_changes(
    root: &Path,
    since: u64,
    now: u64,
    sizes: &mut HashMap<PathBuf, u64>,
    paths: &mut HashSet<PathBuf>,
) {
    use time::{Duration, OffsetDateTime};
    let Ok(today) = OffsetDateTime::from_unix_timestamp((now / 1000) as i64) else {
        return;
    };
    let mut candidates = HashSet::new();
    // Rollout directory names use local time. Include adjacent UTC dates.
    for day in [today - Duration::DAY, today, today + Duration::DAY] {
        let dir = root.join(format!(
            "{:04}/{:02}/{:02}",
            day.year(),
            day.month() as u8,
            day.day()
        ));
        let Ok(entries) = dir.read_dir() else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path
                .strip_prefix(root)
                .ok()
                .and_then(|p| session(Codex, p))
                .is_some()
            {
                candidates.insert(path);
            }
        }
    }
    candidates.extend(paths.iter().cloned());
    sizes.retain(|p, _| candidates.contains(p));
    for path in candidates {
        let Ok(meta) = path.symlink_metadata() else {
            sizes.remove(&path);
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        if !sizes.contains_key(&path)
            && meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .is_some_and(|d| d.as_millis() + 1000 < since as u128)
        {
            continue;
        }
        if sizes.get(&path) != Some(&meta.len()) && paths.len() < 256 {
            sizes.insert(path.clone(), meta.len());
            paths.insert(path);
        }
    }
}

fn tail(path: &Path, offset: u64, mut on_line: impl FnMut(&[u8])) -> io::Result<u64> {
    let mut file = File::open(path)?;
    let size = file.metadata()?.len();
    let offset = if size < offset { 0 } else { offset }.max(size.saturating_sub(MAX_READ));
    file.seek(SeekFrom::Start(offset))?;
    let mut bytes = Vec::new();
    file.take(size - offset).read_to_end(&mut bytes)?;
    if path.extension().is_some_and(|s| s == "zstd") {
        // DSH writes independent frames. Skip a partial head, keep an
        // incomplete final frame for the next write, cap decompressed data.
        let mut used = 0;
        let mut budget = MAX_FRAME * 2;
        while let Some(start) = bytes[used..]
            .windows(4)
            .position(|s| s == [0x28, 0xb5, 0x2f, 0xfd])
        {
            used += start;
            let Ok(n) = zstd::zstd_safe::find_frame_compressed_size(&bytes[used..]) else {
                break;
            };
            let frame = &bytes[used..used + n];
            used += n;
            if let Ok(raw) = zstd::bulk::decompress(frame, MAX_FRAME.min(budget)) {
                budget -= raw.len();
                raw.split(|&b| b == b'\n')
                    .filter(|line| !line.is_empty())
                    .for_each(&mut on_line);
                if budget == 0 {
                    break;
                }
            }
        }
        return Ok(offset + used as u64);
    }
    let complete = bytes.iter().rposition(|&b| b == b'\n').map_or(0, |i| i + 1);
    bytes[..complete]
        .split(|&b| b == b'\n')
        .filter(|l| !l.is_empty())
        .for_each(&mut on_line);
    Ok(offset + complete as u64)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn codex_child_only_from_header() {
        let f = tempfile::NamedTempFile::new().unwrap();
        std::fs::write(
            f.path(),
            br#"{"type":"session_meta","payload":{"source":{"subagent":{"thread_spawn":{}}}}}"#,
        )
        .unwrap();
        assert!(codex_child(f.path()));
        std::fs::write(
            f.path(),
            br#"{"type":"session_meta","payload":{"source":"vscode"}}
{"type":"response_item","payload":{"source":{"subagent":{}}}}"#,
        )
        .unwrap();
        assert!(!codex_child(f.path()));
    }
    #[test]
    fn codex_open_rollout_without_watch_event() {
        use std::io::Write;
        let root = tempfile::tempdir().unwrap();
        let p = root.path().join(
            "2026/12/15/rollout-2026-12-15T16-14-05-01234567-89ab-7cde-8123-456789abcdef.jsonl",
        );
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        let mut f = File::create(&p).unwrap();
        let now = 1_797_336_000_000;
        let mut sizes = HashMap::new();
        let mut paths = HashSet::new();
        codex_changes(root.path(), 0, now, &mut sizes, &mut paths);
        assert!(paths.remove(&p));
        writeln!(f, "question").unwrap();
        codex_changes(root.path(), 0, now, &mut sizes, &mut paths);
        assert!(paths.remove(&p));
        codex_changes(root.path(), 0, now, &mut sizes, &mut paths);
        assert!(paths.is_empty());
    }
    // Explicit paths only, no session discovery. This prints event counts,
    // not paths, bodies, project names or conversation identifiers.
    #[test]
    #[ignore = "requires explicit local sample paths"]
    fn replay_formats() {
        let mut checked = 0;
        // Only set by the loopback client harness for its synthetic question.
        let demo = std::env::var_os("DORA_EXPECT_DEMO_QUESTION").is_some();
        for (key, source) in [
            ("CODEX", Codex),
            ("CLAUDE", Claude),
            ("AGY", Antigravity),
            ("AGY_CLI", Antigravity),
            ("DSH", Deepseek),
        ] {
            let Some(path) = std::env::var_os(format!("DORA_REPLAY_{key}")) else {
                continue;
            };
            let mut output = vec![];
            tail(Path::new(&path), 0, |line| {
                if let Ok(v) = serde_json::from_slice::<serde_json::Value>(line) {
                    if let Some(at) = events::timestamp(&v) {
                        events::record(source, "test", &v, at, demo, &mut output);
                    }
                }
            })
            .unwrap();
            let mut counts = std::collections::BTreeMap::new();
            for event in output {
                if demo && event.kind == crate::activity::Kind::Question {
                    assert!(
                        event.excerpt.as_deref() == Some("Choose a color"),
                        "missing fixture question excerpt"
                    );
                }
                *counts.entry(format!("{:?}", event.kind)).or_insert(0) += 1;
            }
            eprintln!("{key}: {counts:?}");
            assert!(!counts.is_empty(), "{key}");
            checked += 1;
        }
        if checked == 0 {
            eprintln!("No explicit DORA_REPLAY_* paths, skipping local replay.");
        }
    }
}
