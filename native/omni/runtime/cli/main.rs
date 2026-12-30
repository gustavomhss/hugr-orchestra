//! Fabric command-line client. Keep child bytes on stdout and diagnostics on stderr.

mod managed;
mod pipeline;
mod service;
mod terminal;
mod workspace;

use std::ffi::{OsStr, OsString};
use std::io::{self, Write};
use std::path::PathBuf;
use std::process::ExitCode;
use std::time::Duration;

use fabric_runtime::execution::private;
use hugr_fabric::{Command, Data, ErrorCode, RunOutput};

const USAGE: &str = "\
Run one program or pipe programs together without a shell.

  fabric run [--timeout-ms N] -- PROGRAM [ARG ...]
  fabric pipe [--timeout-ms N] -- FIRST [ARG ...] :: SECOND [ARG ...]
  fabric run --origin DIR --name KEY [--session ID] [--interactive] -- PROGRAM [ARG ...]
  fabric pipe --origin DIR --name KEY [--session ID] [--interactive] -- FIRST :: SECOND
  fabric status --origin DIR KEY
  fabric mission new NAME [--concurrency N [--reserve-interactive N]]
  fabric mission list | complete ID | cancel ID
  fabric session new NAME [--mission ID]
  fabric session list | close ID | bind ID MISSION | detach ID
  fabric resources
  fabric up SERVICE [--ready /health] [--session ID] [--timeout-ms N] -- PROGRAM [ARG ...]

The foreground service host accepts logs, status and stop on stdin.
Set HUGR_FABRIC_SESSION to select a session for up. HTTP checks use PORT.

Managed commands accept --origin DIR or HUGR_FABRIC_ORIGIN.

Set HUGR_FABRIC_SLOTS to cap the local target (default: available parallelism).
Use --literal :: inside a pipeline to pass :: as an argument.
A named run uses a private local directory. Check its status with the same key.
A status query never repeats a command.";

#[derive(Default)]
struct Options {
    interactive: bool,
    origin: Option<PathBuf>,
    name: Option<String>,
    session: Option<String>,
    timeout: Option<Duration>,
}

type Reply = Result<ExitCode, String>;

#[tokio::main(flavor = "current_thread")]
async fn main() -> ExitCode {
    match dispatch(std::env::args_os().skip(1).collect()).await {
        Ok(code) => code,
        Err(message) => {
            let _ = writeln!(io::stderr(), "fabric: {message}");
            ExitCode::from(2)
        }
    }
}

fn value(word: &OsStr) -> Result<String, String> {
    word.to_str()
        .filter(|s| !s.is_empty() && !s.chars().any(char::is_control))
        .map(str::to_owned)
        .ok_or_else(|| "expected a nonempty identifier without control characters".into())
}

fn set<T>(slot: &mut Option<T>, data: T, flag: &str) -> Result<(), String> {
    if slot.replace(data).is_some() {
        return Err(format!("{flag} was supplied twice"));
    }
    Ok(())
}

fn parse(mut words: &[OsString], query: bool) -> Result<(Options, &[OsString]), String> {
    let mut options = Options::default();
    while let Some((word, rest)) = words.split_first() {
        if word == "--" {
            return Ok((options, rest));
        }
        let flag = value(word)?;
        if !query && flag == "--interactive" {
            if options.interactive {
                return Err("--interactive was supplied twice".into());
            }
            options.interactive = true;
            words = rest;
            continue;
        }
        if query && !flag.starts_with('-') {
            return Ok((options, words));
        }
        let (arg, rest) = rest.split_first().ok_or_else(|| format!("missing value for {flag}"))?;
        match flag.as_str() {
            "--origin" if !arg.is_empty() => set(&mut options.origin, PathBuf::from(arg), &flag)?,
            "--name" if !query => set(&mut options.name, value(arg)?, &flag)?,
            "--session" if !query => set(&mut options.session, value(arg)?, &flag)?,
            "--timeout-ms" if !query => {
                let ms = value(arg)?
                    .parse::<u64>()
                    .ok()
                    .filter(|n| *n > 0)
                    .ok_or_else(|| "--timeout-ms requires a positive integer".to_owned())?;
                set(&mut options.timeout, Duration::from_millis(ms), &flag)?;
            }
            _ => return Err(format!("unexpected option {flag}. See fabric --help")),
        }
        words = rest;
    }
    Err("expected a command after -- or a key to inspect".into())
}

async fn dispatch(words: Vec<OsString>) -> Reply {
    let Some((action, rest)) = words.split_first() else {
        return Err(USAGE.into());
    };
    if action == "--help" || action == "-h" {
        return write(io::stdout(), USAGE.as_bytes()).map(|()| ExitCode::SUCCESS);
    }
    if action == "up" {
        return service::up(rest).await;
    }
    if action == "host-terminal" {
        return terminal::dispatch(rest).await;
    }
    if action == "host-link" {
        return managed::host_link(rest).await;
    }
    if action == "mission" || action == "session" || action == "resources" {
        return workspace::dispatch(&value(action)?, rest).await;
    }
    if action != "run" && action != "pipe" && action != "status" {
        return Err(USAGE.into());
    }
    let (options, args) = parse(rest, action == "status")?;
    let Some((program, argv)) = args.split_first() else {
        return Err("missing program or request key".into());
    };
    if action == "status" {
        if !argv.is_empty() {
            return Err("status accepts exactly one request key".into());
        }
        return managed::status(options.origin, value(program)?).await;
    }
    if options.interactive && options.name.is_none() {
        return Err("--interactive requires a named request".into());
    }
    if action == "pipe" {
        if options.name.is_some() || options.session.is_some() || options.origin.is_some() {
            return pipeline::named(args, options).await;
        }
        return pipeline::run(args, options.timeout).await;
    }
    if options.name.is_some() || options.session.is_some() || options.origin.is_some() {
        return managed::run(options, program, argv).await;
    }
    let mut command = Command::new(program);
    command.args(argv).text(false);
    if let Some(timeout) = options.timeout {
        command.timeout(timeout);
    }
    match private::run(&command).await {
        Ok(output) => {
            emit(&output)?;
            if !output.exit.success() {
                let reason = output
                    .exit
                    .code
                    .map_or_else(|| format!("{:?}", output.exit.reason), |n| format!("exit {n}"));
                write(io::stderr(), format!("fabric: {reason}\n").as_bytes())?;
            }
            Ok(code(output.exit.code, output.exit.success()))
        }
        Err(error) => {
            if let Some(partial) = error.result() {
                emit(partial)?;
            }
            let context = match error.code() {
                ErrorCode::NotFound | ErrorCode::NotExecutable | ErrorCode::InvalidCwd | ErrorCode::InvalidArgument => {
                    "not started"
                }
                ErrorCode::OutputLimit => "output incomplete",
                _ => "run failed",
            };
            Err(format!("{context} · {error}"))
        }
    }
}

fn code(value: Option<u32>, success: bool) -> ExitCode {
    if success {
        ExitCode::SUCCESS
    } else {
        ExitCode::from(
            value
                .and_then(|n| u8::try_from(n).ok())
                .filter(|n| *n != 0)
                .unwrap_or(1),
        )
    }
}

fn emit(output: &RunOutput) -> Result<(), String> {
    fn bytes(data: &Data) -> &[u8] {
        match data {
            Data::Bytes(b) => b,
            Data::Text(s) => s.as_bytes(),
        }
    }
    write(io::stdout().lock(), bytes(&output.stdout))?;
    write(io::stderr().lock(), bytes(&output.stderr))
}

fn write(mut target: impl Write, bytes: &[u8]) -> Result<(), String> {
    target
        .write_all(bytes)
        .and_then(|()| target.flush())
        .map_err(|e| format!("output incomplete · {e}"))
}
