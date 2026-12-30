//! Launch one work session; the native helper execs the target without changing MainPID.

use std::ffi::OsString;
use std::io::IsTerminal;
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::Command;

use crate::model::ApiError;

use super::{context, manager, ownership, registry};

fn exec(mut command: Command) -> Result<(), ApiError> {
    let error = command.exec();
    Err(ApiError::new(
        "SESSION_EXEC",
        format!("Cannot execute the session program: {error}"),
    ))
}

pub(crate) fn launch(state: &Path, target: &[OsString]) -> Result<(), ApiError> {
    let probe = super::probe(state);
    if probe.inside {
        let mut command = Command::new(&target[0]);
        command.args(&target[1..]);
        return exec(command);
    }
    if !probe.supported {
        return Err(ApiError::new("SESSION_UNAVAILABLE", probe.reason));
    }
    let context = context::capture()?;
    let executable = std::env::current_exe()
        .map_err(|_| ApiError::new("SESSION_EXEC", "Cannot resolve the native session launcher."))?;
    if executable.to_str().is_none() || state.to_str().is_none() {
        return Err(ApiError::new(
            "SESSION_CONTEXT",
            "Session executable and state path must be UTF-8.",
        ));
    }
    let id = std::fs::read_to_string("/proc/sys/kernel/random/uuid")
        .map_err(|_| ApiError::new("SESSION_IDENTITY", "Kernel session randomness is unavailable."))?
        .trim()
        .replace('-', "");
    if !registry::valid_id(&id) {
        return Err(ApiError::new(
            "SESSION_IDENTITY",
            "Kernel returned an invalid session id.",
        ));
    }
    registry::ensure(state)?;
    let mut command = Command::new(manager::RUN);
    command.args([
        "--user",
        "--no-ask-password",
        "--quiet",
        "--wait",
        "--collect",
        "--service-type=exec",
        "--expand-environment=no",
    ]);
    command.arg(
        if std::io::stdin().is_terminal() && std::io::stdout().is_terminal() && std::io::stderr().is_terminal() {
            "--pty"
        } else {
            "--pipe"
        },
    );
    command.arg(format!("--unit={}", registry::unit(&id)));
    command.arg("--description=Fabric managed work session");
    for property in [
        "ExitType=main",
        "KillMode=control-group",
        "SendSIGKILL=yes",
        "TimeoutStopSec=2s",
        "Restart=no",
        "RemainAfterExit=no",
        "Delegate=no",
        "KillSignal=SIGTERM",
        "FinalKillSignal=SIGKILL",
    ] {
        command.arg(format!("--property={property}"));
    }
    command.arg(format!("--property=UMask={:04o}", context.umask));
    for name in &context.keys {
        command.arg(format!("--setenv={name}"));
    }
    // No values are present in helper arguments; the manager copies them from this process environment.
    command
        .arg("--")
        .arg(executable)
        .arg("session-root")
        .arg("--state-dir")
        .arg(state)
        .arg("--id")
        .arg(&id)
        .arg("--cwd")
        .arg(context.cwd)
        .arg("--env-keys")
        .arg(context.encoded_keys)
        .arg("--")
        .args(target);
    exec(command)
}

pub(crate) fn root(state: &Path, id: &str, cwd: &Path, keys: &str, target: &[OsString]) -> Result<(), ApiError> {
    let environment = context::restored(keys, id)?;
    let receipt = ownership::create_receipt(id)?;
    std::env::set_current_dir(cwd)
        .map_err(|_| ApiError::new("SESSION_CONTEXT", "Cannot enter the caller's working directory."))?;
    registry::publish(state, &receipt)?;
    let mut command = Command::new(&target[0]);
    command.args(&target[1..]).env_clear().envs(environment);
    exec(command)
}
