// Own all device operations on one thread. A suspended or crashed webview
// cannot leave a capture session running without a fresh playback heartbeat.
use std::sync::{mpsc, Mutex, OnceLock};
use std::time::{Duration, Instant};

extern "C" {
    fn pet_meter_open(player: i32) -> i32;
    fn pet_meter_read() -> u64;
    fn pet_meter_valid(player: i32) -> i32;
    fn pet_meter_close();
}
type Request = (i32, Instant);
static CONTROL: OnceLock<mpsc::Sender<Request>> = OnceLock::new();
static LAST: Mutex<Option<(i32, Instant, [u16; 3])>> = Mutex::new(None);
const LEASE: Duration = Duration::from_millis(600);
fn run(rx: mpsc::Receiver<Request>) {
    let mut current = 0;
    let mut live = false;
    let mut last = 0;
    let mut check = Instant::now();
    let mut heartbeat = (0, Instant::now());
    loop {
        let request = if current == 0 {
            rx.recv().ok()
        } else {
            rx.recv_timeout(if live {
                Duration::from_millis(12)
            } else {
                LEASE
            })
            .ok()
        };
        let mut request = request.unwrap_or(heartbeat);
        while let Ok(next) = rx.try_recv() {
            request = next
        }
        heartbeat = request;
        let player = if request.1.elapsed() < LEASE {
            request.0
        } else {
            0
        };
        let changed = live && check.elapsed().as_secs() >= 1 && {
            check = Instant::now();
            unsafe { pet_meter_valid(current) == 0 }
        };
        if current != player || changed {
            if live {
                unsafe { pet_meter_close() }
            }
            *LAST.lock().unwrap() = None;
            last = 0;
            current = player;
            live = false;
            if player != 0 {
                live = unsafe { pet_meter_open(player) != 0 };
                if !live {
                    unsafe { pet_meter_close() }
                }
                check = Instant::now();
                continue;
            }
        }
        if live {
            let packed = unsafe { pet_meter_read() };
            if packed != last {
                last = packed;
                *LAST.lock().unwrap() = Some((
                    current,
                    Instant::now(),
                    [(packed >> 32) as u16, (packed >> 16) as u16, packed as u16],
                ));
            }
        }
    }
}
#[tauri::command]
pub fn music_levels(window: tauri::WebviewWindow, player: &str) -> Option<[u16; 3]> {
    if window.label() != "pet" {
        return None;
    }
    let id = match player {
        "Apple Music" => 1,
        "Spotify" => 2,
        "NetEase" => 3,
        "QQ Music" => 4,
        "Media Player" => 5,
        "foobar2000" => 6,
        "MusicBee" => 7,
        _ => 0,
    };
    let tx = CONTROL.get_or_init(|| {
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || run(rx));
        tx
    });
    tx.send((id, Instant::now())).ok()?;
    let (source, stamp, bands) = (*LAST.lock().ok()?)?;
    (id == source && stamp.elapsed() < Duration::from_millis(160)).then_some(bands)
}
