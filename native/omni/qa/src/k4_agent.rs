//! K4 agent batches. The parent pins Git, checkouts, inputs and expected bytes and bounds this process.
//! The two arms share the calling thread, command order, clocks, validation and output protocol.

use std::io::{Write, stdout};
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode, Stdio};
use std::time::{Duration, Instant};

use hugr_omni::{Data, DroppedBytes, PipeChild, Stream};
use serde::Deserialize;
use serde_json::json;
use tokio::task::JoinHandle;

use hugr_omni::binding::dispatch_probe::{Profile, verify, clock, launcher};

const WIDTH: usize = 10;
type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;

#[derive(Deserialize)]
struct Config {
    phase: String,
    mode: String,
    commands: [Invocation; WIDTH],
    expected: [Captured; WIDTH],
}

#[derive(Deserialize)]
struct Invocation {
    program: PathBuf,
    args: Vec<String>,
    cwd: PathBuf,
}

#[derive(Deserialize, PartialEq)]
struct Captured {
    code: u32,
    stdout: Vec<u8>,
    stderr: Vec<u8>,
}

pub fn main(args: &[String]) -> ExitCode {
    match run(args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            eprintln!("omni-qa k4-agent: {err}");
            ExitCode::FAILURE
        }
    }
}

fn validate(config: &Config) -> Result<()> {
    #[derive(Deserialize)]
    struct Workload {
        commands: Vec<Invocation>,
    }

    let workload: Workload = serde_json::from_str(include_str!("../workloads/agent.json"))?;
    let git: Vec<_> = workload
        .commands
        .iter()
        .filter(|c| c.program == Path::new("git"))
        .collect();
    if git.len() != 5 || std::env::var("GIT_OPTIONAL_LOCKS").as_deref() != Ok("0") {
        return Err("K4 requires the five Git tasks and GIT_OPTIONAL_LOCKS=0".into());
    }
    for (index, command) in config.commands.iter().enumerate() {
        if !command.program.is_absolute()
            || !command.cwd.is_absolute()
            || command.program != config.commands[0].program
            || command.args != git[index % git.len()].args
        {
            return Err(format!("invalid K4 Git command at position {index}").into());
        }
    }
    Ok(())
}

fn run(args: &[String]) -> Result<()> {
    let [_, path] = args else {
        return Err("usage: omni-qa k4-agent <config.json>".into());
    };
    let config: Config = serde_json::from_slice(&std::fs::read(path)?)?;
    if !matches!(config.phase.as_str(), "control" | "margin" | "official")
        || !matches!(config.mode.as_str(), "series" | "parallel")
        || config.expected.iter().any(|output| output.code != 0)
    {
        return Err("invalid K4 phase, mode, path or reference exit code".into());
    }
    validate(&config)?;
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .enable_all()
        .build()?;
    let control = config.phase == "control";
    if !control || config.mode != "parallel" { return Err("diagnostic only".into()); }
    let mask = 0;
    let profile = Profile::begin(mask)?;
    let pairs = 256_u32;
    let mut out = stdout().lock();
    for pair in 0..pairs {
        let first_probe = pair % 2 == 0;
        for probe in [first_probe, !first_probe] {
            let arm = if probe { "probe" } else { "std" };
            let injected = pair == pairs && probe;
            let omni = !control && probe;
            let data = runtime
                .block_on(batch(&config, omni, injected, &profile))
                .map_err(|err| format!("pair {pair} {arm}: {err}"))?;
            let mut record = json!({
                "phase": config.phase, "mode": config.mode, "pair": pair, "arm": arm,
                "tid": launcher(), "host": std::process::id(), "dispatch": data.dispatch, "events": data.events, "totalNs": data.total_ns, "pidNs": data.pid_ns, "matched": true,
            });
            if injected {
                record["injectedNs"] = json!(data.injected_ns);
            }
            writeln!(out, "{record}")?;
        }
    }
    writeln!(out, "{}", json!({"end": true}))?;
    out.flush()?;
    Ok(())
}

#[derive(Default)]
struct Batch {
    dispatch: [[u64; 5]; WIDTH],
    events: [[i64; 3]; WIDTH],
    total_ns: u128,
    pid_ns: [u128; WIDTH],
    injected_ns: u128,
}

async fn batch(config: &Config, omni: bool, injected: bool, profile: &Profile) -> Result<Batch> {
    let mut data = Batch::default();
    let mut pending: Vec<JoinHandle<Result<Captured>>> = Vec::with_capacity(WIDTH);
    let mut results = Vec::with_capacity(WIDTH);
    let start = Instant::now();
    for (index, command) in config.commands.iter().enumerate() {
        let child = if omni {
            start_omni(command, &mut data.pid_ns[index])
        } else {
            let fault = injected && index == 4;
            start_std(command, &mut data.pid_ns[index], fault, &mut data.injected_ns, profile, &mut data.dispatch[index], &mut data.events[index])
        };
        let child = match child {
            Ok(child) => child,
            Err(err) => {
                // Even on a late spawn failure, drain and reap every child already started.
                for task in pending {
                    let _ = task.await;
                }
                return Err(format!("spawn at position {index}: {err}").into());
            }
        };
        if config.mode == "series" {
            results.push(child.await);
        } else {
            pending.push(child);
        }
    }
    for task in pending {
        results.push(task.await);
    }
    data.total_ns = start.elapsed().as_nanos();
    for (index, result) in results.into_iter().enumerate() {
        if result?? != config.expected[index] {
            return Err(format!("unexpected exit code or output bytes at position {index}").into());
        }
    }
    Ok(data)
}

fn start_std(
    invocation: &Invocation,
    pid_ns: &mut u128,
    inject: bool,
    injected_ns: &mut u128,
    profile: &Profile,
    dispatch: &mut [u64; 5],
    event: &mut [i64; 3],
) -> Result<JoinHandle<Result<Captured>>> {
    let mut command = Command::new(&invocation.program);
    command
        .args(&invocation.args)
        .current_dir(&invocation.cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let before = profile.read()?;
    let qpc = clock();
    let start = Instant::now();
    let child = command.spawn()?;
    if inject {
        // Negative control only. The delay is the fault itself, never synchronization.
        let fault = Instant::now();
        while fault.elapsed() < Duration::from_millis(20) {
            std::hint::spin_loop();
        }
        *injected_ns = fault.elapsed().as_nanos();
    }
    let pid = child.id();
    *pid_ns = start.elapsed().as_nanos();
    *event = [qpc, clock(), i64::from(pid)];
    let sample = profile.read().and_then(|after| {
        let overflow = || std::io::Error::other("non-monotonic thread data");
        Ok([before[0], after[0], after[1].checked_sub(before[1]).ok_or_else(overflow)?,
            after[2].checked_sub(before[2]).ok_or_else(overflow)?, after[3]])
    });
    match sample {
        Ok(data) => *dispatch = data,
        Err(error) => {
            child.wait_with_output()?;
            return Err(error.into());
        }
    }
    Ok(tokio::task::spawn_blocking(move || {
        let affinity = verify(Some(&child));
        let output = child.wait_with_output()?;
        affinity?;
        if pid == 0 || !output.status.success() {
            return Err(format!("std Git pid {pid} ended with {}", output.status).into());
        }
        Ok(Captured {
            code: 0,
            stdout: output.stdout,
            stderr: output.stderr,
        })
    }))
}

fn start_omni(invocation: &Invocation, pid_ns: &mut u128) -> Result<JoinHandle<Result<Captured>>> {
    let mut command = hugr_omni::Command::new(&invocation.program);
    command.args(&invocation.args).cwd(&invocation.cwd).text(false);
    let start = Instant::now();
    let child = command.spawn()?;
    let pid = child.pid();
    *pid_ns = start.elapsed().as_nanos();
    Ok(tokio::spawn(capture(child, pid)))
}

async fn capture(child: PipeChild, pid: u32) -> Result<Captured> {
    let mut output = child.output()?;
    let mut stdout = Vec::new();
    let mut stderr = Vec::new();
    while let Some(chunk) = output.next().await {
        let chunk = chunk?;
        if chunk.lost_before.is_some() {
            return Err("Omni dropped output before a chunk".into());
        }
        let Data::Bytes(bytes) = chunk.data else {
            return Err("expected binary Git output".into());
        };
        match chunk.stream {
            Stream::Stdout => stdout.extend(bytes),
            Stream::Stderr => stderr.extend(bytes),
            Stream::Pty => return Err("unexpected PTY output".into()),
        }
    }
    let exit = child.wait().await?;
    if pid == 0 || !exit.success() || child.dropped_bytes() != DroppedBytes::default() {
        return Err(format!("Omni Git pid {pid} incomplete or unsuccessful: {exit:?}").into());
    }
    Ok(Captured {
        code: 0,
        stdout,
        stderr,
    })
}
