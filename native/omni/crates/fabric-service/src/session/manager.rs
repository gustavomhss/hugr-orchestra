//! Bounded, argv-only calls to the unprivileged user manager. No D-Bus library or shell.

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::io::Read;
use std::os::fd::AsFd;
use std::path::Path;
use std::process::{Command, ExitStatus, Stdio};
use std::time::{Duration, Instant};

use crate::model::ApiError;

pub(crate) const BUDGET: Duration = Duration::from_secs(2);
const OUTPUT_LIMIT: usize = 256 * 1024;
pub(crate) const RUN: &str = "/usr/bin/systemd-run";
const CONTROL: &str = "/usr/bin/systemctl";
const PROPERTIES: &str = "Id,LoadState,ActiveState,SubState,Transient,MainPID,InvocationID,ControlGroup,Type,ExitType,KillMode,SendSIGKILL,TimeoutStopUSec,Restart,RemainAfterExit,Delegate,KillSignal,FinalKillSignal,ExecStop,ExecStopPost";

pub(crate) type Fields = BTreeMap<String, String>;

struct Output {
    status: ExitStatus,
    text: String,
}

fn error(message: impl Into<String>) -> ApiError {
    ApiError::new("SESSION_MANAGER", message)
}

fn io_error(error: std::io::Error) -> ApiError {
    ApiError::new(
        "SESSION_MANAGER",
        format!("Cannot query the user service manager: {error}"),
    )
}

fn drain(reader: &mut impl Read, bytes: &mut Vec<u8>, ended: &mut bool) -> Result<(), ApiError> {
    let mut buffer = [0u8; 4096];
    loop {
        match reader.read(&mut buffer) {
            Ok(0) => {
                *ended = true;
                return Ok(());
            }
            Ok(count) => {
                if bytes.len() + count > OUTPUT_LIMIT {
                    return Err(error("Manager output exceeded 256 KiB."));
                }
                bytes.extend_from_slice(&buffer[..count]);
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => return Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(io_error(error)),
        }
    }
}

fn output(program: &str, args: &[OsString], deadline: Instant) -> Result<Output, ApiError> {
    if Instant::now() >= deadline {
        return Err(ApiError::new("TIMEOUT", "Manager request deadline expired."));
    }
    let mut child = Command::new(program)
        .args(args)
        .current_dir("/")
        .env("LC_ALL", "C")
        .env("SYSTEMD_COLORS", "0")
        .env("SYSTEMD_PAGER", "")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(io_error)?;
    let result = (|| {
        let mut stdout = child
            .stdout
            .take()
            .ok_or_else(|| error("Manager stdout is unavailable."))?;
        let mut stderr = child
            .stderr
            .take()
            .ok_or_else(|| error("Manager stderr is unavailable."))?;
        crate::sys::linux::session::nonblocking(stdout.as_fd()).map_err(io_error)?;
        crate::sys::linux::session::nonblocking(stderr.as_fd()).map_err(io_error)?;
        let (mut out, mut err) = (Vec::new(), Vec::new());
        let (mut out_end, mut err_end) = (false, false);
        loop {
            drain(&mut stdout, &mut out, &mut out_end)?;
            drain(&mut stderr, &mut err, &mut err_end)?;
            if let Some(status) = child.try_wait().map_err(io_error)?
                && out_end
                && err_end
            {
                let text = String::from_utf8(out).map_err(|_| error("Manager output is not UTF-8."))?;
                return Ok(Output { status, text });
            }
            if Instant::now() >= deadline {
                return Err(ApiError::new(
                    "TIMEOUT",
                    "User manager exceeded its bounded request deadline.",
                ));
            }
            std::thread::sleep(Duration::from_millis(5));
        }
    })();
    if result.is_err() {
        let _ = child.kill();
        let _ = child.wait();
    }
    result
}

fn base() -> Vec<OsString> {
    ["--user", "--no-ask-password", "--no-pager"].map(OsString::from).into()
}

pub(crate) fn preflight() -> Result<(), ApiError> {
    if !Path::new("/sys/fs/cgroup/cgroup.controllers").is_file() {
        return Err(ApiError::new("UNSUPPORTED", "Managed sessions require cgroup v2."));
    }
    if crate::sys::unix::uid() == 0 {
        return Err(ApiError::new(
            "UNSUPPORTED",
            "Managed sessions require an unprivileged user manager.",
        ));
    }
    let deadline = Instant::now() + BUDGET;
    let version = output(RUN, &["--version".into()], deadline)?;
    let client = version
        .text
        .split_whitespace()
        .nth(1)
        .and_then(|text| text.parse::<u32>().ok());
    if !version.status.success() || client.is_none_or(|version| version < 254) {
        return Err(ApiError::new(
            "UNSUPPORTED",
            "Managed sessions require systemd-run 254 or later.",
        ));
    }
    let mut args = base();
    args.extend(["show".into(), "--property=Version".into(), "--value".into()]);
    let version = output(CONTROL, &args, deadline)?;
    let digits: String = version.text.trim().chars().take_while(char::is_ascii_digit).collect();
    if !version.status.success() || digits.parse::<u32>().ok().is_none_or(|version| version < 254) {
        return Err(ApiError::new(
            "UNSUPPORTED",
            "A reachable systemd user manager version 254 or later is required.",
        ));
    }
    Ok(())
}

pub(crate) fn properties(units: &[String], budget: Duration) -> Result<BTreeMap<String, Fields>, ApiError> {
    if units.is_empty() {
        return Ok(BTreeMap::new());
    }
    if units.len() > super::registry::LIMIT {
        return Err(error("Session unit query exceeds its bound."));
    }
    let mut args = base();
    args.extend([
        "show".into(),
        "--all".into(),
        format!("--property={PROPERTIES}").into(),
        "--".into(),
    ]);
    args.extend(units.iter().map(OsString::from));
    let result = output(CONTROL, &args, Instant::now() + budget)?;
    let values = parse(&result.text)?;
    if values.len() != units.len() || units.iter().any(|unit| !values.contains_key(unit)) {
        return Err(error("Manager did not return every requested unit identity."));
    }
    // systemctl show may return nonzero for a collected unit, but only an explicit not-found is accepted.
    if !result.status.success() && !values.values().any(|fields| value(fields, "LoadState") == "not-found") {
        return Err(error("User manager rejected the unit query."));
    }
    Ok(values)
}

fn parse(text: &str) -> Result<BTreeMap<String, Fields>, ApiError> {
    let mut result = BTreeMap::new();
    for block in text.split("\n\n").filter(|block| !block.trim().is_empty()) {
        let mut fields = Fields::new();
        for line in block.lines() {
            let (key, value) = line
                .split_once('=')
                .ok_or_else(|| error("Invalid manager property record."))?;
            if fields.insert(key.into(), value.into()).is_some() {
                return Err(error("Duplicate manager property."));
            }
        }
        let id = fields
            .get("Id")
            .filter(|id| !id.is_empty())
            .ok_or_else(|| error("Manager returned no unit id."))?
            .clone();
        if result.insert(id, fields).is_some() {
            return Err(error("Duplicate manager unit identity."));
        }
    }
    Ok(result)
}

pub(crate) fn value<'a>(fields: &'a Fields, key: &str) -> &'a str {
    fields.get(key).map(String::as_str).unwrap_or("")
}

pub(crate) fn request_stop(unit: &str, budget: Duration) -> Result<bool, ApiError> {
    let mut args = base();
    args.extend(["stop".into(), "--no-block".into(), "--".into(), unit.into()]);
    output(CONTROL, &args, Instant::now() + budget).map(|result| result.status.success())
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn manager_records_are_complete_and_unambiguous() {
        let parsed = parse("Id=a.service\nLoadState=loaded\n\nId=b.service\nLoadState=not-found\n").unwrap();
        assert_eq!(parsed.len(), 2);
        assert_eq!(value(&parsed["b.service"], "LoadState"), "not-found");
        assert!(parse("LoadState=loaded\n").is_err());
        assert!(parse("Id=a.service\nId=b.service\n").is_err());
        assert!(parse("Id=a.service\n\nId=a.service\n").is_err());
    }
}
