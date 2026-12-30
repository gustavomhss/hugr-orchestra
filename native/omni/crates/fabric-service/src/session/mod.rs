//! Linux managed work sessions. Ownership belongs to the manager, never the observer lifetime.

mod args;
mod context;
mod launch;
mod manager;
mod ownership;
pub(crate) mod registry;

use std::ffi::OsString;
use std::io::Write;
use std::path::Path;

use serde::Serialize;

use crate::model::ApiError;

pub(crate) use ownership::catalog;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Probe {
    pub supported: bool,
    pub inside: bool,
    pub session_id: Option<String>,
    pub reason: String,
}

pub(crate) fn probe(state: &Path) -> Probe {
    let result: Result<Option<String>, ApiError> = (|| {
        let group = crate::sys::linux::session::cgroup(std::process::id())
            .map_err(|_| ApiError::new("SESSION_IDENTITY", "Cannot establish current cgroup membership."))?;
        if registry::candidate(&group).is_some() {
            let sessions = catalog(state)?;
            let receipt = sessions
                .iter()
                .find(|receipt| registry::contains(&receipt.cgroup, &group))
                .ok_or_else(|| {
                    ApiError::new(
                        "SESSION_UNVERIFIED",
                        "Current cgroup is a Fabric candidate without a verified live receipt; re-entry is blocked.",
                    )
                })?;
            return Ok(Some(receipt.id.clone()));
        }
        manager::preflight()?;
        registry::check_existing(state)?;
        context::capture()?;
        Ok(None)
    })();
    match result {
        Ok(id) => Probe {
            supported: true,
            inside: id.is_some(),
            session_id: id,
            reason: "verified".into(),
        },
        Err(error) => Probe {
            supported: false,
            inside: false,
            session_id: None,
            reason: error.message,
        },
    }
}

fn print(value: impl Serialize) -> Result<(), ApiError> {
    std::io::stdout()
        .lock()
        .write_all(&crate::protocol::encode(Ok(value)))
        .map_err(|_| ApiError::new("IO", "Cannot write the native session response."))
}

pub(crate) fn execute(arguments: Vec<OsString>) -> Result<u8, ApiError> {
    match args::parse(arguments)? {
        args::Command::Probe(state) => {
            let result = probe(&state);
            let code = if result.inside {
                10
            } else if result.supported {
                0
            } else {
                20
            };
            print(result)?;
            Ok(code)
        }
        args::Command::Launch(state, target) => {
            launch::launch(&state, &target)?;
            Ok(0)
        }
        args::Command::Root {
            state,
            id,
            cwd,
            keys,
            target,
        } => {
            launch::root(&state, &id, &cwd, &keys, &target)?;
            Ok(0)
        }
        args::Command::List(state) => {
            manager::preflight()?;
            let sessions: Vec<_> = catalog(&state)?
                .into_iter()
                .map(|receipt| {
                    serde_json::json!({
                        "id": receipt.id, "unit": receipt.unit, "invocationId": receipt.invocation_id,
                        "root": receipt.root, "cgroup": receipt.cgroup,
                    })
                })
                .collect();
            print(sessions)?;
            Ok(0)
        }
        args::Command::Stop(state, id) => {
            ownership::stop(&state, &id)?;
            print(serde_json::json!({"outcome": "stopped", "id": id}))?;
            Ok(0)
        }
    }
}
