//! Bounded diagnostic capture at the existing Node REPL terminal-reader and writer boundary.

use std::fmt::Write as _;
use std::io::Write as _;
use std::path::PathBuf;
use std::time::Instant;

use serde_json::{Value, json};

const MAX_BYTES: usize = 128 * 1024;
const MAX_EVENTS: usize = 1024;

pub(super) struct Trace {
    output: PathBuf,
    started: Instant,
    events: Vec<Value>,
    bytes: usize,
    truncated: bool,
}

impl Trace {
    pub(super) fn new(output: PathBuf) -> Self {
        Self { output, started: Instant::now(), events: Vec::new(), bytes: 0, truncated: false }
    }

    pub(super) fn event(&mut self, kind: &str, data: Value) {
        if self.events.len() == MAX_EVENTS {
            self.truncated = true;
            return;
        }
        self.events.push(json!({
            "kind": kind,
            "elapsedMs": self.started.elapsed().as_secs_f64() * 1000.0,
            "data": data,
        }));
    }

    pub(super) fn bytes(&mut self, kind: &str, bytes: &[u8], lost: u64) {
        if bytes.len() > MAX_BYTES - self.bytes || self.events.len() == MAX_EVENTS {
            self.truncated = true;
            return;
        }
        self.bytes += bytes.len();
        let mut hex = String::with_capacity(2 * bytes.len());
        for byte in bytes {
            let _ = write!(hex, "{byte:02x}");
        }
        self.event(kind, json!({"hex": hex, "len": bytes.len(), "lostBefore": lost}));
    }
}

impl Drop for Trace {
    fn drop(&mut self) {
        let Ok(runtime) = tokio::runtime::Handle::try_current() else {
            return;
        };
        let output = self.output.clone();
        let events = std::mem::take(&mut self.events);
        let truncated = self.truncated;
        // The ordinary runner's existing shutdown bounds apply. No file I/O occurs in the dialogue.
        drop(runtime.spawn_blocking(move || {
            let result = std::fs::File::create_new(&output).and_then(|mut file| {
                writeln!(file, "{:#}", json!({
                    "qualifying": false,
                    "outputEncoding": "UTF-8 of the original text-mode QA output",
                    "truncated": truncated,
                    "events": events,
                }))
            });
            if let Err(error) = result {
                eprintln!("Node REPL diagnostic trace {}: {error}", output.display());
            }
        }));
    }
}
