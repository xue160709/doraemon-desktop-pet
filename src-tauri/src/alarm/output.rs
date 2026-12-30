// The window thread never opens or feeds an audio device. The worker owns
// device lifetime and the renderer owns the sample cursor, even at startup.
use std::sync::{
    mpsc::{sync_channel, SyncSender, TrySendError},
    Arc, Mutex,
};
use std::time::{Duration, Instant};

const RATE: usize = 24_000;
const FADE: usize = RATE / 125; // 8 ms
const FADE_WEIGHTS: [f32; FADE] = {
    let (mut t, mut i) = ([0.0f32; FADE], 0);
    while i < FADE {
        let x = i as f32 / (FADE - 1) as f32;
        t[i] = x * x * (3.0 - 2.0 * x);
        i += 1;
    }
    t
};

// The typing rig alternates hands every 200–233 ms. Preserve a close pair
// during startup without playing a burst of delayed keystrokes.
const KEY_GAP: usize = RATE * 180 / 1000;
const KEY_EXPIRY: Duration = Duration::from_millis(400);
// The "look closer" cue ends 2.095 s before the first keystroke. Keep the
// device across that pause, but release it promptly after a silent preflight.
const IDLE_FRAMES: usize = RATE * 5 / 2;
const PREPARE_FRAMES: usize = RATE;

#[derive(Clone, Copy, PartialEq)]
pub enum Cue {
    Action,
    Key,
    Approach,
    Timer,
}

impl Cue {
    pub fn for_name(name: &str, action: bool) -> Self {
        if !action {
            Self::Timer
        } else if matches!(name, "keyleft" | "keyright") {
            Self::Key
        } else if name == "approach" {
            Self::Approach
        } else {
            Self::Action
        }
    }
}

enum Change {
    Play(&'static [u8]),
    Key(&'static [u8], Instant),
    Approach(&'static [u8], Instant),
    Stop,
}

// Channel ownership is decided at request time, before the device opens.
// A late animation stop or tick cannot cancel an already accepted alarm.
#[derive(Default)]
struct Inbox {
    previous_key: Option<Change>,
    next: Option<Change>,
    owner: Option<Cue>,
    prepare: bool,
    revision: u64,
}

impl Inbox {
    fn play(&mut self, wav: &'static [u8], cue: Cue) -> bool {
        if wav.len() <= 44
            || !wav.len().is_multiple_of(2)
            || (cue != Cue::Timer && self.owner == Some(Cue::Timer))
        {
            return false;
        }
        self.owner = Some(cue);
        self.previous_key = None;
        self.next = Some(if cue == Cue::Key {
            let now = Instant::now();
            // Only a neighbouring, distinct strike survives. A stop, alarm
            // or another action discards the pair, even before the first pull.
            self.previous_key = self.next.take().filter(|c| {
                matches!(c, Change::Key(_, at) if now.saturating_duration_since(*at) >= Duration::from_millis(100))
            });
            Change::Key(&wav[44..], now)
        } else if cue == Cue::Approach {
            Change::Approach(&wav[44..], Instant::now())
        } else {
            Change::Play(&wav[44..])
        });
        self.revision = self.revision.wrapping_add(1);
        true
    }

    fn stop(&mut self, action: bool) {
        if self.owner.is_some_and(|cue| (cue != Cue::Timer) == action) {
            self.owner = None;
            self.previous_key = None;
            self.next = Some(Change::Stop);
        }
    }

    fn take(&mut self) -> Option<Change> {
        // A stalled or sleeping device must never replay old typing. At
        // most two checks are possible and ordinary actions never queue.
        let fresh = |c: &Change| !matches!(c, Change::Key(_, at) if at.elapsed() > KEY_EXPIRY);
        self.previous_key
            .take()
            .filter(fresh)
            .or_else(|| self.next.take().filter(fresh))
    }
}

// Exclusively owned by the renderer. A switch saves only the outgoing 8 ms,
// so rapid changes cannot build up a queue of obsolete animation sounds.
struct Mixer {
    data: &'static [u8],
    tail: [i16; FADE],
    offset: usize,
}

impl Mixer {
    fn new() -> Self {
        Self {
            data: &[],
            tail: [0; FADE],
            offset: FADE,
        }
    }

    fn active(&self) -> bool {
        !self.data.is_empty() || self.offset < FADE
    }

    fn change(&mut self, request: Change) {
        if self.active() {
            let mut tail = [0; FADE];
            self.render(&mut tail);
            self.tail = tail;
            self.offset = 0;
        }
        self.data = match request {
            Change::Play(data) | Change::Key(data, _) => data,
            // FlyIn starts its continuous swell 100 ms after a hidden window
            // wakes. Join an already moving rotor so the tail still clears
            // the landing. Percussive attacks and alarms always start at zero.
            Change::Approach(data, at) => {
                let late = at.elapsed();
                if late <= Duration::from_millis(40) {
                    data
                } else {
                    if self.offset == FADE {
                        self.tail.fill(0);
                        self.offset = 0;
                    }
                    let frames = (late.as_secs_f64() * RATE as f64) as usize;
                    data.get(frames.saturating_mul(2)..).unwrap_or_default()
                }
            }
            Change::Stop => &[],
        };
    }

    fn render(&mut self, mut dst: &mut [i16]) {
        if self.offset < FADE {
            let n = (FADE - self.offset).min(dst.len());
            for s in &mut dst[..n] {
                let new = self.data.split_at_checked(2).map_or(0, |(b, r)| {
                    self.data = r;
                    i16::from_le_bytes([b[0], b[1]])
                });
                let w = FADE_WEIGHTS[self.offset];
                *s = ((1. - w) * self.tail[self.offset] as f32 + w * new as f32).round() as i16;
                self.offset += 1;
            }
            dst = &mut dst[n..];
        }
        let n = (self.data.len() / 2).min(dst.len());
        let (head, tail) = dst.split_at_mut(n);
        for (o, c) in head.iter_mut().zip(self.data[..n * 2].chunks_exact(2)) {
            *o = i16::from_le_bytes([c[0], c[1]]);
        }
        self.data = &self.data[n * 2..];
        tail.fill(0);
    }
}

struct Renderer<'a> {
    inbox: &'a Mutex<Inbox>,
    mix: Mixer,
    remaining: usize,
    key_gap: usize,
}

impl<'a> Renderer<'a> {
    fn new(inbox: &'a Mutex<Inbox>) -> Self {
        Self {
            inbox,
            mix: Mixer::new(),
            remaining: PREPARE_FRAMES,
            key_gap: 0,
        }
    }

    // No allocation, blocking lock or device I/O in the render callback.
    // If a sender is busy, continue the current PCM uninterrupted.
    fn fill(&mut self, mut samples: &mut [i16]) -> bool {
        let mut finish = 0;
        let change = if let Ok(mut inbox) = self.inbox.try_lock() {
            if inbox.prepare {
                self.remaining = self.remaining.max(PREPARE_FRAMES);
                inbox.prepare = false;
            }
            if !self.mix.active() && inbox.next.is_none() {
                inbox.owner = None;
            }
            // Finish the preceding key and leave air before the next one.
            // Stops and timers bypass the spacing even during startup.
            if matches!(inbox.next, Some(Change::Key(..))) {
                finish = self.key_gap;
            }
            if finish >= samples.len() {
                None
            } else {
                inbox.take()
            }
        } else {
            self.remaining = self.remaining.max(samples.len() + 1);
            None
        };
        if let Some(request) = change {
            if finish > 0 {
                self.mix.render(&mut samples[..finish]);
                samples = &mut samples[finish..];
            }
            self.key_gap = if matches!(request, Change::Key(..)) {
                KEY_GAP
            } else {
                0
            };
            self.mix.change(request);
        }
        self.key_gap = self.key_gap.saturating_sub(samples.len());
        if self.mix.active() {
            self.remaining = IDLE_FRAMES;
            self.mix.render(samples);
        } else {
            samples.fill(0);
            self.remaining = self.remaining.saturating_sub(samples.len());
        }
        self.remaining > 0
    }
}

#[cfg(target_os = "macos")]
fn run(renderer: &mut Renderer<'_>) -> bool {
    use std::ffi::c_void;
    type Fill = unsafe extern "C" fn(*mut c_void, *mut i16, u32) -> i32;
    #[link(name = "AudioToolbox", kind = "framework")]
    extern "C" {
        fn pet_audio_run(rate: u32, fill: Fill, context: *mut c_void) -> i32;
    }
    unsafe extern "C" fn fill(context: *mut c_void, output: *mut i16, frames: u32) -> i32 {
        // SAFETY: the native callback supplies a valid, zeroed, mono i16 buffer
        // and has exclusive access to the renderer for this call.
        let renderer = unsafe { &mut *context.cast::<Renderer<'_>>() };
        let samples = unsafe { std::slice::from_raw_parts_mut(output, frames as usize) };
        renderer.fill(samples) as i32
    }
    // SAFETY: the unit renders serially and is stopped and disposed before
    // returning. The worker does not access the renderer in the meantime.
    unsafe { pet_audio_run(RATE as u32, fill, std::ptr::from_mut(renderer).cast()) != 0 }
}

#[cfg(target_os = "windows")]
fn run(renderer: &mut Renderer<'_>) -> bool {
    const BLOCK: usize = 192; // PET_AUDIO_FRAMES in native.h
    extern "C" {
        fn pet_audio_open(rate: u32) -> i32;
        fn pet_audio_write(samples: *const i16, count: u32) -> i32;
        fn pet_audio_close();
    }
    // SAFETY: one worker owns the device. Each write copies one block before
    // returning, and the native sink never retains a pointer into Rust.
    unsafe {
        if pet_audio_open(RATE as u32) == 0 {
            return false;
        }
        let mut block = [0; BLOCK];
        let mut ok = true;
        while renderer.fill(&mut block) {
            if pet_audio_write(block.as_ptr(), block.len() as u32) == 0 {
                ok = false;
                break;
            }
        }
        pet_audio_close();
        ok
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn run(_: &mut Renderer<'_>) -> bool {
    false
}

#[derive(Clone)]
pub struct Player {
    inbox: Arc<Mutex<Inbox>>,
    wake: SyncSender<()>,
}

impl Player {
    pub fn new() -> Self {
        let inbox = Arc::new(Mutex::new(Inbox::default()));
        let shared = Arc::clone(&inbox);
        // Only a wake-up token is queued. A newer request arriving during
        // shutdown will open a fresh stream without reviving an old cue.
        let (wake, rx) = sync_channel(1);
        std::thread::spawn(move || {
            while rx.recv().is_ok() {
                let revision = {
                    let input = shared.lock().unwrap();
                    if input.owner.is_none() && !input.prepare {
                        continue;
                    }
                    input.revision
                };
                if !run(&mut Renderer::new(&shared)) {
                    let mut input = shared.lock().unwrap();
                    if input.revision == revision || input.next.is_none() {
                        *input = Inbox::default();
                    }
                    eprintln!("Unable to write to audio output");
                }
            }
        });
        Self { inbox, wake }
    }

    fn signal(&self) -> bool {
        matches!(self.wake.try_send(()), Ok(()) | Err(TrySendError::Full(_)))
    }

    pub fn prepare(&self) -> bool {
        self.inbox.lock().unwrap().prepare = true;
        self.signal()
    }

    pub fn play(&self, wav: &'static [u8], cue: Cue) -> bool {
        if !self.inbox.lock().unwrap().play(wav, cue) {
            return false;
        }
        self.signal()
    }

    pub fn stop(&self, action: bool) {
        self.inbox.lock().unwrap().stop(action);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    static HIGH: [u8; 44 + 4 * FADE] = [0x40; 44 + 4 * FADE];
    static LOW: [u8; 44 + 4 * FADE] = [0xc0; 44 + 4 * FADE];
    static RIGHT: &[u8] = include_bytes!("../../../assets/sounds/keyright.wav");
    static LEFT: &[u8] = include_bytes!("../../../assets/sounds/keyleft.wav");

    fn pair(input: &mut Inbox) {
        assert!(input.play(RIGHT, Cue::for_name("keyright", true)));
        if let Some(Change::Key(_, at)) = input.next.as_mut() {
            *at -= Duration::from_millis(233);
        }
        assert!(input.play(LEFT, Cue::for_name("keyleft", true)));
    }

    fn pcm(wav: &[u8]) -> Vec<i16> {
        wav[44..]
            .chunks_exact(2)
            .map(|b| i16::from_le_bytes([b[0], b[1]]))
            .collect()
    }

    #[test]
    fn silent_preparation_expires_and_does_not_replace_a_voice() {
        let inbox = Mutex::new(Inbox::default());
        let mut renderer = Renderer::new(&inbox);
        inbox.lock().unwrap().prepare = true;
        let mut silent = vec![1; PREPARE_FRAMES];
        assert!(!renderer.fill(&mut silent));
        assert!(silent.iter().all(|v| *v == 0));

        let mut renderer = Renderer::new(&inbox);
        let mut block = [0; FADE];
        assert!(inbox.lock().unwrap().play(&HIGH, Cue::Timer));
        assert!(renderer.fill(&mut block));
        inbox.lock().unwrap().prepare = true;
        assert!(renderer.fill(&mut block));
        assert!(block.iter().all(|v| *v == 0x4040));
        // The real gap from Curious's final sound to Typing's first key.
        assert!(renderer.fill(&mut vec![0; RATE * 21 / 10]));
        assert!(!renderer.fill(&mut vec![0; RATE / 2]));
    }

    #[test]
    fn cold_pair_keeps_both_attacks_and_never_replays_a_burst() {
        let inbox = Mutex::new(Inbox::default());
        pair(&mut inbox.lock().unwrap());
        let mut renderer = Renderer::new(&inbox);
        let mut output = vec![0; KEY_GAP * 3];
        // Deliberately split the second attack inside a device callback.
        for block in output.chunks_mut(279) {
            assert!(renderer.fill(block));
        }
        let mut expected = vec![0; output.len()];
        let (a, b) = (pcm(RIGHT), pcm(LEFT));
        expected[..a.len()].copy_from_slice(&a);
        expected[KEY_GAP..KEY_GAP + b.len()].copy_from_slice(&b);
        assert!(output == expected);
    }

    #[test]
    fn only_current_keys_are_eligible_after_a_stall() {
        let mut inbox = Inbox::default();
        pair(&mut inbox);
        if let Some(Change::Key(_, at)) = inbox.previous_key.as_mut() {
            *at -= KEY_EXPIRY;
        }
        assert!(matches!(inbox.take(), Some(Change::Key(data, _)) if data == &LEFT[44..]));
        assert!(inbox.take().is_none());

        pair(&mut inbox);
        inbox.stop(true);
        assert!(matches!(inbox.take(), Some(Change::Stop)));
        assert!(inbox.take().is_none());
        pair(&mut inbox);
        assert!(inbox.play(&HIGH, Cue::Action));
        assert!(matches!(inbox.take(), Some(Change::Play(data)) if data == &HIGH[44..]));
        assert!(inbox.take().is_none());
    }

    #[test]
    fn a_cold_return_joins_the_rotor_in_progress_and_fades_before_landing() {
        let wav = include_bytes!("../../../assets/sounds/approach.wav");
        let mut inbox = Inbox::default();
        assert!(inbox.play(wav, Cue::for_name("approach", true)));
        let Some(Change::Approach(_, at)) = inbox.next.as_mut() else {
            panic!("expected continuous flight audio");
        };
        *at -= Duration::from_millis(420);
        let mut mix = Mixer::new();
        mix.change(inbox.take().unwrap());
        let source = pcm(wav);
        let skip = source.len() - mix.data.len() / 2;
        assert!(skip >= RATE * 420 / 1000);
        let mut block = vec![0; RATE * 980 / 1000]; // remainder until land
        mix.render(&mut block);
        assert_eq!(block[0], 0);
        assert_eq!(&block[FADE..source.len() - skip], &source[skip + FADE..]);
        assert!(block[block.len() - RATE / 10..].iter().all(|v| *v == 0));
        assert!(!mix.active());
    }

    #[test]
    fn timer_preempts_the_key_gap_and_survives_late_action_commands() {
        let inbox = Mutex::new(Inbox::default());
        let mut renderer = Renderer::new(&inbox);
        pair(&mut inbox.lock().unwrap());
        let mut block = [0; FADE];
        renderer.fill(&mut block);
        {
            let mut in_flight = inbox.lock().unwrap();
            assert!(in_flight.play(&LOW, Cue::Timer));
            in_flight.stop(true);
            assert!(!in_flight.play(RIGHT, Cue::Key));
            assert!(!in_flight.play(&HIGH, Cue::Action));
        }
        renderer.fill(&mut block);
        assert_eq!(block[0], pcm(RIGHT)[FADE]);
        assert_eq!(block[FADE - 1], -0x3f40);
        renderer.fill(&mut block);
        assert!(block.iter().all(|v| *v == -0x3f40));
        let mut silence = [1; KEY_GAP + FADE];
        renderer.fill(&mut silence);
        assert!(silence.iter().all(|v| *v == 0));
        assert!(inbox.lock().unwrap().play(&HIGH, Cue::Action));
    }

    #[test]
    fn mute_fades_to_silence_and_a_cold_cancel_never_plays() {
        let inbox = Mutex::new(Inbox::default());
        let mut renderer = Renderer::new(&inbox);
        let mut block = [0; FADE];
        inbox.lock().unwrap().play(&HIGH, Cue::Action);
        inbox.lock().unwrap().stop(true);
        renderer.fill(&mut block);
        assert!(block.iter().all(|v| *v == 0));
        inbox.lock().unwrap().play(&HIGH, Cue::Action);
        renderer.fill(&mut block);
        inbox.lock().unwrap().stop(true);
        renderer.fill(&mut block);
        assert_eq!(block[0], 0x4040);
        assert_eq!(block[FADE - 1], 0);
        assert!(block.windows(2).all(|v| v[0] >= v[1]));
    }

    #[test]
    fn rapid_replacement_and_a_busy_sender_do_not_break_the_pcm_clock() {
        let inbox = Mutex::new(Inbox::default());
        let mut renderer = Renderer::new(&inbox);
        let mut block = [0; FADE];
        assert!(inbox.lock().unwrap().play(&HIGH, Cue::Action));
        renderer.fill(&mut block);
        let mut busy = inbox.lock().unwrap();
        // A callback under contention renders the previous voice without waiting.
        renderer.fill(&mut block);
        assert!(block.iter().all(|v| *v == 0x4040));
        busy.stop(true);
        busy.play(&LOW, Cue::Timer);
        busy.stop(false);
        assert!(busy.play(&HIGH, Cue::Action));
        assert!(!busy.play(&[], Cue::Action));
        assert!(!busy.play(&[0; 47], Cue::Action));
        drop(busy);
        renderer.fill(&mut block);
        assert!(block.iter().all(|v| *v == 0x4040));
    }
}
