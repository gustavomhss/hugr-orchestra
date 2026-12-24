//! Internal, effect-free admission of a closed cohort from one supervisor.
//!
//! A Job may gain a member after the final scan. Consequently this proof is not an atomic
//! authorization to terminate a cohort and is deliberately not connected to a request or effect.

use std::collections::HashSet;
use std::io;
use std::os::windows::io::OwnedHandle;

use super::{Supervisor, selective_stop};

/// An entire Job membership captured by the supervisor, including process creation times.
pub(super) struct TreeSnapshot {
    pub id: u64,
    pub members: Vec<selective_stop::Member>,
}

/// Keeps every admitted identity pinned. Dropping this value performs no process action.
pub(super) struct Admitted {
    handles: Vec<OwnedHandle>,
}

impl Admitted {
    pub(super) fn len(&self) -> usize {
        self.handles.len()
    }
}

impl Supervisor {
    /// No signal is sent. Each Job must still match the supplied closed snapshot after every handle is open.
    pub(super) fn admit_cohort(&mut self, cohort: &[TreeSnapshot]) -> io::Result<Admitted> {
        if cohort.is_empty() {
            return Err(io::Error::other("empty control cohort"));
        }
        let mut trees = HashSet::new();
        let mut members = HashSet::new();
        let mut handles = Vec::new();
        for snapshot in cohort {
            if !trees.insert(snapshot.id) || snapshot.members.is_empty() {
                return Err(io::Error::other("duplicate or empty control tree"));
            }
            let tree = self
                .live(snapshot.id)
                .ok_or_else(|| io::Error::other("unknown control tree"))?;
            if tree.gone || tree.stop.is_some() {
                return Err(io::Error::other("tree is not available for control"));
            }
            let job = tree.inventory_job()?;
            require_same(&snapshot.members, &selective_stop::list(job)?)?;
            for member in &snapshot.members {
                if !members.insert(member.pid) || members.len() > 256 {
                    return Err(io::Error::other("duplicate or oversized control cohort"));
                }
                handles.push(selective_stop::pin(job, member)?);
            }
        }
        for snapshot in cohort {
            let tree = self
                .live(snapshot.id)
                .ok_or_else(|| io::Error::other("unknown control tree"))?;
            if tree.gone || tree.stop.is_some() {
                return Err(io::Error::other("tree is not available for control"));
            }
            require_same(&snapshot.members, &selective_stop::list(tree.inventory_job()?)?)?;
        }
        Ok(Admitted { handles })
    }
}

fn require_same(expected: &[selective_stop::Member], actual: &[selective_stop::Member]) -> io::Result<()> {
    let identities = |members: &[selective_stop::Member]| {
        members
            .iter()
            .map(|member| (member.pid, member.birth))
            .collect::<HashSet<_>>()
    };
    if expected.len() != actual.len() || identities(expected) != identities(actual) {
        return Err(io::Error::other("control cohort membership changed"));
    }
    Ok(())
}
