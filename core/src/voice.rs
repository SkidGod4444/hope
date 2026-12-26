//! Push-to-talk. While you hold the chord (or the bar's mic button) the default microphone is
//! recorded into memory; on release the audio goes to Sarvam AI (sarvam.rs), through Hope's server
//! or with your own key, and comes back as text. Nothing on this computer listens instead. Audio is
//! never saved, and silence or a blocked mic is never sent anywhere.

use std::time::Duration;

/// A recording stops by itself after this (in case a key release is missed).
pub const MAX_RECORDING: Duration = Duration::from_secs(60);
pub const RATE: u32 = 16_000;

/// Interleaved frames to one channel.
pub fn to_mono(interleaved: &[f32], channels: usize) -> Vec<f32> {
    if channels <= 1 {
        return interleaved.to_vec();
    }
    interleaved.chunks(channels).map(|f| f.iter().sum::<f32>() / f.len() as f32).collect()
}

/// Resamples one channel to `to` Hz: a windowed-sinc low-pass (when going down), then linear
/// interpolation. Plenty for speech recognition.
pub fn resample(input: &[f32], from: u32, to: u32) -> Vec<f32> {
    if from == to || input.is_empty() {
        return input.to_vec();
    }
    let filtered = if to < from {
        let cutoff = 0.45 * to as f32 / from as f32; // fraction of the input rate
        let half = 24i32;
        let taps: Vec<f32> = (-half..=half)
            .map(|n| {
                let x = n as f32;
                let sinc = if n == 0 { 2.0 * cutoff } else { (2.0 * std::f32::consts::PI * cutoff * x).sin() / (std::f32::consts::PI * x) };
                let w = 0.42 + 0.5 * (std::f32::consts::PI * x / half as f32).cos() + 0.08 * (2.0 * std::f32::consts::PI * x / half as f32).cos();
                sinc * w
            })
            .collect();
        let sum: f32 = taps.iter().sum();
        (0..input.len() as i32)
            .map(|i| {
                taps.iter()
                    .enumerate()
                    .map(|(k, t)| {
                        let j = i + k as i32 - half;
                        if j < 0 || j >= input.len() as i32 { 0.0 } else { input[j as usize] * t }
                    })
                    .sum::<f32>()
                    / sum
            })
            .collect::<Vec<f32>>()
    } else {
        input.to_vec()
    };
    let ratio = from as f64 / to as f64;
    let n = ((filtered.len() as f64) / ratio).floor() as usize;
    (0..n)
        .map(|i| {
            let pos = i as f64 * ratio;
            let j = pos.floor() as usize;
            let frac = (pos - j as f64) as f32;
            let a = filtered[j];
            let b = *filtered.get(j + 1).unwrap_or(&a);
            a + (b - a) * frac
        })
        .collect()
}

#[derive(Debug, PartialEq)]
pub enum Heard {
    Speech,
    /// The microphone gave only zeros: macOS (or the OS) is blocking it.
    Blocked,
    Silence,
    TooShort,
}

/// Speech models invent words for silence ("Thank you."), so only audio with enough loud-enough
/// 30 ms frames goes to it. Expects 16 kHz mono.
pub fn check_speech(s: &[f32]) -> Heard {
    if s.len() < (RATE as usize) * 4 / 10 {
        return Heard::TooShort;
    }
    if s.iter().all(|x| *x == 0.0) {
        return Heard::Blocked;
    }
    let frame = (RATE as usize) * 3 / 100;
    let rms: Vec<f32> = s.chunks(frame).map(|c| (c.iter().map(|x| x * x).sum::<f32>() / c.len() as f32).sqrt()).collect();
    let mut sorted = rms.clone();
    sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let floor = sorted[sorted.len() / 10];
    let threshold = (floor * 4.0).max(0.006);
    let loud = rms.iter().filter(|r| **r > threshold).count();
    if loud * frame >= (RATE as usize) * 25 / 100 { Heard::Speech } else { Heard::Silence }
}

/// Tidies what was heard: drops "[BLANK_AUDIO]", "(music)" and the like, joins whitespace.
pub fn clean(text: &str) -> String {
    let mut out = String::new();
    let mut depth = 0i32;
    for ch in text.chars() {
        match ch {
            '[' | '(' => depth += 1,
            ']' | ')' => depth = (depth - 1).max(0),
            _ if depth > 0 => {}
            _ => out.push(ch),
        }
    }
    let joined = out.split_whitespace().collect::<Vec<_>>().join(" ");
    if joined.chars().any(char::is_alphanumeric) { joined } else { String::new() }
}

/// Reads a 16-bit PCM or 32-bit float WAV file to mono samples and their rate (for tests).
pub fn read_wav(bytes: &[u8]) -> anyhow::Result<(Vec<f32>, u32)> {
    anyhow::ensure!(bytes.len() > 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WAVE", "not a WAV file");
    let (mut fmt, mut channels, mut rate, mut bits) = (0u16, 0usize, 0u32, 0u16);
    let mut i = 12;
    while i + 8 <= bytes.len() {
        let id = &bytes[i..i + 4];
        let len = u32::from_le_bytes(bytes[i + 4..i + 8].try_into()?) as usize;
        let body = &bytes[i + 8..(i + 8 + len).min(bytes.len())];
        if id == b"fmt " {
            fmt = u16::from_le_bytes(body[0..2].try_into()?);
            channels = u16::from_le_bytes(body[2..4].try_into()?) as usize;
            rate = u32::from_le_bytes(body[4..8].try_into()?);
            bits = u16::from_le_bytes(body[14..16].try_into()?);
        } else if id == b"data" {
            let interleaved: Vec<f32> = match (fmt, bits) {
                (1, 16) => body.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0).collect(),
                (3, 32) => body.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect(),
                _ => anyhow::bail!("unsupported WAV format {fmt}/{bits}-bit"),
            };
            return Ok((to_mono(&interleaved, channels), rate));
        }
        i += 8 + len + (len & 1);
    }
    anyhow::bail!("no audio in the WAV file")
}

#[cfg(feature = "voice")]
pub use engine::*;

#[cfg(feature = "voice")]
mod engine {
    use super::*;
    use crate::app::App;
    use anyhow::{anyhow, bail};
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use serde_json::json;
    use std::sync::atomic::Ordering;
    use std::sync::{Arc, Mutex, mpsc};

    #[derive(Default)]
    pub struct Voice {
        rec: Mutex<Option<Recording>>,
    }

    struct Recording {
        stop: mpsc::Sender<()>,
        done: mpsc::Receiver<Result<(Vec<f32>, u32), String>>,
        source: String,
        /// Its number: dictation's events say which recording they're about (the app holds one
        /// dictation while the words of the one before are still on their way).
        n: u64,
    }

    static RECORDINGS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

    pub fn status(app: &App) -> serde_json::Value {
        json!({ "available": true, "ready": app.sarvam_may_listen(), "recording": app.voice.rec.lock().unwrap().is_some() })
    }

    /// Why nothing can listen: the online voice wasn't agreed to, no Sarvam key, or Hope's server isn't
    /// there for it yet.
    fn cant_listen(app: &App) -> &'static str {
        if app.voice_asks() {
            return "This computer's own voice is gone from Hope. Settings › Voice turns on the online one.";
        }
        if app.sarvam.via_hope() { "Voice isn't ready yet. Try again in a moment." } else { "Talking to Hope needs a Sarvam key. Add one in Settings › Voice." }
    }

    fn state(app: &App, state: &str, extra: serde_json::Value) {
        let mut v = json!({ "state": state });
        if let (Some(o), Some(e)) = (v.as_object_mut(), extra.as_object()) {
            o.extend(e.clone());
        }
        app.out.event("voice.state", v);
    }

    /// Setup's check: opens the mic for about a second and reports whether any sound reached us.
    /// A mic blocked by the system delivers exact zeros; a quiet room still has a little noise.
    pub fn test(app: &Arc<App>) -> anyhow::Result<serde_json::Value> {
        if app.voice.rec.lock().unwrap().is_some() {
            bail!("the microphone is in use");
        }
        let (stop_tx, stop_rx) = mpsc::channel();
        let (ok_tx, ok_rx) = mpsc::channel();
        let app2 = app.clone();
        let mic = std::thread::Builder::new().name("hope-mic-test".into()).spawn(move || record(&app2, stop_rx, ok_tx))?;
        match ok_rx.recv_timeout(Duration::from_secs(5)) {
            Ok(Ok(())) => {}
            Ok(Err(e)) => bail!(e),
            Err(_) => bail!("the microphone didn't open within 5 s"),
        }
        std::thread::sleep(Duration::from_millis(1200));
        let _ = stop_tx.send(());
        let (samples, _, _) = mic.join().map_err(|_| anyhow!("the microphone check crashed"))?.map_err(|e| anyhow!(e))?;
        let peak = samples.iter().fold(0f32, |m, x| m.max(x.abs()));
        Ok(json!({ "heard": peak > 0.0, "peak": peak, "samples": samples.len() }))
    }

    /// Starts recording. A Sarvam key still being unlocked counts (the app hands the keys over while
    /// the mic already records, sarvam.rs): the first hold after launch records.
    pub fn start(app: &Arc<App>, source: &str) -> anyhow::Result<u64> {
        if !app.sarvam_may_listen() {
            bail!(cant_listen(app));
        }
        let mut rec = app.voice.rec.lock().unwrap();
        if let Some(r) = rec.as_mut() {
            // A hold to talk (or the mic button) takes over a dictation's recording (dictation.rs).
            if crate::dictation::takes_over(&r.source, source) {
                r.source = source.to_string();
            }
            return Ok(r.n);
        }
        let (stop_tx, stop_rx) = mpsc::channel();
        let (done_tx, done_rx) = mpsc::channel();
        let (ok_tx, ok_rx) = mpsc::channel();
        let app2 = app.clone();
        let rt = tokio::runtime::Handle::current();
        std::thread::Builder::new().name("hope-mic".into()).spawn(move || {
            let r = record(&app2, stop_rx, ok_tx);
            let hit_limit = matches!(r, Ok((_, _, true)));
            let _ = done_tx.send(r.map(|(s, rate, _)| (s, rate)));
            if hit_limit {
                let app3 = app2.clone();
                rt.spawn(async move { stop(&app3) });
            }
        })?;
        // Wait until the microphone is open (or failed) so errors reach the caller.
        match ok_rx.recv_timeout(Duration::from_secs(5)) {
            Ok(Ok(())) => {}
            Ok(Err(e)) => bail!(e),
            Err(_) => bail!("the microphone didn't open within 5 s"),
        }
        let n = RECORDINGS.fetch_add(1, Ordering::SeqCst);
        *rec = Some(Recording { stop: stop_tx, done: done_rx, source: source.to_string(), n });
        drop(rec);
        state(app, "listening", json!({ "source": source }));
        Ok(n)
    }

    /// Gets the microphone ready without starting it, once (the desktop app asks at launch, when
    /// the mic is already allowed). The first open after launch took 2.0 and 2.3 s on a Mac
    /// (2026-11-21), longer than a short hold: the start of what was said, or all of it, was lost.
    /// The stream is built and dropped, never started: nothing is heard, no mic light (cpal 0.18
    /// on macOS only initializes the audio unit when building; it starts on `play()`).
    /// macOS only: elsewhere building may already open a capture stream (Linux PipeWire shows its
    /// mic icon for one), and no slow first open was seen there.
    pub fn warm() {
        if !cfg!(target_os = "macos") {
            return;
        }
        static ONCE: std::sync::Once = std::sync::Once::new();
        ONCE.call_once(|| {
            let _ = std::thread::Builder::new().name("hope-mic-ready".into()).spawn(|| {
                let t0 = std::time::Instant::now();
                let r = (|| -> Result<Duration, String> {
                    let device = cpal::default_host().default_input_device().ok_or("no microphone found")?;
                    let config = device.default_input_config().map_err(|e| e.to_string())?;
                    let found = t0.elapsed();
                    let err = |e: cpal::Error| eprintln!("hope-core: microphone: {e}");
                    let stream = match config.sample_format() {
                        cpal::SampleFormat::F32 => device.build_input_stream::<f32, _, _>(config.into(), |_, _| {}, err, None),
                        cpal::SampleFormat::I16 => device.build_input_stream::<i16, _, _>(config.into(), |_, _| {}, err, None),
                        cpal::SampleFormat::I32 => device.build_input_stream::<i32, _, _>(config.into(), |_, _| {}, err, None),
                        other => return Err(format!("unsupported format {other:?}")),
                    }
                    .map_err(|e| e.to_string())?;
                    drop(stream); // never started
                    Ok(found)
                })();
                match r {
                    Ok(found) => eprintln!(
                        "hope-core: microphone: made ready in {} ms (finding it {}, building {}); not started, nothing heard",
                        t0.elapsed().as_millis(),
                        found.as_millis(),
                        (t0.elapsed() - found).as_millis()
                    ),
                    Err(e) => eprintln!("hope-core: microphone: couldn't make it ready ({e})"),
                }
            });
        });
    }

    /// Records until told to stop or MAX_RECORDING. Returns mono samples, their rate, and whether
    /// it stopped at the limit.
    fn record(app: &App, stop: mpsc::Receiver<()>, ok: mpsc::Sender<Result<(), String>>) -> Result<(Vec<f32>, u32, bool), String> {
        let t0 = std::time::Instant::now();
        let mut found = Duration::ZERO;
        let mut built = Duration::ZERO;
        let mut open = || -> Result<(cpal::Stream, Arc<Mutex<Vec<f32>>>, u32), String> {
            let host = cpal::default_host();
            let device = host.default_input_device().ok_or("no microphone found")?;
            let config = device.default_input_config().map_err(|e| format!("microphone: {e}"))?;
            found = t0.elapsed();
            let rate = config.sample_rate();
            let channels = config.channels() as usize;
            let buf = Arc::new(Mutex::new(Vec::<f32>::with_capacity(rate as usize * 10)));
            let err = |e: cpal::Error| eprintln!("hope-core: microphone: {e}");
            let stream = match config.sample_format() {
                cpal::SampleFormat::F32 => {
                    let b = buf.clone();
                    device.build_input_stream::<f32, _, _>(config.into(), move |d, _| b.lock().unwrap().extend(to_mono(d, channels)), err, None)
                }
                cpal::SampleFormat::I16 => {
                    let b = buf.clone();
                    device.build_input_stream::<i16, _, _>(
                        config.into(),
                        move |d, _| {
                            let f: Vec<f32> = d.iter().map(|x| *x as f32 / 32768.0).collect();
                            b.lock().unwrap().extend(to_mono(&f, channels))
                        },
                        err,
                        None,
                    )
                }
                cpal::SampleFormat::I32 => {
                    let b = buf.clone();
                    device.build_input_stream::<i32, _, _>(
                        config.into(),
                        move |d, _| {
                            let f: Vec<f32> = d.iter().map(|x| *x as f32 / 2_147_483_648.0).collect();
                            b.lock().unwrap().extend(to_mono(&f, channels))
                        },
                        err,
                        None,
                    )
                }
                other => return Err(format!("unsupported microphone format {other:?}")),
            }
            .map_err(|e| format!("couldn't open the microphone: {e}"))?;
            built = t0.elapsed();
            stream.play().map_err(|e| format!("couldn't start the microphone: {e}"))?;
            Ok((stream, buf, rate))
        };
        let (stream, buf, rate) = match open() {
            Ok(x) => {
                let _ = ok.send(Ok(()));
                // A slow open loses the start of what's said (the first after launch took ~2 s on a
                // Mac, 2026-11-21): which step it was, in milliseconds.
                let all = t0.elapsed();
                if all.as_millis() >= 300 {
                    eprintln!(
                        "hope-core: microphone: open took {} ms (finding it {}, building {}, starting {})",
                        all.as_millis(),
                        found.as_millis(),
                        (built - found).as_millis(),
                        (all - built).as_millis()
                    );
                }
                x
            }
            Err(e) => {
                let _ = ok.send(Err(e.clone()));
                return Err(e);
            }
        };
        let started = std::time::Instant::now();
        let mut hit_limit = false;
        loop {
            match stop.recv_timeout(Duration::from_millis(70)) {
                Ok(()) | Err(mpsc::RecvTimeoutError::Disconnected) => break,
                Err(mpsc::RecvTimeoutError::Timeout) => {}
            }
            if started.elapsed() >= MAX_RECORDING {
                hit_limit = true;
                break;
            }
            let level = {
                let b = buf.lock().unwrap();
                let tail = &b[b.len().saturating_sub(rate as usize / 14)..];
                if tail.is_empty() { 0.0 } else { (tail.iter().map(|x| x * x).sum::<f32>() / tail.len() as f32).sqrt() }
            };
            app.out.event("voice.level", json!({ "level": (level * 8.0).min(1.0) }));
        }
        drop(stream);
        let samples = std::mem::take(&mut *buf.lock().unwrap());
        Ok((samples, rate, hit_limit))
    }

    /// Takes the recording, unless `only` names a source other than the one recording.
    fn take(app: &App, only: Option<&str>) -> Option<Recording> {
        let mut slot = app.voice.rec.lock().unwrap();
        if only.is_some_and(|s| slot.as_ref().is_some_and(|r| r.source != s)) {
            return None;
        }
        slot.take()
    }

    /// Stops recording and turns it into text (emits `voice.transcript`; a dictation's is typed).
    pub fn stop(app: &Arc<App>) {
        end(app, None)
    }

    /// Stops only a recording `source` started (dictation's keys never end a hold to talk).
    pub fn stop_from(app: &Arc<App>, source: &str) {
        end(app, Some(source))
    }

    fn end(app: &Arc<App>, only: Option<&str>) {
        let Some(rec) = take(app, only) else { return };
        let _ = rec.stop.send(());
        state(app, "transcribing", json!({}));
        let app = app.clone();
        tokio::task::spawn_blocking(move || {
            let result = rec
                .done
                .recv_timeout(Duration::from_secs(10))
                .map_err(|_| "the microphone didn't stop".to_string())
                .and_then(|r| r)
                .and_then(|(samples, rate)| {
                    // The mic stopped when asked; the text waits while the app unlocks the voice keys.
                    let waited = app.sarvam.wait_for_keys(Duration::from_secs(60));
                    if waited.as_millis() >= 300 {
                        eprintln!("hope-core: voice: waited {:.1} s for the voice keys", waited.as_secs_f32());
                    }
                    transcribe(&app, &samples, rate, crate::dictation::words_for(&rec.source)).map_err(|e| e.to_string())
                });
            match result {
                Ok((text, note)) => {
                    // Dictation types what was said where the text cursor is; it never reaches the bar.
                    if rec.source == crate::dictation::SOURCE {
                        crate::dictation::heard(&app, text, note, rec.n);
                    } else {
                        app.out.event("voice.transcript", json!({ "text": text, "note": note, "source": rec.source }));
                    }
                    state(&app, "idle", json!({}));
                }
                Err(e) => state(&app, "error", json!({ "message": e })),
            }
        });
    }

    pub fn cancel(app: &Arc<App>) {
        if let Some(rec) = take(app, None) {
            let _ = rec.stop.send(());
        }
        state(app, "idle", json!({}));
    }

    /// Cancels only a recording `source` started; anything else listening carries on.
    pub fn cancel_from(app: &Arc<App>, source: &str) {
        if let Some(rec) = take(app, Some(source)) {
            let _ = rec.stop.send(());
            state(app, "idle", json!({}));
        }
    }

    /// Returns the text, or "" and a note saying why there's none. `words`: as said, or English (dictation).
    pub fn transcribe(app: &App, samples: &[f32], rate: u32, words: crate::sarvam::Words) -> anyhow::Result<(String, Option<&'static str>)> {
        // Voice comes with Hope's AI in a build with Hope's server (hope_gate.rs): the start just
        // asked, so its answer is what counts here.
        if let Err(r) = app.hope_gate.allows_now(crate::hope_gate::Need::Voice) {
            app.hope_gate.tell(r, "user", None);
            return Ok((String::new(), Some(r.sentence())));
        }
        let audio = resample(samples, rate, RATE);
        match check_speech(&audio) {
            Heard::Speech => {}
            Heard::Blocked => {
                return Ok((String::new(), Some("Hope can't hear the microphone. Allow it in System Settings › Privacy & Security › Microphone.")));
            }
            Heard::Silence => return Ok((String::new(), Some("Didn't hear anything."))),
            Heard::TooShort => return Ok((String::new(), Some("Hold the keys while you talk."))),
        }
        // Only speech gets here: silence and a blocked mic were turned back above, before any upload.
        // (No key: the keychain said no while you talked.)
        if !app.sarvam_on() {
            bail!(cant_listen(app));
        }
        let t0 = std::time::Instant::now();
        let (text, lang) = match app.sarvam.transcribe(&audio, words) {
            Ok(heard) => heard,
            // Refused by Hope's server (no credits, no plan, signed out): its own words say why.
            Err(e) if crate::hope_voice::is_refusal(&e) => return Ok((String::new(), Some(refusal_note(&e)))),
            Err(e) => return Err(e),
        };
        // Numbers only, never words.
        eprintln!("hope-core: sarvam: {:.1} s of {lang} speech in {:.1} s", audio.len() as f32 / RATE as f32, t0.elapsed().as_secs_f32());
        crate::speak_stream::hint(app);
        let text = clean(&text);
        let note = if text.is_empty() { Some("Didn't catch that.") } else { None };
        Ok((text, note))
    }

    /// The note for a refusal from Hope's server: its own words. Notes live for the run, so each
    /// different sentence is kept once (the server has a handful).
    fn refusal_note(e: &anyhow::Error) -> &'static str {
        static SAID: Mutex<Vec<&'static str>> = Mutex::new(Vec::new());
        let text = e.to_string();
        let mut said = SAID.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(s) = said.iter().find(|s| **s == text) {
            return s;
        }
        let s: &'static str = Box::leak(text.into_boxed_str());
        if said.len() < 32 {
            said.push(s);
        }
        s
    }

}

#[cfg(not(feature = "voice"))]
mod engine_off {
    use crate::app::App;
    use std::sync::Arc;
    #[derive(Default)]
    pub struct Voice;
    /// No microphone in this build, but answers can still be read aloud by Sarvam.
    pub fn status(app: &App) -> serde_json::Value {
        serde_json::json!({ "available": false, "ready": app.sarvam_on() })
    }
    pub fn transcribe(_: &App, _: &[f32], _: u32, _: crate::sarvam::Words) -> anyhow::Result<(String, Option<&'static str>)> {
        anyhow::bail!("this build of Hope has no voice")
    }
    pub fn start(_: &Arc<App>, _: &str) -> anyhow::Result<u64> {
        anyhow::bail!("this build of Hope has no voice")
    }
    pub fn test(_: &Arc<App>) -> anyhow::Result<serde_json::Value> {
        anyhow::bail!("this build of Hope has no voice")
    }
    pub fn stop(_: &Arc<App>) {}
    pub fn warm() {}
    pub fn cancel(_: &Arc<App>) {}
    pub fn stop_from(_: &Arc<App>, _: &str) {}
    pub fn cancel_from(_: &Arc<App>, _: &str) {}
}
#[cfg(not(feature = "voice"))]
pub use engine_off::*;

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(rate: u32, secs: f32, hz: f32, amp: f32) -> Vec<f32> {
        (0..(rate as f32 * secs) as usize).map(|i| amp * (2.0 * std::f32::consts::PI * hz * i as f32 / rate as f32).sin()).collect()
    }

    #[cfg(feature = "voice")]
    fn an_app(name: &str) -> (std::sync::Arc<crate::app::App>, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("hope-{name}-{}", crate::app::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = crate::store::Store::open(&dir.join("t.db")).unwrap();
        (std::sync::Arc::new(crate::app::App::new(crate::protocol::Out::start(), store, dir.clone())), dir)
    }

    #[cfg(feature = "voice")]
    #[tokio::test]
    async fn without_a_key_talking_says_so_and_nothing_is_downloaded() {
        let (app, dir) = an_app("no-key");
        let e = start(&app, "button").unwrap_err().to_string();
        assert_eq!(e, "Talking to Hope needs a Sarvam key. Add one in Settings › Voice.");
        // The same for a recording whose key never came (the keychain said no).
        let speech: Vec<f32> = tone(RATE, 0.5, 220.0, 0.002).into_iter().chain(tone(RATE, 1.0, 220.0, 0.3)).collect();
        let a = app.clone();
        let heard = tokio::task::spawn_blocking(move || transcribe(&a, &speech, RATE, crate::sarvam::Words::AsSaid)).await.unwrap();
        assert_eq!(heard.unwrap_err().to_string(), e);
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        assert!(!dir.join("models").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(feature = "voice")]
    #[tokio::test]
    async fn a_key_on_its_way_counts() {
        let (app, dir) = an_app("listens");
        assert!(!app.sarvam_may_listen());
        app.sarvam.keys_coming(true);
        assert!(app.sarvam_may_listen(), "a key being unlocked: record now");
        app.sarvam.keys_coming(false);
        assert!(!app.sarvam_may_listen(), "the keychain said no");
        app.sarvam.set_key(Some("sk_test_key".into())).unwrap();
        assert!(app.sarvam_may_listen() && app.sarvam_on());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// "This computer" picked in an older Hope promised that nothing said leaves it. That voice is
    /// gone, so there's none until the user agrees to the online one: saved keys change nothing.
    #[cfg(feature = "voice")]
    #[tokio::test]
    async fn an_old_pick_of_this_computers_voice_sends_nothing_until_the_user_agrees() {
        use crate::protocol::handle;
        let (app, dir) = an_app("local-pick");
        app.db(|d| d.set_setting("pref.voice.engine", "local")).unwrap();
        app.sarvam.set_key(Some("sk_test_key".into())).unwrap();
        app.deepgram.set_key(Some("dg_test_key_0123456789".into())).unwrap();
        app.sarvam.keys_coming(true);
        let asks = |v: &serde_json::Value| v["prefs"]["voice.asks"].clone();
        assert_eq!(asks(&app.settings_json()), "1", "Settings offers to turn it on");
        assert!(!app.sarvam_on() && !app.sarvam_may_listen() && !app.deepgram_on());

        // Talking, the mic button and dictation; then a recording that got that far.
        let off = "This computer's own voice is gone from Hope. Settings › Voice turns on the online one.";
        for source in ["chord", "button", "dictation"] {
            assert_eq!(start(&app, source).unwrap_err().to_string(), off, "{source}");
        }
        let speech: Vec<f32> = tone(RATE, 0.5, 220.0, 0.002).into_iter().chain(tone(RATE, 1.0, 220.0, 0.3)).collect();
        let a = app.clone();
        let heard = tokio::task::spawn_blocking(move || transcribe(&a, &speech, RATE, crate::sarvam::Words::AsSaid)).await.unwrap();
        assert_eq!(heard.unwrap_err().to_string(), off, "turned back before any upload");
        // Reading aloud: whole sentences and streamed.
        for (method, p) in [("voice.say", serde_json::json!({ "text": "Hi" })), ("voice.streamOpen", serde_json::json!({})), ("voice.streamSay", serde_json::json!({ "stream": "x", "text": "Hi" }))] {
            assert!(handle(&app, method, &p).await.unwrap_err().to_string().contains("off"), "{method}");
        }
        // Saving a key again isn't a yes to sending speech, and the old choice can't be made again.
        app.sarvam.set_key(Some("sk_other_key".into())).unwrap();
        assert!(!app.sarvam_on());
        assert!(app.set_pref("voice.engine", "sarvam").is_err());

        // The user's yes, in Settings: on from then on.
        assert!(asks(&handle(&app, "voice.agree", &serde_json::json!({})).await.unwrap()).is_null());
        assert!(app.sarvam_on() && app.sarvam_may_listen() && app.deepgram_on());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Settings that can't be read may hold that pick: nothing is sent.
    #[cfg(feature = "voice")]
    #[tokio::test]
    async fn voice_is_off_while_the_settings_cant_be_read() {
        let (app, dir) = an_app("unreadable");
        app.sarvam.set_key(Some("sk_test_key".into())).unwrap();
        assert!(app.sarvam_on());
        rusqlite::Connection::open(dir.join("t.db")).unwrap().execute_batch("drop table settings").unwrap();
        assert!(app.db(|d| d.get_setting("x")).is_err());
        assert!(!app.sarvam_on() && !app.sarvam_may_listen() && !app.deepgram_on());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Everyone else hears no question: nothing picked, or the online voice picked.
    #[cfg(feature = "voice")]
    #[tokio::test]
    async fn without_that_old_pick_voice_works_as_before() {
        for old in [None, Some("sarvam")] {
            let (app, dir) = an_app("no-local-pick");
            if let Some(v) = old {
                app.db(|d| d.set_setting("pref.voice.engine", v)).unwrap();
            }
            app.sarvam.set_key(Some("sk_test_key".into())).unwrap();
            assert!(app.sarvam_on() && app.sarvam_may_listen(), "{old:?}");
            assert!(app.settings_json()["prefs"]["voice.asks"].is_null(), "{old:?}");
            let _ = std::fs::remove_dir_all(&dir);
        }
    }

    #[test]
    fn resample_keeps_length_and_pitch() {
        for from in [48_000, 44_100, 16_000, 8_000] {
            let out = resample(&tone(from, 1.0, 440.0, 0.5), from, RATE);
            assert!((out.len() as i64 - RATE as i64).abs() <= 2, "{from}: {}", out.len());
            // zero crossings of a 440 Hz tone over 1 s ≈ 880
            let zc = out.windows(2).filter(|w| (w[0] < 0.0) != (w[1] < 0.0)).count();
            assert!((870..=890).contains(&zc), "{from}: {zc} crossings");
        }
    }

    #[test]
    fn resample_removes_tones_above_8khz() {
        let out = resample(&tone(48_000, 0.5, 11_000.0, 0.5), 48_000, RATE);
        let peak = out[400..out.len() - 400].iter().fold(0f32, |m, x| m.max(x.abs()));
        assert!(peak < 0.05, "aliased peak {peak}");
    }

    #[test]
    fn mono_mix() {
        assert_eq!(to_mono(&[1.0, 0.0, 0.5, 0.5], 2), vec![0.5, 0.5]);
    }

    #[test]
    fn silence_and_blocked_mic_are_not_speech() {
        assert_eq!(check_speech(&vec![0.0; RATE as usize * 2]), Heard::Blocked);
        let hiss: Vec<f32> = (0..RATE as usize * 2).map(|i| 0.002 * ((i * 7919 % 1000) as f32 / 500.0 - 1.0)).collect();
        assert_eq!(check_speech(&hiss), Heard::Silence);
        assert_eq!(check_speech(&tone(RATE, 0.2, 200.0, 0.3)), Heard::TooShort);
        let mut talk = hiss.clone();
        talk.extend(tone(RATE, 0.8, 220.0, 0.2));
        assert_eq!(check_speech(&talk), Heard::Speech);
    }

    #[test]
    fn clean_drops_annotations() {
        assert_eq!(clean(" [BLANK_AUDIO] "), "");
        assert_eq!(clean("(music)"), "");
        assert_eq!(clean(" Open my   Downloads folder. [typing]"), "Open my Downloads folder.");
        assert_eq!(clean(" ..."), "");
    }
}
