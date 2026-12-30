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
const MAX_TRACKED: usize = 256;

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
    watcher: RecommendedWatcher,
    root: PathBuf,
    changed: Arc<Mutex<HashSet<PathBuf>>>,
    cursors: HashMap<PathBuf, (u64, u64)>,
    backlog: HashSet<PathBuf>,
    pub(super) children: HashSet<String>,
    sizes: HashMap<PathBuf, u64>,
    since: u64,
}

impl Follow {
    pub(super) fn start(root: &Path, source: Source, since: u64) -> notify::Result<Self> {
        let mut follow = Self::new(root, source, since)?;
        follow
            .watcher
            .watch(&follow.root, RecursiveMode::Recursive)?;
        Ok(follow)
    }

    fn new(root: &Path, source: Source, since: u64) -> notify::Result<Self> {
        let root = root.canonicalize()?;
        let dir = root.clone();
        let changed = Arc::new(Mutex::new(HashSet::new()));
        let queue = changed.clone();
        let watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            let Ok(event) = res else { return };
            if event.kind.is_access() {
                return;
            }
            if let Ok(mut set) = queue.lock() {
                for path in event.paths {
                    if set.len() < MAX_TRACKED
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
        Ok(Self {
            watcher,
            root,
            changed,
            cursors: HashMap::new(),
            backlog: HashSet::new(),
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
        paths.extend(self.backlog.drain());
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
            let offset = self.cursors.get(&path).map(|p| p.0);
            if source == Codex && offset.unwrap_or(0) == 0 && codex_child(&path) {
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
                Ok(progress) => {
                    if progress.more {
                        self.backlog.insert(path.clone());
                    }
                    self.cursors.insert(path, (progress.offset, now));
                }
                Err(_) => ok = false,
            }
        }
        while self.cursors.len() > MAX_TRACKED {
            // Prefer evicting completed files. A queued path without its
            // cursor would replay the last chunk as a new subscription.
            if let Some((key, _)) = self
                .cursors
                .iter()
                .min_by_key(|(path, v)| (self.backlog.contains(*path), v.1))
            {
                if source == Codex {
                    if let Some(id) = key
                        .strip_prefix(&self.root)
                        .ok()
                        .and_then(|p| session(Codex, p))
                    {
                        self.children.remove(&super::hash(id));
                    }
                }
                self.backlog.remove(key);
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
        if sizes.get(&path) != Some(&meta.len()) && paths.len() < MAX_TRACKED {
            sizes.insert(path.clone(), meta.len());
            paths.insert(path);
        }
    }
}

#[derive(Debug, PartialEq)]
struct Tail {
    offset: u64,
    more: bool,
}

// Start new subscriptions at the bounded tail as before. For a known file,
// process large bursts in order across polls, even if the writer goes quiet.
fn tail(path: &Path, cursor: Option<u64>, mut on_line: impl FnMut(&[u8])) -> io::Result<Tail> {
    let mut file = File::open(path)?;
    let size = file.metadata()?.len();
    let offset = cursor
        .filter(|&p| p <= size)
        .unwrap_or_else(|| size.saturating_sub(MAX_READ));
    let compressed = path.extension().is_some_and(|s| s == "zstd");
    let end = size.min(offset + MAX_READ);
    let start = if compressed {
        offset
    } else {
        offset.saturating_sub(1)
    };
    file.seek(SeekFrom::Start(start))?;
    let mut bytes = Vec::with_capacity((end - start) as usize);
    file.take(end - start).read_to_end(&mut bytes)?;
    if bytes.len() as u64 != end - start {
        // The file shrank between metadata and read. Resolve its new size
        // on the next sample instead of committing a speculative offset.
        return Ok(Tail { offset, more: true });
    }
    if compressed {
        let (used, deferred) = frames(&bytes, end < size, &mut on_line);
        return Ok(Tail {
            offset: offset + used as u64,
            more: deferred || end < size,
        });
    }
    // Check the preceding byte to avoid parsing the suffix of a clipped
    // record as an independent event. Keep incomplete final lines intact.
    let at_boundary = start == offset || bytes.first() == Some(&b'\n');
    let data = &bytes[(offset - start) as usize..];
    let complete = data.iter().rposition(|&b| b == b'\n').map_or(0, |i| i + 1);
    data[..complete]
        .split(|&b| b == b'\n')
        .skip(usize::from(!at_boundary))
        .filter(|l| !l.is_empty())
        .for_each(&mut on_line);
    let skip_oversize = complete == 0 && end < size;
    Ok(Tail {
        offset: if skip_oversize {
            end
        } else {
            offset + complete as u64
        },
        more: end < size,
    })
}

// DSH writes independent zstd frames. A *valid* frame that does not fit
// in this poll must remain at the cursor, not be mistaken for corrupt data.
fn frames(bytes: &[u8], another_chunk: bool, mut on_line: impl FnMut(&[u8])) -> (usize, bool) {
    const MAGIC: [u8; 4] = [0x28, 0xb5, 0x2f, 0xfd];
    let mut budget = MAX_FRAME * 2;
    let mut used = 0;
    let mut incomplete = None;
    while let Some(start) = bytes[used..].windows(4).position(|s| s == MAGIC) {
        used += start;
        let Ok(n) = zstd::zstd_safe::find_frame_compressed_size(&bytes[used..]) else {
            // May be an incomplete last frame, or a false magic word in a
            // clipped head. Search for a later complete frame before stopping.
            incomplete.get_or_insert(used);
            used += 1;
            continue;
        };
        let frame = &bytes[used..used + n];
        let bound = zstd::zstd_safe::get_frame_content_size(frame)
            .ok()
            .flatten()
            .unwrap_or(MAX_FRAME as u64);
        if bound <= MAX_FRAME as u64 {
            if bound > budget as u64 {
                return (used, true);
            }
            if let Ok(raw) = zstd::bulk::decompress(frame, bound as usize) {
                budget -= raw.len();
                raw.split(|&b| b == b'\n')
                    .filter(|line| !line.is_empty())
                    .for_each(&mut on_line);
            }
        }
        used += n;
        incomplete = None;
    }
    // Preserve a partial magic word across a read boundary. Never spin if
    // a damaged or oversized frame occupies an entire bounded input chunk.
    let next = incomplete.unwrap_or_else(|| used.max(bytes.len().saturating_sub(3)));
    if another_chunk && next == 0 {
        return (bytes.len().saturating_sub(3), false);
    }
    (next, false)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn zstd_file() -> tempfile::NamedTempFile {
        tempfile::Builder::new()
            .suffix(".jsonl.zstd")
            .tempfile()
            .unwrap()
    }

    #[test]
    fn compressed_batches_resume_without_skipping_a_frame() {
        use std::io::Write;
        let mut file = zstd_file();
        for first in [b'A', b'B', b'C', b'D'] {
            let length = if first == b'D' { 25 } else { MAX_FRAME * 3 / 4 };
            file.write_all(&zstd::bulk::compress(&vec![first; length], 1).unwrap())
                .unwrap();
        }
        let mut seen = Vec::new();
        let first = tail(file.path(), None, |row| seen.push(row[0])).unwrap();
        assert_eq!(seen, b"AB");
        assert!(first.more);
        let second = tail(file.path(), Some(first.offset), |row| seen.push(row[0])).unwrap();
        assert_eq!(seen, b"ABCD");
        assert!(!second.more);
        assert_eq!(second.offset, file.as_file().metadata().unwrap().len());
        assert_eq!(
            tail(file.path(), Some(second.offset), |_| panic!("duplicate")).unwrap(),
            second
        );
    }

    #[test]
    fn deferred_event_is_delivered_once_even_if_writer_goes_quiet() {
        let root = tempfile::tempdir().unwrap();
        let path = root
            .path()
            .canonicalize()
            .unwrap()
            .join("project/id/session.v4.jsonl.zstd");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let full = zstd::bulk::compress(&vec![b'!'; MAX_FRAME], 1).unwrap();
        let event =
            zstd::bulk::compress(br#"{"time":1700000000000,"type":"turn/start"}"#, 1).unwrap();
        std::fs::write(&path, [full.as_slice(), &full, &event].concat()).unwrap();
        // Feed exactly one notification. This also tests resumption where
        // the OS watcher is unavailable, without waiting on native events.
        let mut watch = Follow::new(root.path(), Deepseek, 0).unwrap();
        watch.changed.lock().unwrap().insert(path.clone());
        let mut out = vec![];
        let now = 1_700_000_000_000;
        assert!(watch.drain(Deepseek, now, false, &mut out));
        assert!(out.is_empty() && watch.backlog.contains(&path));
        watch.changed.lock().unwrap().clear();
        assert!(watch.drain(Deepseek, now + 1, false, &mut out));
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].kind, super::super::Kind::Start);
        assert!(watch.backlog.is_empty());
        assert!(watch.drain(Deepseek, now + 2, false, &mut out));
        assert_eq!(out.len(), 1);
    }

    #[test]
    fn frame_at_exact_budget_and_incomplete_or_damaged_heads() {
        let big = zstd::bulk::compress(&vec![b'A'; MAX_FRAME], 1).unwrap();
        let last = zstd::bulk::compress(b"last\n", 1).unwrap();
        let mut rows = Vec::new();
        let mut record = |row: &[u8]| rows.push(row[0]);
        let bytes = [big.as_slice(), &big, &last].concat();
        assert_eq!(frames(&bytes, false, &mut record), (2 * big.len(), true));
        let partial = [big.as_slice(), &last[..last.len() - 1]].concat();
        assert_eq!(frames(&partial, false, &mut record), (big.len(), false));
        let damaged = [&[0x28, 0xb5, 0x2f, 0xfd, 0xff, 0x4a][..], &last].concat();
        assert_eq!(frames(&damaged, false, &mut record), (damaged.len(), false));
        assert_eq!(rows, b"AAAl");
    }

    #[test]
    fn known_log_keeps_large_appends_in_order_and_retains_the_partial_tail() {
        use std::io::Write;
        let mut file = tempfile::NamedTempFile::new().unwrap();
        file.write_all(b"one\n").unwrap();
        file.write_all(&vec![b'x'; MAX_READ as usize - 3]).unwrap();
        file.write_all(b"\nthree\nfou").unwrap();
        let mut rows = vec![];
        let a = tail(file.path(), Some(0), |line| rows.push(line[0])).unwrap();
        assert!(a.more);
        let b = tail(file.path(), Some(a.offset), |line| rows.push(line[0])).unwrap();
        // The long second record leaves too little space for "three".
        assert!(b.more);
        assert_eq!(rows, b"ox");
        let partial = tail(file.path(), Some(b.offset), |line| rows.push(line[0])).unwrap();
        assert!(!partial.more);
        assert_eq!(rows, b"oxt");
        file.write_all(b"r\n").unwrap();
        let c = tail(file.path(), Some(partial.offset), |line| {
            assert_eq!(line, b"four")
        })
        .unwrap();
        assert_eq!(c.offset, file.as_file().metadata().unwrap().len());
        std::fs::write(file.path(), b"reset\n").unwrap();
        assert_eq!(
            tail(file.path(), Some(c.offset), |line| assert_eq!(
                line,
                b"reset"
            ))
            .unwrap()
            .offset,
            6
        );
    }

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
            tail(Path::new(&path), None, |line| {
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
