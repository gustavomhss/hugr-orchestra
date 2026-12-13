//! Diagnostic only. Correlate the host and its supervisor on the same CI machine.
//! Timings stay in memory until the last sample. No command or environment contents are logged.

use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

type Row = (u128, &'static str, u64, u32);

static TRACE: OnceLock<Option<Trace>> = OnceLock::new();

struct Trace {
    clock: Instant,
    epoch: u128,
    dir: PathBuf,
    rows: Mutex<Vec<Row>>,
}

fn open() -> Option<Trace> {
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true") {
        return None;
    }
    let dir = PathBuf::from(std::env::var_os("OMNI_PHASE_DIR")?);
    if !dir.is_absolute() {
        return None;
    }
    // Estimate the shared clock epoch from the shortest bracket; use monotonic deltas thereafter.
    let (_, clock, epoch) = (0..16).filter_map(|_| {
        let before = Instant::now();
        let wall = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_nanos();
        let span = before.elapsed();
        Some((span, before + span / 2, wall))
    }).min_by_key(|s| s.0)?;
    Some(Trace { clock, epoch, dir, rows: Mutex::new(Vec::with_capacity(16384)) })
}

pub(crate) fn mark(phase: &'static str, req: u64, value: u32) {
    let Some(tape) = TRACE.get_or_init(open) else { return };
    let stamp = tape.epoch + tape.clock.elapsed().as_nanos();
    if let Ok(mut rows) = tape.rows.lock()
        && rows.len() < 16384
    {
        rows.push((stamp, phase, req, value));
    }
}

pub(crate) fn finish(role: &str) {
    use std::sync::atomic::{AtomicUsize, Ordering};
    static COUNT: AtomicUsize = AtomicUsize::new(0);
    if COUNT.fetch_add(1, Ordering::Relaxed) + 1 == 112 {
        let _ = save(role);
    }
}

fn save(role: &str) -> std::io::Result<()> {
    let Some(Some(tape)) = TRACE.get() else { return Ok(()) };
    let path = tape.dir.join(format!("{role}-{}.tsv", std::process::id()));
    let temp = path.with_extension("tmp");
    let mut dest = BufWriter::new(File::create_new(&temp)?);
    let mut rows = tape.rows.lock().map_err(|_| std::io::Error::other("trace lock"))?;
    rows.sort_by_key(|row| row.0);
    writeln!(dest, "nanos\tphase\trequest\tvalue")?;
    for (ns, phase, req, value) in rows.iter() {
        writeln!(dest, "{ns}\t{phase}\t{req}\t{value}")?;
    }
    dest.flush()?;
    drop(dest);
    std::fs::rename(temp, path)
}

pub(crate) fn mode() -> u8 {
    static MODE: OnceLock<u8> = OnceLock::new();
    *MODE.get_or_init(|| match std::env::var("OMNI_COMPARE").as_deref() {
        Ok("send") => 1, Ok("batch") => 2, _ => 0
    })
}
