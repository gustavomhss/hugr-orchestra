//! `hugr-omni-supervisor`: started lazily by the hugr-omni host, once per host process; creates, contains,
//! stops and reaps every managed child (ADR-0005, `docs/protocol.md`).
//!
//! Windows also has a second, separate mode, `hugr-omni-supervisor --appcontainer <profile> …` (`windows::container`):
//! the host runs it as a managed child that starts one command confined to an AppContainer.
//!
//! Command line (frozen in W00): `hugr-omni-supervisor --host-pid <pid> [--pipe <name>]`.
//! Unix: the channel is the socket on fd 0. Windows: the channel is the named pipe `<name>`, created by
//! the host, which checks the connecting client's pid. Exit code 0 after a clean shutdown (host gone,
//! every tree gone), 2 for a bad command line, 1 for anything else.

// W00 scaffold: seams are declared before their callers exist. The lead removes this when B2 lands.
#![allow(dead_code)]

#[cfg(unix)]
mod pty_unix;
#[cfg(windows)]
mod pty_windows;
#[cfg(unix)]
mod unix;
#[cfg(windows)]
mod windows;
#[cfg(windows)]
#[path = "../../../scripts/k4-windows-pid-trace.rs"]
mod win_pid_trace;

use std::io::Write;
use std::process::ExitCode;

/// The parsed command line.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Args {
    /// The host process to watch; its death stops every tree.
    pub host_pid: u32,
    pub isolated_peer_uid: Option<u32>,
    /// Windows: the named pipe to connect to.
    pub pipe: Option<String>,
}

fn parse(mut it: impl Iterator<Item = String>) -> Result<Args, String> {
    let (mut host_pid, mut pipe, mut isolated_peer_uid) = (None, None, None);
    while let Some(flag) = it.next() {
        let value = it.next().ok_or_else(|| format!("{flag} needs a value"))?;
        match flag.as_str() {
            "--host-pid" => host_pid = Some(value.parse::<u32>().map_err(|_| format!("bad --host-pid {value}"))?),
            "--pipe" => pipe = Some(value),
            "--isolated-peer-uid" if isolated_peer_uid.is_none() => {
                isolated_peer_uid = Some(value.parse::<u32>().map_err(|_| "bad isolated peer uid")?);
            }
            _ => return Err(format!("unknown argument {flag}")),
        }
    }
    if isolated_peer_uid.is_some() {
        if !cfg!(target_os = "linux") || host_pid.is_some() || pipe.is_some() || isolated_peer_uid == Some(0) {
            return Err("invalid isolated peer configuration".into());
        }
        return Ok(Args {
            host_pid: 0,
            pipe: None,
            isolated_peer_uid,
        });
    }
    let host_pid = host_pid.ok_or("missing --host-pid")?;
    if cfg!(windows) && pipe.is_none() {
        return Err("missing --pipe".into());
    }
    Ok(Args {
        host_pid,
        pipe,
        isolated_peer_uid,
    })
}

fn main() -> ExitCode {
    #[cfg(windows)]
    if std::env::args().nth(1).as_deref() == Some("--appcontainer") {
        windows::container::main(std::env::args().skip(2));
    }
    let args = match parse(std::env::args().skip(1)) {
        Ok(args) => args,
        Err(e) => {
            // Never `eprintln!`: a closed or full stderr must not panic or block the supervisor.
            let _ = writeln!(
                std::io::stderr().lock(),
                "hugr-omni-supervisor: {e}. It is started by the hugr-omni library, not by hand."
            );
            return ExitCode::from(2);
        }
    };
    #[cfg(unix)]
    return unix::run(&args);
    #[cfg(windows)]
    return windows::run(&args);
}
