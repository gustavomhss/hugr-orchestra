//! Scratch-only timing points for a single sequential macOS fixture client.

use std::cell::RefCell;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

const SAMPLES: usize = 78; // 30 warmup + 48 observations
const ROWS: usize = 8192;
static ENABLED: OnceLock<bool> = OnceLock::new();
static REPLIES: Mutex<Vec<Row>> = Mutex::new(Vec::new());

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

fn enabled() -> bool {
    *ENABLED.get_or_init(|| {
        std::env::var("GITHUB_ACTIONS").as_deref() == Ok("true")
            && std::env::var_os("HUGR_OMNI_MAC_PID_TRACE").is_some_and(|value| !value.is_empty())
    })
}

fn open() -> Option<Tape> {
    if !enabled() {
        return None;
    }
    let dir = std::env::var_os("HUGR_OMNI_MAC_PID_TRACE").filter(|value| !value.is_empty())?;
    Some(Tape {
        rows: Vec::with_capacity(ROWS),
        dir: dir.into(),
        completed: 0,
    })
}

pub(crate) fn clock_ns() -> Option<u128> {
    let mut now = libc::timespec { tv_sec: 0, tv_nsec: 0 };
    // SAFETY: `now` is writable. Uptime is monotonic and shared across these processes.
    if unsafe { libc::clock_gettime(libc::CLOCK_UPTIME_RAW, &raw mut now) } != 0 {
        return None;
    }
    Some(u128::from(now.tv_sec.cast_unsigned()) * 1_000_000_000 + u128::from(now.tv_nsec.cast_unsigned()))
}

fn row(phase: &'static str, req: u64, value: u32) -> Option<Row> {
    let nanos = clock_ns()?;
    Some(Row { phase, nanos, req, value })
}

pub(crate) fn mark(phase: &'static str, req: u64, value: u32) {
    // The channel reader runs on a different thread from the blocking caller.
    if phase == "host_accept" {
        if enabled()
            && let Some(row) = row(phase, req, value)
            && let Ok(mut replies) = REPLIES.lock()
            && replies.len() < SAMPLES
        {
            replies.push(row);
        }
        return;
    }
    TAPE.with_borrow_mut(|tape| {
        let Some(tape) = tape.as_mut() else { return };
        if tape.rows.len() == ROWS {
            return;
        }
        if let Some(row) = row(phase, req, value) {
            tape.rows.push(row);
        }
        tape.completed += usize::from(phase == "host_ready");
    });
}

pub(crate) fn finish(role: &str) {
    TAPE.with_borrow_mut(|slot| {
        if role == "host" && slot.as_ref().is_some_and(|tape| tape.completed < SAMPLES) {
            return;
        }
        let Some(mut tape) = slot.take() else { return };
        if role == "host"
            && let Ok(mut replies) = REPLIES.lock()
        {
            tape.rows.append(&mut replies);
            tape.rows.sort_by_key(|row| row.nanos);
        }
        // The hosted diagnostic validates the saved rows after each process completes.
        let _ = write(tape, role);
    });
}

fn write(tape: Tape, role: &str) -> std::io::Result<()> {
    let pid = std::process::id();
    let final_path = tape.dir.join(format!("{role}-{pid}.tsv"));
    let temporary = final_path.with_extension("tmp");
    let file = File::create_new(&temporary)?;
    let mut writer = BufWriter::new(file);
    writeln!(writer, "pid\tphase\tnanos\trequest\tvalue")?;
    for row in tape.rows {
        writeln!(writer, "{pid}\t{}\t{}\t{}\t{}", row.phase, row.nanos, row.req, row.value)?;
    }
    writer.flush()?;
    drop(writer);
    std::fs::rename(temporary, final_path)
}
