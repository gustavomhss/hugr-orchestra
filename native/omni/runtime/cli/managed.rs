//! Explicit named commands. Looking up a key never creates a new origin.

use std::ffi::{OsStr, OsString};
use std::io;
use std::path::PathBuf;
use std::process::ExitCode;

use fabric_runtime::owner::{Error, Managed, Report, RunOptions, Status};

use super::{Options, Reply, code, write};

/// The operator sets the destination ceiling independently of any mission.
/// Inspect the effective policy with 'fabric resources' in the same host.
pub(super) fn slots() -> Result<u64, String> {
    match std::env::var_os("HUGR_FABRIC_SLOTS") {
        Some(raw) => raw
            .to_str()
            .and_then(|v| v.parse().ok())
            .filter(|n| *n > 0)
            .ok_or_else(|| "HUGR_FABRIC_SLOTS requires a positive integer".to_owned()),
        None => Ok(std::thread::available_parallelism().map_or(1, |n| n.get() as u64)),
    }
}

pub(super) fn directory(path: Option<PathBuf>) -> Result<PathBuf, String> {
    let dir = path
        .or_else(|| std::env::var_os("HUGR_FABRIC_ORIGIN").map(PathBuf::from))
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or("supply --origin DIR or set HUGR_FABRIC_ORIGIN")?;
    std::path::absolute(dir).map_err(|e| format!("cannot resolve origin · {e}"))
}

pub(super) fn explain(error: Error) -> String {
    match error {
        Error::Occupied => "origin is active in another host. Consult the responsible host".into(),
        Error::RecoveryRequired => "origin requires reconciliation. Inspect the original key before retrying".into(),
        Error::Conflict => "key already describes a different request. Inspect the original key".into(),
        Error::Denied(reason) => format!("request refused · {reason:?}"),
        Error::Incompatible => {
            "origin unavailable or incompatible. Check the original installation and directory".into()
        }
        Error::InvalidPipeline(reason) => format!("invalid pipeline · {reason:?}"),
        Error::NotForwarded => "no execution worker accepted the request".into(),
        Error::Io(e) => format!("cannot access the local origin · {e}"),
        Error::Storage(_) => "storage failure. Check the original request before retrying".into(),
        Error::Unavailable => "no confirmation from the origin. Query the original key".into(),
    }
}

pub(super) async fn run(options: Options, program: &OsStr, argv: &[OsString]) -> Reply {
    let key = options.name.ok_or("managed execution requires --name KEY")?;
    let dir = directory(options.origin)?;
    let program = program.to_str().ok_or("named commands require a UTF-8 program name")?;
    let args = argv
        .iter()
        .map(|arg| arg.to_str().map(str::to_owned))
        .collect::<Option<Vec<_>>>()
        .ok_or("named commands require UTF-8 arguments")?;
    let options = RunOptions {
        session: options.session,
        timeout: options.timeout,
        ..RunOptions::default()
    };
    let host = Managed::open(dir, "local".into(), slots()?).await.map_err(explain)?;
    write(io::stderr(), format!("fabric: request {key}\n").as_bytes())?;
    let result = host.run_with(&key, program, &args, options).await;
    let closed = host.close().await;
    let report = result.map_err(explain)?;
    let exit = render(&key, report, Destination::Run)?;
    closed.map_err(explain)?;
    Ok(exit)
}

pub(super) async fn status(origin: Option<PathBuf>, key: String) -> Reply {
    let host = Managed::reopen(directory(origin)?, "local".into(), slots()?)
        .await
        .map_err(explain)?;
    let result = host.lookup(&key).await;
    let closed = host.close().await;
    let report = result
        .map_err(explain)?
        .ok_or("no retained record. Start is unknown. No command was sent")?;
    closed.map_err(explain)?;
    render(&key, report, Destination::Status)
}

enum Destination {
    Run,
    Status,
    Host,
}

fn render(key: &str, report: Report, destination: Destination) -> Reply {
    let outcome = match report.receipt.status {
        Status::Prevented => "not started".to_owned(),
        _ if report.timed_out => "timed out".to_owned(),
        _ if report.cancelled => "cancelled".to_owned(),
        _ if !report.start_known => "start unconfirmed".to_owned(),
        _ if !report.started => "not started".to_owned(),
        _ => report
            .exit_code
            .map_or_else(|| "result unknown".to_owned(), |n| format!("exit {n}")),
    };
    let cleanup = match report.receipt.status {
        Status::Outstanding => "cleanup unconfirmed",
        Status::Cleaned => "tree stopped",
        Status::Prevented => "no tree",
    };
    let quality = if !report.output_available {
        " · output unavailable"
    } else if !report.output_complete {
        " · incomplete output"
    } else {
        ""
    };
    let line = format!("{key} · {outcome} · {cleanup}{quality}\n");
    if matches!(destination, Destination::Host) {
        write(io::stderr(), line.as_bytes())?;
        return Ok(ExitCode::SUCCESS);
    }
    let query = matches!(destination, Destination::Status);
    if query {
        write(io::stdout(), line.as_bytes())?;
    } else {
        write(io::stdout(), &report.stdout)?;
        write(io::stderr(), &report.stderr)?;
        write(io::stderr(), line.as_bytes())?;
    }
    let success = report.started
        && report.start_known
        && !report.cancelled
        && !report.timed_out
        && report.exit_code == Some(0)
        && report.receipt.status == Status::Cleaned;
    Ok(if query {
        ExitCode::SUCCESS
    } else {
        code(report.exit_code, success)
    })
}

// Only used as a child of the trusted host. This process has no authority
// over a local directory. The host controls the grant on its end of the pipe.
pub(super) async fn host_link(args: &[OsString]) -> Reply {
    use fabric_runtime::transport::{link::Client, resume::Reference};
    use tokio::io::{join, stdin, stdout};

    let [action, origin, key, connection] = args else {
        return Err("expected host action, origin, request key and connection".into());
    };
    if action != "status" && action != "stop" {
        return Err("unknown host action".into());
    }
    let reference = Reference {
        origin: super::value(origin)?,
        key: super::value(key)?,
    };
    let connection = super::value(connection)?
        .parse::<u64>()
        .map_err(|_| "invalid connection")?;
    let mut client = Client::connect(join(stdin(), stdout()), &reference, connection)
        .await
        .map_err(explain)?;
    if action == "stop" {
        let accepted = client.stop().await.map_err(explain)?;
        client.close().await.map_err(explain)?;
        let message = if accepted {
            "stop requested"
        } else {
            "no active request"
        };
        write(io::stderr(), format!("{} · {message}\n", reference.key).as_bytes())?;
        Ok(ExitCode::SUCCESS)
    } else {
        let report = client.lookup().await.map_err(explain)?;
        client.close().await.map_err(explain)?;
        render(
            &reference.key,
            report.ok_or("no retained record. Start is unknown")?,
            Destination::Host,
        )
    }
}
