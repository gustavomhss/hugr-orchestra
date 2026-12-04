//! Bounded scratch trace with one clock origin per process and local buffers for each participant.

use std::cell::RefCell;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::Instant;

const SAMPLES: usize = 48;
const MAX_MARKS: usize = 2048;
pub(crate) const SPAWNED: u8 = 0x82;

static ORIGIN: OnceLock<Instant> = OnceLock::new();

pub(crate) struct Tape {
    origin: Instant,
    dir: PathBuf,
    rows: Vec<(&'static str, u128, u64, u32)>,
    completed: usize,
}

thread_local! {
    static TAPE: RefCell<Option<Tape>> = RefCell::new(Tape::open());
}

impl Tape {
    pub(crate) fn open() -> Option<Self> {
        if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true") {
            return None;
        }
        let dir = PathBuf::from(std::env::var_os("HUGR_OMNI_WIN_PID_TRACE")?);
        if !dir.is_absolute() {
            return None;
        }
        Some(Self {
            origin: *ORIGIN.get_or_init(Instant::now),
            dir,
            rows: Vec::with_capacity(MAX_MARKS),
            completed: 0,
        })
    }

    pub(crate) fn stamp(&self) -> u128 {
        self.origin.elapsed().as_nanos()
    }

    pub(crate) fn mark_at(&mut self, phase: &'static str, req: u64, value: u32, nanos: u128) {
        if self.rows.len() < MAX_MARKS && self.completed < SAMPLES {
            self.rows.push((phase, nanos, req, value));
            self.completed += usize::from(matches!(
                phase, "host_ready" | "host_deliver_begin" | "sup_inbox_enqueued" | "sup_write_end"
            ));
        }
    }

    pub(crate) fn mark(&mut self, phase: &'static str, req: u64, value: u32) {
        self.mark_at(phase, req, value, self.stamp());
    }
}

pub(crate) fn stamp() -> Option<u128> {
    TAPE.with_borrow(|slot| slot.as_ref().map(Tape::stamp))
}

pub(crate) fn mark_at(phase: &'static str, req: u64, value: u32, nanos: u128) {
    TAPE.with_borrow_mut(|slot| {
        if let Some(tape) = slot.as_mut() {
            tape.mark_at(phase, req, value, nanos);
        }
    });
}

pub(crate) fn mark(phase: &'static str, req: u64, value: u32) {
    TAPE.with_borrow_mut(|slot| {
        if let Some(tape) = slot.as_mut() {
            tape.mark(phase, req, value);
        }
    });
}

pub(crate) fn finish_tape(slot: &mut Option<Tape>, role: &str) {
    if role != "supervisor" && slot.as_ref().is_some_and(|tape| tape.completed < SAMPLES) {
        return;
    }
    if let Some(tape) = slot.take() {
        // The hosted driver requires the files and verifies the paired markers.
        let _ = write(tape, role);
    }
}

pub(crate) fn finish(role: &str) {
    TAPE.with_borrow_mut(|slot| finish_tape(slot, role));
}

/// Request IDs of one message kind in a batch of already encoded protocol frames.
pub(crate) fn frame_requests(mut bytes: &[u8], kind: u8) -> impl Iterator<Item = u64> + '_ {
    std::iter::from_fn(move || loop {
        let len = usize::try_from(u32::from_le_bytes(bytes.get(..4)?.try_into().ok()?)).ok()?;
        let (frame, rest) = bytes.get(4..)?.split_at_checked(len)?;
        bytes = rest;
        if frame.first() == Some(&kind) {
            return Some(u64::from_le_bytes(frame.get(1..9)?.try_into().ok()?));
        }
    })
}

fn write(tape: Tape, role: &str) -> std::io::Result<()> {
    let pid = std::process::id();
    let file = File::create_new(tape.dir.join(format!("{role}-{pid}.tsv")))?;
    let mut output = BufWriter::new(file);
    writeln!(output, "pid\tphase\tnanos\trequest\tvalue")?;
    for (phase, nanos, req, value) in tape.rows {
        writeln!(output, "{pid}\t{phase}\t{nanos}\t{req}\t{value}")?;
    }
    output.flush()
}
