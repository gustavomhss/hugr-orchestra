//! Scratch-only raw capture for the single native Windows ARM64 PowerShell task.

use std::fmt::Write;
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::Instant;

const BYTE_LIMIT: usize = 16 * 1024;
const EVENT_LIMIT: usize = 128;

static TRACE: OnceLock<Option<Mutex<Trace>>> = OnceLock::new();

fn state() -> Option<&'static Mutex<Trace>> {
    TRACE
        .get_or_init(|| {
            let requested = cfg!(all(windows, target_arch = "aarch64"))
                && std::env::var("GITHUB_ACTIONS").as_deref() == Ok("true")
                && std::env::var("RUNNER_ARCH").as_deref() == Ok("ARM64")
                && std::env::var("HUGR_QA_POWERSHELL_DIAGNOSTIC").as_deref() == Ok("1");
            requested.then(|| Mutex::new(Trace::new()))
        })
        .as_ref()
}

fn lock() -> Option<MutexGuard<'static, Trace>> {
    state()?.lock().ok()
}

pub fn enabled() -> bool {
    state().is_some()
}

pub fn record(kind: &str, bytes: &[u8], lost_before: u64) {
    if let Some(mut trace) = lock() {
        trace.record(kind, bytes, lost_before);
    }
}

pub fn read(bytes: &[u8], lost_before: u64) -> String {
    let Some(mut trace) = lock() else {
        return String::from_utf8_lossy(bytes).into_owned();
    };
    trace.record("output", bytes, lost_before);
    trace.decode(bytes, lost_before > 0)
}

pub fn finish() -> Option<String> {
    let mut trace = lock()?;
    if !trace.ended {
        trace.ended = true;
        trace.record("eof", &[], 0);
    }
    (!trace.tail.is_empty()).then(|| {
        trace.tail.clear();
        char::REPLACEMENT_CHARACTER.to_string()
    })
}

struct Trace {
    start: Instant,
    bytes: usize,
    events: usize,
    truncated: bool,
    ended: bool,
    tail: Vec<u8>,
}

impl Trace {
    fn new() -> Self {
        Self {
            start: Instant::now(),
            bytes: 0,
            events: 0,
            truncated: false,
            ended: false,
            tail: Vec::new(),
        }
    }

    fn record(&mut self, kind: &str, bytes: &[u8], lost_before: u64) {
        if self.truncated {
            return;
        }
        let keep = bytes.len().min(BYTE_LIMIT - self.bytes);
        self.truncated = keep < bytes.len() || self.events == EVENT_LIMIT;
        let mut hex = String::with_capacity(keep * 2);
        if self.events < EVENT_LIMIT {
            for byte in &bytes[..keep] {
                let _ = write!(hex, "{byte:02x}");
            }
            self.bytes += keep;
        }
        let event = serde_json::json!({
            "kind": kind, "ms": self.start.elapsed().as_millis() as u64, "hex": hex,
            "size": bytes.len(), "lostBefore": lost_before, "truncated": self.truncated,
        });
        eprintln!("OMNI_QA_POWERSHELL_TRACE {event}");
        self.events += 1;
    }

    fn decode(&mut self, bytes: &[u8], gap: bool) -> String {
        let mut text = String::new();
        if gap && !self.tail.is_empty() {
            self.tail.clear();
            text.push(char::REPLACEMENT_CHARACTER);
        }
        let mut combined = std::mem::take(&mut self.tail);
        combined.extend_from_slice(bytes);
        let mut remaining = combined.as_slice();
        loop {
            match std::str::from_utf8(remaining) {
                Ok(valid) => {
                    text.push_str(valid);
                    break;
                }
                Err(error) => {
                    let (valid, rest) = remaining.split_at(error.valid_up_to());
                    text.push_str(std::str::from_utf8(valid).unwrap_or_default());
                    if let Some(invalid) = error.error_len() {
                        text.push(char::REPLACEMENT_CHARACTER);
                        remaining = &rest[invalid..];
                    } else {
                        self.tail.extend_from_slice(rest);
                        break;
                    }
                }
            }
        }
        text
    }
}
