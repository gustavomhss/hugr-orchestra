//! Bounded scratch trace on the calling host thread and the supervisor owner thread.

use std::cell::RefCell;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::PathBuf;
use std::time::Instant;

const SAMPLES: usize = 48;
const MAX_MARKS: usize = 2048;

struct Tape {
    origin: Instant,
    dir: PathBuf,
    rows: Vec<(&'static str, u128, u64, u32)>,
    completed: usize,
}

thread_local! {
    static TAPE: RefCell<Option<Tape>> = RefCell::new(open());
}

fn open() -> Option<Tape> {
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true") {
        return None;
    }
    let dir = PathBuf::from(std::env::var_os("HUGR_OMNI_WIN_PID_TRACE")?);
    if !dir.is_absolute() {
        return None;
    }
    Some(Tape {
        origin: Instant::now(),
        dir,
        rows: Vec::with_capacity(MAX_MARKS),
        completed: 0,
    })
}

pub(crate) fn mark(phase: &'static str, req: u64, value: u32) {
    TAPE.with_borrow_mut(|slot| {
        if let Some(tape) = slot.as_mut()
            && tape.rows.len() < MAX_MARKS
        {
            tape.rows.push((phase, tape.origin.elapsed().as_nanos(), req, value));
            tape.completed += usize::from(phase == "host_ready");
        }
    });
}

pub(crate) fn finish(role: &str) {
    TAPE.with_borrow_mut(|slot| {
        if role == "host" && slot.as_ref().is_some_and(|tape| tape.completed < SAMPLES) {
            return;
        }
        if let Some(tape) = slot.take() {
            // The hosted driver requires the files and verifies the paired markers.
            let _ = write(tape, role);
        }
    });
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
