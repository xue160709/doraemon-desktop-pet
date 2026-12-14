// The panel can choose a version, never a URL, a signature or an install path.
// Automatic and manual work share one lock. Only install_update may replace the app.
use semver::Version;
use serde::Serialize;
use std::{
    fs,
    io::Write,
    path::PathBuf,
    time::{Duration, Instant},
};
use tauri::{
    async_runtime::{self, JoinHandle, Mutex},
    Emitter, Manager, State, WebviewWindow,
};
use tauri_plugin_updater::{Error, Update, Updater, UpdaterExt};

const REPOSITORY: &str = env!("CARGO_PKG_REPOSITORY");
const FIRST_CHECK: Duration = Duration::from_secs(10);
const CHECK_EVERY: Duration = Duration::from_secs(24 * 60 * 60);
type Result<T> = std::result::Result<T, &'static str>;

#[derive(Default)]
pub struct Pending {
    slot: Mutex<Slot>,
    timer: std::sync::Mutex<Option<JoinHandle<()>>>,
}

#[derive(Default)]
struct Slot {
    offered: Option<Update>,
    ready: Option<Update>,
    restored: bool,
    last_manual: Option<Instant>,
}

#[derive(Serialize)]
pub struct Offer {
    version: String,
    notes: String,
    ready: bool,
}

fn offer(update: &Update, language: &str, ready: bool) -> Offer {
    let notes = update.raw_json["notes_i18n"][language]
        .as_str()
        .or(update.body.as_deref())
        .unwrap_or_default()
        .chars()
        .take(2000)
        .collect();
    Offer {
        version: update.version.clone(),
        notes,
        ready,
    }
}

fn panel(window: &WebviewWindow) -> Result<()> {
    if window.label() != "panel" {
        return Err("panel");
    }
    Ok(())
}

#[tauri::command]
pub async fn open_releases(window: WebviewWindow) -> Result<()> {
    panel(&window)?;
    open::that(format!("{REPOSITORY}/releases/latest")).map_err(|_| "open")
}

fn asset(version: &str, os: &str, arch: &str) -> Result<String> {
    let suffix = match (os, arch) {
        ("macos", "aarch64") => "macos-apple-silicon.app.tar.gz",
        ("macos", "x86_64") => "macos-intel.app.tar.gz",
        ("windows", "x86_64") => "windows-x64-setup.exe",
        _ => return Err("platform"),
    };
    Ok(format!(
        "{REPOSITORY}/releases/download/v{version}/Doraemon-{version}-{suffix}"
    ))
}

fn updater(window: &WebviewWindow) -> Result<Updater> {
    window
        .updater_builder()
        .timeout(Duration::from_secs(15))
        .configure_client(|client| client.https_only(true))
        .build()
        .map_err(|_| "manifest")
}

fn validate(update: &Update) -> Result<()> {
    if update.download_url.as_str()
        != asset(
            &update.version,
            std::env::consts::OS,
            std::env::consts::ARCH,
        )?
        || update.signature.trim().is_empty()
    {
        return Err("manifest");
    }
    Ok(())
}

async fn check(window: &WebviewWindow) -> Result<Option<Update>> {
    let update = updater(window)?.check().await.map_err(|err| match err {
        Error::TargetsNotFound(_) | Error::TargetNotFound(_) => "platform",
        Error::Reqwest(e) if !e.is_decode() => "network",
        _ => "manifest",
    })?;
    if let Some(update) = &update {
        validate(update)?;
    }
    Ok(update)
}

fn cache_path(window: &WebviewWindow) -> Result<PathBuf> {
    window
        .path()
        .app_cache_dir()
        .map(|p| p.join("pending-update"))
        .map_err(|_| "storage")
}

// Commit metadata and signed bytes together. A cancelled transfer, crash or
// full disk must leave a previously verified version usable.
fn stage(
    path: &std::path::Path,
    manifest: &serde_json::Value,
    bytes: &[u8],
) -> std::io::Result<tempfile::NamedTempFile> {
    let parent = path.parent().unwrap();
    fs::create_dir_all(parent)?;
    let mut file = tempfile::NamedTempFile::new_in(parent)?;
    file.write_all(&serde_json::to_vec(manifest)?)?;
    file.write_all(b"\n")?;
    file.write_all(bytes)?;
    file.as_file().sync_all()?;
    Ok(file)
}

fn split(data: &[u8]) -> Result<(&[u8], &[u8])> {
    let boundary = data.iter().position(|b| *b == b'\n').ok_or("signature")?;
    Ok((&data[..boundary], &data[boundary + 1..]))
}

async fn restore(window: &WebviewWindow, slot: &mut Slot) {
    if slot.restored {
        return;
    }
    slot.restored = true;
    let Ok(path) = cache_path(window) else { return };
    if !path.is_file() || require_installed().is_err() {
        return;
    }
    let Ok(updater) = updater(window) else { return };
    slot.ready = async_runtime::spawn_blocking(move || {
        let data = fs::read(&path).ok()?;
        let restored = (|| {
            let (header, bytes) = split(&data).ok()?;
            let update = updater
                .restore_update(serde_json::from_slice(header).ok()?)
                .ok()??;
            validate(&update).ok()?;
            update.verify(bytes).ok()?;
            Some(update)
        })();
        if restored.is_none() {
            // Includes the normal first launch after a successful upgrade.
            let _ = fs::remove_file(path);
        }
        restored
    })
    .await
    .ok()
    .flatten();
}

#[tauri::command]
pub async fn ready_update(
    window: WebviewWindow,
    pending: State<'_, Pending>,
    language: String,
) -> Result<Option<Offer>> {
    panel(&window)?;
    let mut slot = pending.slot.lock().await;
    restore(&window, &mut slot).await;
    Ok(slot.ready.as_ref().map(|u| offer(u, &language, true)))
}

#[tauri::command]
pub async fn check_update(
    window: WebviewWindow,
    pending: State<'_, Pending>,
    language: String,
) -> Result<Option<Offer>> {
    panel(&window)?;
    // Join an in-flight automatic transfer instead of starting a second one.
    let mut slot = pending.slot.lock().await;
    restore(&window, &mut slot).await;
    if let Some(update) = &slot.ready {
        return Ok(Some(offer(update, &language, true)));
    }
    slot.last_manual = Some(Instant::now());
    slot.offered = None;
    slot.offered = check(&window).await?;
    Ok(slot.offered.as_ref().map(|u| offer(u, &language, false)))
}

#[derive(Clone, Serialize)]
struct Progress {
    phase: &'static str,
    received: u64,
    total: Option<u64>,
}

fn download_error(err: Error) -> &'static str {
    match err {
        Error::Minisign(_)
        | Error::Base64(_)
        | Error::SignatureUtf8(_)
        | Error::SignedVersionMismatch { .. }
        | Error::MissingSignedVersion => "signature",
        _ => "download",
    }
}

fn require_installed() -> Result<()> {
    if cfg!(debug_assertions) {
        return Err("uninstalled");
    }
    #[cfg(target_os = "macos")]
    if !installed(&std::env::current_exe().map_err(|_| "uninstalled")?) {
        return Err("uninstalled");
    }
    Ok(())
}

async fn download(window: &WebviewWindow, mut update: Update, manual: bool) -> Result<Update> {
    require_installed()?;
    let path = cache_path(window)?;
    let report = |phase, received, total| {
        if manual {
            let _ = window.emit_to(
                "panel",
                "update-progress",
                Progress {
                    phase,
                    received,
                    total,
                },
            );
        }
    };
    let mut received = 0;
    let mut last = 0;
    update.timeout = Some(Duration::from_secs(300));
    let bytes = update
        .download(
            |length, total| {
                received += length as u64;
                if last == 0 || received - last >= 128 * 1024 || total == Some(received) {
                    report("downloading", received, total);
                    last = received;
                }
            },
            || report("verifying", 0, None),
        )
        .await
        .map_err(download_error)?;
    // download() has verified both the signature and its signed version.
    let temp = async_runtime::spawn_blocking(move || {
        stage(&path, &update.raw_json, &bytes).map(|file| (file, path, update))
    })
    .await
    .map_err(|_| "storage")?
    .map_err(|_| "storage")?;
    let (file, path, update) = temp;
    file.persist(path).map_err(|_| "storage")?;
    Ok(update)
}

#[tauri::command]
pub async fn download_update(
    window: WebviewWindow,
    pending: State<'_, Pending>,
    version: String,
) -> Result<()> {
    panel(&window)?;
    let mut slot = pending.slot.lock().await;
    if slot.ready.as_ref().is_some_and(|u| u.version == version) {
        return Ok(());
    }
    let update = slot
        .offered
        .as_ref()
        .filter(|u| u.version == version)
        .ok_or("manifest")?
        .clone();
    slot.ready = Some(download(&window, update, true).await?);
    slot.offered = None;
    if !window.is_visible().unwrap_or(true) {
        let _ = window.emit_to("pet", "update-ready", &version);
    }
    Ok(())
}

async fn automatic(window: &WebviewWindow) -> Result<()> {
    require_installed()?;
    let pending = window.state::<Pending>();
    let mut slot = pending.slot.try_lock().map_err(|_| "busy")?;
    // A manual check during startup already covered this cycle.
    if slot
        .last_manual
        .is_some_and(|time| time.elapsed() < FIRST_CHECK)
    {
        return Ok(());
    }
    restore(window, &mut slot).await;
    let Some(update) = check(window).await? else {
        return Ok(());
    };
    if let Some(ready) = &slot.ready {
        if Version::parse(&update.version).map_err(|_| "manifest")?
            <= Version::parse(&ready.version).map_err(|_| "manifest")?
        {
            return Ok(());
        }
    }
    let update = download(window, update, false).await?;
    let version = update.version.clone();
    slot.ready = Some(update);
    slot.offered = None;
    let _ = window.emit_to("panel", "update-ready", &version);
    let _ = window.emit_to("pet", "update-ready", &version);
    Ok(())
}

// A hidden settings WebView may suspend JS timers. The native task sleeps
// between attempts and is cancelled immediately when the switch is turned off.
#[tauri::command]
pub fn set_auto_update(
    window: WebviewWindow,
    pending: State<'_, Pending>,
    enabled: bool,
) -> Result<()> {
    panel(&window)?;
    let mut timer = pending.timer.lock().map_err(|_| "busy")?;
    if !enabled {
        if let Some(task) = timer.take() {
            task.abort()
        }
    } else if timer.is_none() {
        *timer = Some(async_runtime::spawn(async move {
            tokio::time::sleep(FIRST_CHECK).await;
            loop {
                // No progress, errors or "up to date" events for background work.
                let _ = automatic(&window).await;
                tokio::time::sleep(CHECK_EVERY).await;
            }
        }));
    }
    Ok(())
}

#[tauri::command]
pub async fn install_update(
    window: WebviewWindow,
    pending: State<'_, Pending>,
    version: String,
) -> Result<()> {
    panel(&window)?;
    require_installed()?;
    let mut slot = pending.slot.try_lock().map_err(|_| "busy")?;
    let update = slot
        .ready
        .as_ref()
        .filter(|u| u.version == version)
        .ok_or("manifest")?
        .clone();
    let path = cache_path(&window)?;
    // install() verifies the actual cached bytes again before replacing anything.
    // macOS may synchronously request authorization on the main thread.
    let result = async_runtime::spawn_blocking(move || {
        let data = fs::read(&path).map_err(|_| "download")?;
        let (_, bytes) = split(&data)?;
        update
            .install(bytes)
            .map_err(|err| match download_error(err) {
                "signature" => "signature",
                _ => "install",
            })
    })
    .await
    .map_err(|_| "install")?;
    if matches!(result, Err("signature" | "download")) {
        slot.ready = None;
        let _ = fs::remove_file(cache_path(&window)?);
    }
    result?;
    slot.ready = None;
    // NSIS exits and relaunches the application itself on Windows.
    #[cfg(target_os = "macos")]
    window.app_handle().request_restart();
    Ok(())
}

// A writable external drive can also be an install location. Exclude mounted
// read-only images without blocking every application beneath /Volumes.
#[cfg(target_os = "macos")]
fn writable_volume(exe: &std::path::Path) -> bool {
    use std::{
        ffi::{c_char, CString},
        os::unix::ffi::OsStrExt,
    };
    extern "C" {
        fn pet_writable_volume(path: *const c_char) -> i32;
    }
    CString::new(exe.as_os_str().as_bytes())
        .is_ok_and(|path| unsafe { pet_writable_volume(path.as_ptr()) != 0 })
}

#[cfg(target_os = "macos")]
fn installed(exe: &std::path::Path) -> bool {
    exe.parent().is_some_and(|p| p.ends_with("Contents/MacOS"))
        && exe
            .ancestors()
            .nth(3)
            .and_then(|p| p.extension())
            .is_some_and(|ext| ext == "app")
        && (!exe.starts_with("/Volumes") || writable_volume(exe))
        && !exe
            .components()
            .any(|c| c.as_os_str() == "AppTranslocation")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn staged_package_is_atomic_and_binary_safe() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("pending-update");
        let metadata = serde_json::json!({"notes":"a\nb", "version":"2.0.0"});
        let bytes = b"\x00\n\xff\x01";
        let file = stage(&path, &metadata, bytes).unwrap();
        assert!(!path.exists());
        file.persist(&path).unwrap();
        let cancelled = stage(&path, &metadata, b"next").unwrap();
        drop(cancelled);
        let data = fs::read(path).unwrap();
        let (json, package) = split(&data).unwrap();
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(json).unwrap(),
            metadata
        );
        assert_eq!(package, bytes);
        assert!(split(b"corrupt").is_err());
    }

    #[test]
    fn platform_selection() {
        for (os, arch, suffix) in [
            ("macos", "aarch64", "macos-apple-silicon.app.tar.gz"),
            ("macos", "x86_64", "macos-intel.app.tar.gz"),
            ("windows", "x86_64", "windows-x64-setup.exe"),
        ] {
            assert_eq!(
                asset("1.2.3", os, arch).unwrap(),
                format!("{REPOSITORY}/releases/download/v1.2.3/Doraemon-1.2.3-{suffix}")
            );
        }
        assert!(asset("1.2.3", "windows", "aarch64").is_err());
        assert_eq!(download_error(Error::MissingSignedVersion), "signature");
    }

    #[test]
    #[cfg(target_os = "macos")]
    fn only_replace_bundles() {
        use std::path::Path;
        assert!(installed(Path::new(
            "/Applications/哆啦 A 梦.app/Contents/MacOS/dora-pet"
        )));
        for p in [
            "/Volumes/Dora/Pet.app/Contents/MacOS/dora-pet",
            "/var/folders/tmp/AppTranslocation/a/Pet.app/Contents/MacOS/dora-pet",
            "/tmp/target/release/dora-pet",
            "/tmp/Contents/MacOS/dora-pet",
        ] {
            assert!(!installed(Path::new(p)));
        }
    }
}
