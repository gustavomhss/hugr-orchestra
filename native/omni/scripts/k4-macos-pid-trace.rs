//! Scratch-only timing points for a single sequential macOS fixture client.

use std::cell::RefCell;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::PathBuf;

const SAMPLES: usize = 48;
const ROWS: usize = 4096;

struct Row {
    phase: &'static str,
    nanos: u128,
    req: u64,
    value: u32,
}

struct Tape {
    rows: Vec<Row>,
    dir: PathBuf,
    completed: usize,
}

thread_local! {
    static TAPE: RefCell<Option<Tape>> = RefCell::new(open());
}

fn open() -> Option<Tape> {
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true") {
        return None;
    }
    let dir = std::env::var_os("HUGR_OMNI_MAC_PID_TRACE").filter(|value| !value.is_empty())?;
    Some(Tape {
        rows: Vec::with_capacity(ROWS),
        dir: dir.into(),
        completed: 0,
    })
}

pub(crate) fn mark(phase: &'static str, req: u64, value: u32) {
    TAPE.with_borrow_mut(|tape| {
        let Some(tape) = tape.as_mut() else { return };
        if tape.rows.len() == ROWS {
            return;
        }
        let mut now = libc::timespec { tv_sec: 0, tv_nsec: 0 };
        // SAFETY: `now` is writable. Uptime is monotonic and shared across these processes.
        if unsafe { libc::clock_gettime(libc::CLOCK_UPTIME_RAW, &raw mut now) } == 0 {
            let nanos =
                u128::from(now.tv_sec.cast_unsigned()) * 1_000_000_000 + u128::from(now.tv_nsec.cast_unsigned());
            tape.rows.push(Row { phase, nanos, req, value });
        }
        tape.completed += usize::from(phase == "host_ready");
    });
}

pub(crate) fn finish(role: &str) {
    TAPE.with_borrow_mut(|slot| {
        if role == "host" && slot.as_ref().is_some_and(|tape| tape.completed < SAMPLES) {
            return;
        }
        let Some(tape) = slot.take() else { return };
        // The hosted diagnostic validates the saved rows after each process completes.
        let _ = write(tape, role);
    });
}

fn write(tape: Tape, role: &str) -> std::io::Result<()> {
    let pid = std::process::id();
    let file = File::create_new(tape.dir.join(format!("{role}-{pid}.tsv")))?;
    let mut writer = BufWriter::new(file);
    writeln!(writer, "pid\tphase\tnanos\trequest\tvalue")?;
    for row in tape.rows {
        writeln!(writer, "{pid}\t{}\t{}\t{}\t{}", row.phase, row.nanos, row.req, row.value)?;
    }
    writer.flush()
}
