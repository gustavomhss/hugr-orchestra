//! Attribution is checked against a verified activation and native membership, never PPID.

use std::path::Path;

use crate::model::Process;
use crate::session::registry::{self, Receipt};

pub(super) struct Ownership(Vec<Receipt>);

impl Ownership {
    pub(super) fn load(path: Option<&Path>, snapshot: &mut super::Snapshot) -> Self {
        let Some(path) = path else { return Self(Vec::new()) };
        match crate::session::catalog(path) {
            Ok(sessions) => {
                snapshot.sessions = sessions.len();
                Self(sessions)
            }
            Err(error) => {
                snapshot.ownership_error = Some(format!(
                    "Managed-session verification is unavailable: {}",
                    error.message
                ));
                Self(Vec::new())
            }
        }
    }

    pub(super) fn classify(&self, process: &mut Process, boot: &str) -> std::io::Result<bool> {
        if self.0.is_empty() {
            return Ok(true);
        }
        let group = match crate::sys::linux::session::cgroup(process.pid) {
            Ok(group) => group,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
            Err(error) => return Err(error),
        };
        let Some(native) = crate::sys::linux::inspect(process.pid)? else {
            return Ok(false);
        };
        if !native.owned() || native.identity(boot).birth != process.birth {
            return Ok(false);
        }
        if let Some(receipt) = self
            .0
            .iter()
            .find(|receipt| registry::contains(&receipt.cgroup, &group))
        {
            process.mode = "managed";
            process.session_id = Some(receipt.id.clone());
        }
        Ok(true)
    }
}
