//! Hosted native spawn timing diagnostic with no release verdict.
use std::env;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{self, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, mpsc};
use std::thread;
use std::time::{Duration, Instant};
use serde::Serialize;
const WARMUP_PAIRS: usize = 16;
const MEASURED_PAIRS: usize = 96;
const WAIT_LIMIT: Duration = Duration::from_secs(10);
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Pair {
    omni_child: String,
    std_child: String,
    omni_pid_ns: u64,
    std_pid_ns: u64,
    omni_round_trip_ns: u64,
    std_round_trip_ns: u64,
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    if !cfg!(any(windows, target_os = "macos")) || env::var("GITHUB_ACTIONS").as_deref() != Ok("true") {
        return Err(io::Error::other("This diagnostic requires a hosted Windows or macOS runner").into());
    }
    let args: Vec<_> = env::args_os().skip(1).collect();
    let [fixture] = args.as_slice() else {
        return Err(io::Error::other("Expected the absolute fixture path").into());
    };
    let fixture = PathBuf::from(fixture);
    let supervisor = env::var_os("HUGR_OMNI_SUPERVISOR").map(PathBuf::from);
    if !fixture.is_absolute()
        || !fixture.is_file()
        || !supervisor.is_some_and(|path| path.is_absolute() && path.is_file())
    {
        return Err(io::Error::other("Expected an absolute fixture and HUGR_OMNI_SUPERVISOR").into());
    }
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .enable_all()
        .build()?;
    let origin = Instant::now();
    let progress = Arc::new(AtomicU64::new(0));
    let clock = Arc::clone(&progress);
    let (_finished, done) = mpsc::channel::<()>();
    // A watchdog bounds the stdlib's blocking wait without adding a polling
    // loop or an extra thread wakeup to each measured spawn.
    thread::Builder::new()
        .name("omni-pid-watchdog".into())
        .spawn(move || {
            while let Err(mpsc::RecvTimeoutError::Timeout) = done.recv_timeout(Duration::from_millis(100)) {
                let elapsed = origin.elapsed();
                let last_spawn = Duration::from_nanos(clock.load(Ordering::Relaxed));
                if elapsed.saturating_sub(last_spawn) >= WAIT_LIMIT {
                    eprintln!("Native spawn diagnostic exceeded the per-child deadline");
                    process::exit(1);
                }
            }
        })?;
    let omni = || {
        progress.store(elapsed_ns(origin)?, Ordering::Relaxed);
        runtime.block_on(omni_once(&fixture))
    };
    let standard = || {
        progress.store(elapsed_ns(origin)?, Ordering::Relaxed);
        std_once(&fixture)
    };
    let mut samples = Vec::with_capacity(MEASURED_PAIRS);
    for pair in 0..WARMUP_PAIRS + MEASURED_PAIRS {
        let (omni_result, std_result) = if pair % 2 == 0 {
            (omni()?, standard()?)
        } else {
            let std_result = standard()?;
            (omni()?, std_result)
        };
        if pair >= WARMUP_PAIRS {
            samples.push(Pair {
                omni_child: omni_result.2,
                std_child: std_result.2,
                omni_pid_ns: omni_result.0,
                std_pid_ns: std_result.0,
                omni_round_trip_ns: omni_result.1,
                std_round_trip_ns: std_result.1,
            });
        }
    }
    println!(
        "{}",
        serde_json::json!({
            "qualifying": false,
            "language": "rust",
            "warmupPairs": WARMUP_PAIRS,
            "samples": samples,
        })
    );
    Ok(())
}
fn elapsed_ns(start: Instant) -> io::Result<u64> {
    u64::try_from(start.elapsed().as_nanos()).map_err(io::Error::other)
}
async fn omni_once(fixture: &Path) -> io::Result<(u64, u64, String)> {
    let start = Instant::now();
    let child = hugr_omni::Command::new(fixture)
        .arg("exit=0")
        .spawn()
        .map_err(io::Error::other)?;
    let pid = elapsed_ns(start)?;
    let status = tokio::time::timeout(WAIT_LIMIT, child.wait()).await?.map_err(io::Error::other)?;
    let round_trip = elapsed_ns(start)?;
    if !status.success() {
        return Err(io::Error::other(format!("Omni fixture exited unsuccessfully: {status:?}")));
    }
    let mut marker = String::new();
    if env::var_os("OMNI_MARKED").is_some() {
        let mut stream = child.output().map_err(io::Error::other)?;
        while let Some(piece) = tokio::time::timeout(WAIT_LIMIT,stream.next()).await? {
            marker.push_str(&piece.map_err(io::Error::other)?.data.to_string());
        }
    }
    Ok((pid, round_trip, marker))
}
fn std_once(fixture: &Path) -> io::Result<(u64, u64, String)> {
    let start = Instant::now();
    let mut child = process::Command::new(fixture)
        .arg("exit=0")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    let pid = elapsed_ns(start)?;
    let status = child.wait()?;
    let round_trip = elapsed_ns(start)?;
    if !status.success() {
        return Err(io::Error::other(format!("Stdlib fixture exited unsuccessfully: {status}")));
    }
    let mut marker = String::new();
    if env::var_os("OMNI_MARKED").is_some() {
        use std::io::Read;
        child.stdout.take().ok_or_else(|| io::Error::other("missing stdout"))?.read_to_string(&mut marker)?;
    }
    Ok((pid, round_trip, marker))
}
