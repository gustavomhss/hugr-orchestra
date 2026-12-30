//! Small native CLI ABI, separate from both service IPC and the frozen SDK protocol.

use std::ffi::OsString;
use std::path::{Component, PathBuf};

use crate::model::ApiError;

pub(crate) enum Command {
    Probe(PathBuf),
    Launch(PathBuf, Vec<OsString>),
    Root {
        state: PathBuf,
        id: String,
        cwd: PathBuf,
        keys: String,
        target: Vec<OsString>,
    },
    List(PathBuf),
    Stop(PathBuf, String),
}

fn path(value: &OsString) -> Result<PathBuf, ApiError> {
    let path = PathBuf::from(value);
    if !path.is_absolute()
        || path
            .components()
            .any(|part| !matches!(part, Component::RootDir | Component::Normal(_)))
    {
        return Err(ApiError::new(
            "BAD_REQUEST",
            "Session paths must be absolute, without . or .. components.",
        ));
    }
    Ok(path)
}

fn text(value: &OsString) -> Result<String, ApiError> {
    value
        .to_str()
        .map(String::from)
        .ok_or_else(|| ApiError::new("BAD_REQUEST", "Session metadata must be UTF-8."))
}

pub(crate) fn parse(arguments: Vec<OsString>) -> Result<Command, ApiError> {
    match arguments.as_slice() {
        [op, flag, state, json] if flag == "--state-dir" && json == "--json" => match op.to_str() {
            Some("session-probe") => Ok(Command::Probe(path(state)?)),
            Some("sessions") => Ok(Command::List(path(state)?)),
            _ => Err(invalid()),
        },
        [op, flag, state, separator, target @ ..] if op == "session" && flag == "--state-dir" && separator == "--" => {
            super::context::arguments(target)?;
            Ok(Command::Launch(path(state)?, target.to_vec()))
        }
        [op, flag, state, id_flag, id, json]
            if op == "session-stop" && flag == "--state-dir" && id_flag == "--id" && json == "--json" =>
        {
            let id = text(id)?;
            if !super::registry::valid_id(&id) {
                return Err(invalid());
            }
            Ok(Command::Stop(path(state)?, id))
        }
        [
            op,
            flag,
            state,
            id_flag,
            id,
            cwd_flag,
            cwd,
            keys_flag,
            keys,
            separator,
            target @ ..,
        ] if op == "session-root"
            && flag == "--state-dir"
            && id_flag == "--id"
            && cwd_flag == "--cwd"
            && keys_flag == "--env-keys"
            && separator == "--" =>
        {
            let id = text(id)?;
            if !super::registry::valid_id(&id) {
                return Err(invalid());
            }
            super::context::arguments(target)?;
            Ok(Command::Root {
                state: path(state)?,
                id,
                cwd: path(cwd)?,
                keys: text(keys)?,
                target: target.to_vec(),
            })
        }
        _ => Err(invalid()),
    }
}

fn invalid() -> ApiError {
    ApiError::new(
        "BAD_REQUEST",
        "Use session-probe/sessions --state-dir ABS --json; session --state-dir ABS -- PROGRAM ARGS; or session-stop --state-dir ABS --id ID --json.",
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    fn args(values: &[&str]) -> Vec<OsString> {
        values.iter().map(OsString::from).collect()
    }

    #[test]
    fn rejects_ambiguous_metadata_and_requires_explicit_target_boundary() {
        assert!(parse(args(&["session", "--state-dir", "/tmp/state", "--", "/bin/bash", "-i"])).is_ok());
        assert!(parse(args(&["session", "--state-dir", "/tmp/state", "--"])).is_err());
        assert!(parse(args(&["session", "--state-dir", "/tmp/state", "/bin/bash"])).is_err());
        assert!(parse(args(&["session-probe", "--state-dir", "relative", "--json"])).is_err());
        assert!(
            parse(args(&[
                "session-stop",
                "--state-dir",
                "/tmp/state",
                "--id",
                "arbitrary.service",
                "--json"
            ]))
            .is_err()
        );
    }
}
