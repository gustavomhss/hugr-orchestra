//! Reconcile private receipts with manager activations and native kernel identities.

use std::collections::BTreeMap;
use std::path::Path;
use std::time::{Duration, Instant};

use crate::model::{ApiError, Identity};
use crate::sys::linux;

use super::manager::{self, Fields, value};
use super::registry::{self, Entry, Receipt};

pub(crate) fn policy(fields: &Fields) -> Result<(), ApiError> {
    for (key, expected) in [
        ("LoadState", "loaded"),
        ("Transient", "yes"),
        ("Type", "exec"),
        ("ExitType", "main"),
        ("KillMode", "control-group"),
        ("SendSIGKILL", "yes"),
        ("TimeoutStopUSec", "2s"),
        ("Restart", "no"),
        ("RemainAfterExit", "no"),
        ("Delegate", "no"),
        ("KillSignal", "15"),
        ("FinalKillSignal", "9"),
    ] {
        if fields.get(key).map(String::as_str) != Some(expected) {
            return Err(ApiError::new(
                "SESSION_POLICY",
                format!("Effective session policy differs at {key}."),
            ));
        }
    }
    // systemctl's Exec* array printer omits empty arrays even with --all (systemd v255).
    // Only these explicitly requested array properties may be absent; scalar policy stays mandatory.
    for key in ["ExecStop", "ExecStopPost"] {
        if fields.get(key).is_some_and(|commands| !commands.is_empty()) {
            return Err(ApiError::new(
                "SESSION_POLICY",
                format!("Effective session policy differs at {key}."),
            ));
        }
    }
    Ok(())
}

fn native(identity: &Identity, group: &str, boot: &str) -> Result<bool, ApiError> {
    let check = || -> std::io::Result<bool> {
        let Some(first) = linux::inspect(identity.pid)? else {
            return Ok(false);
        };
        if !first.owned() || first.identity(boot) != *identity {
            return Ok(false);
        }
        if linux::session::cgroup(identity.pid)? != group {
            return Ok(false);
        }
        Ok(linux::inspect(identity.pid)?.is_some_and(|last| last.owned() && last.identity(boot) == *identity))
    };
    match check() {
        Ok(value) => Ok(value),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(ApiError::new(
            "SESSION_IDENTITY",
            format!("Cannot verify the native session root: {error}"),
        )),
    }
}

fn empty(group: &str) -> Result<bool, ApiError> {
    linux::session::group_empty(group)
        .map_err(|error| ApiError::new("SESSION_IDENTITY", format!("Cannot verify cgroup completion: {error}")))
}

fn root_gone(root: &Identity, boot: &str) -> Result<bool, ApiError> {
    linux::inspect(root.pid)
        .map(|process| process.is_none_or(|native| native.identity(boot) != *root))
        .map_err(|_| ApiError::new("SESSION_IDENTITY", "Cannot verify root completion."))
}

enum State {
    Running,
    Closing,
    Complete,
}

fn state(receipt: &Receipt, fields: &Fields, boot: &str) -> Result<State, ApiError> {
    if value(fields, "LoadState") == "not-found" {
        return if empty(&receipt.cgroup)? {
            Ok(State::Complete)
        } else {
            Err(ApiError::new(
                "SESSION_IDENTITY",
                "Collected session still has an occupied cgroup.",
            ))
        };
    }
    if value(fields, "Id") != receipt.unit || value(fields, "InvocationID") != receipt.invocation_id {
        return Err(ApiError::new(
            "STALE_IDENTITY",
            "Session activation differs from its private receipt.",
        ));
    }
    if matches!(value(fields, "ActiveState"), "inactive" | "failed") && empty(&receipt.cgroup)? {
        return Ok(State::Complete);
    }
    policy(fields)?;
    if value(fields, "ControlGroup") != receipt.cgroup {
        return Err(ApiError::new(
            "SESSION_IDENTITY",
            "Session cgroup differs from its private receipt.",
        ));
    }
    if value(fields, "ActiveState") == "deactivating" {
        return Ok(State::Closing);
    }
    if value(fields, "ActiveState") != "active"
        || value(fields, "SubState") != "running"
        || value(fields, "MainPID").parse::<u32>().ok() != Some(receipt.root.pid)
        || !native(&receipt.root, &receipt.cgroup, boot)?
    {
        return Err(ApiError::new(
            "SESSION_IDENTITY",
            "Live session root or activation cannot be verified.",
        ));
    }
    Ok(State::Running)
}

pub(crate) fn catalog(state_dir: &Path) -> Result<Vec<Receipt>, ApiError> {
    let entries = registry::entries(state_dir)?;
    if entries.is_empty() {
        return Ok(Vec::new());
    }
    let units: Vec<_> = entries.iter().map(|entry| entry.receipt.unit.clone()).collect();
    let fields = manager::properties(&units, manager::BUDGET)?;
    let boot =
        linux::boot_id().map_err(|_| ApiError::new("SESSION_IDENTITY", "Kernel boot identity is unavailable."))?;
    reconcile(entries, fields, &boot)
}

fn reconcile(entries: Vec<Entry>, fields: BTreeMap<String, Fields>, boot: &str) -> Result<Vec<Receipt>, ApiError> {
    let mut active = Vec::new();
    for entry in entries {
        let properties = fields
            .get(&entry.receipt.unit)
            .ok_or_else(|| ApiError::new("SESSION_MANAGER", "Session is missing from the manager response."))?;
        match state(&entry.receipt, properties, boot)? {
            State::Running => active.push(entry.receipt),
            State::Closing => (), // Normal root-exit cleanup is in progress; never treat it as a new session.
            State::Complete => entry.remove()?,
        }
    }
    Ok(active)
}

pub(crate) fn create_receipt(id: &str) -> Result<Receipt, ApiError> {
    let unit = registry::unit(id);
    let properties = manager::properties(std::slice::from_ref(&unit), manager::BUDGET)?;
    let fields = properties
        .get(&unit)
        .ok_or_else(|| ApiError::new("SESSION_MANAGER", "Root unit is missing."))?;
    policy(fields)?;
    if value(fields, "ActiveState") != "active"
        || value(fields, "SubState") != "running"
        || value(fields, "MainPID").parse::<u32>().ok() != Some(std::process::id())
        || !registry::valid_id(value(fields, "InvocationID"))
    {
        return Err(ApiError::new(
            "SESSION_IDENTITY",
            "Only the unit's live MainPID may register a session.",
        ));
    }
    let group = linux::session::cgroup(std::process::id())
        .map_err(|_| ApiError::new("SESSION_IDENTITY", "Cannot read the root's kernel cgroup."))?;
    if group != value(fields, "ControlGroup") || !group.ends_with(&format!("/{unit}")) {
        return Err(ApiError::new(
            "SESSION_IDENTITY",
            "The root is not in the expected manager-owned cgroup.",
        ));
    }
    let boot =
        linux::boot_id().map_err(|_| ApiError::new("SESSION_IDENTITY", "Kernel boot identity is unavailable."))?;
    let root = linux::inspect(std::process::id())
        .map_err(|_| ApiError::new("SESSION_IDENTITY", "Cannot inspect the session root."))?
        .filter(|root| root.owned())
        .ok_or_else(|| ApiError::new("SESSION_IDENTITY", "Session root credentials are invalid."))?
        .identity(&boot);
    Ok(Receipt {
        v: 1,
        id: id.into(),
        unit,
        invocation_id: value(fields, "InvocationID").into(),
        root,
        cgroup: group,
    })
}

pub(crate) fn stop(state_dir: &Path, id: &str) -> Result<(), ApiError> {
    let entry = registry::one(state_dir, id)?;
    let receipt = &entry.receipt;
    let boot =
        linux::boot_id().map_err(|_| ApiError::new("SESSION_IDENTITY", "Kernel boot identity is unavailable."))?;
    let properties = manager::properties(std::slice::from_ref(&receipt.unit), manager::BUDGET)?;
    let fields = properties
        .get(&receipt.unit)
        .ok_or_else(|| ApiError::new("SESSION_MANAGER", "Session unit is missing."))?;
    if matches!(state(receipt, fields, &boot)?, State::Complete) {
        if !root_gone(&receipt.root, &boot)? {
            return Err(ApiError::new(
                "SESSION_IDENTITY",
                "Session unit completed but its original root is still alive.",
            ));
        }
        return entry.remove();
    }
    let deadline = Instant::now() + Duration::from_secs(6);
    // A failed stop request is never converted into success without verifying both postconditions below.
    let requested = manager::request_stop(&receipt.unit, manager::BUDGET);
    loop {
        let remaining = deadline
            .checked_duration_since(Instant::now())
            .ok_or_else(|| match &requested {
                Err(error) => ApiError::new(
                    error.code,
                    format!("{} Session completion was not confirmed.", error.message),
                ),
                Ok(false) => ApiError::new(
                    "SESSION_MANAGER",
                    "Manager rejected stop; session completion was not confirmed.",
                ),
                Ok(true) => ApiError::new(
                    "TIMEOUT",
                    "Session stop did not confirm an empty cgroup before its deadline.",
                ),
            })?;
        let queried = manager::properties(std::slice::from_ref(&receipt.unit), remaining.min(manager::BUDGET))?;
        let fields = queried
            .get(&receipt.unit)
            .ok_or_else(|| ApiError::new("SESSION_MANAGER", "Session unit is missing."))?;
        if value(fields, "LoadState") != "not-found" && value(fields, "InvocationID") != receipt.invocation_id {
            return Err(ApiError::new(
                "STALE_IDENTITY",
                "Session activation changed during stop.",
            ));
        }
        if root_gone(&receipt.root, &boot)? && empty(&receipt.cgroup)? {
            return entry.remove();
        }
        std::thread::sleep(Duration::from_millis(20));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn root_lifetime_and_group_cleanup_policy_are_required_together() {
        let fields = [
            ("LoadState", "loaded"),
            ("Transient", "yes"),
            ("Type", "exec"),
            ("ExitType", "main"),
            ("KillMode", "control-group"),
            ("SendSIGKILL", "yes"),
            ("TimeoutStopUSec", "2s"),
            ("Restart", "no"),
            ("RemainAfterExit", "no"),
            ("Delegate", "no"),
            ("KillSignal", "15"),
            ("FinalKillSignal", "9"),
        ]
        .into_iter()
        .map(|(key, value)| (key.into(), value.into()))
        .collect::<Fields>();
        // Real systemctl show --all output omits the two empty Exec* arrays.
        assert!(policy(&fields).is_ok());
        for key in fields.keys() {
            let mut missing = fields.clone();
            missing.remove(key);
            assert!(policy(&missing).is_err(), "Missing scalar {key} was accepted.");
        }
        for key in ["ExecStop", "ExecStopPost"] {
            let mut explicit_empty = fields.clone();
            explicit_empty.insert(key.into(), String::new());
            assert!(policy(&explicit_empty).is_ok());
        }
        for (key, bad) in [
            ("KillMode", "process"),
            ("ExitType", "cgroup"),
            ("SendSIGKILL", "no"),
            ("TimeoutStopUSec", "infinity"),
            ("Transient", "no"),
            ("ExecStop", "arbitrary command"),
            ("ExecStopPost", "arbitrary command"),
        ] {
            let mut changed = fields.clone();
            changed.insert(key.into(), bad.into());
            assert!(policy(&changed).is_err());
        }
    }
}
