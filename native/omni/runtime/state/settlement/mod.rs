//! Evidence needed to retire one admission, including partial pipeline launches.
//!
//! The origin must first verify the owner, generation and attempt of the
//! supervisor proof. An exit, lost channel or observed EOF is never such a proof.

use std::collections::BTreeSet;

/// Terminal facts correlated by the origin with a particular creation attempt.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Evidence {
    /// Dispatch was definitively fenced, or the supervisor confirmed spawn failed.
    NoSpawn {
        /// Origin-local, unique admission number, not a PID.
        obligation: u64,
        /// Zero-based declared order, independent of launch order.
        position: u32,
    },
    /// The supervisor confirmed cleanup of the exact tree belonging to this stage.
    Stopped {
        /// Origin-local, unique admission number, not a PID.
        obligation: u64,
        /// Zero-based declared order, independent of launch order.
        position: u32,
    },
}

/// Reorder and deduplicate facts without allocating for unobserved stages.
#[derive(Debug, Default)]
pub(crate) struct Progress {
    resolved: BTreeSet<u32>,
}

impl Progress {
    pub(crate) fn pending_position(&self, id: u64, positions: u32, evidence: Evidence) -> Option<u32> {
        let (source, position) = match evidence {
            Evidence::NoSpawn { obligation, position } | Evidence::Stopped { obligation, position } => {
                (obligation, position)
            }
        };
        (source == id && position < positions && !self.resolved.contains(&position)).then_some(position)
    }

    pub(crate) fn is_last(&self, positions: u32) -> bool {
        self.resolved.len() as u64 + 1 == u64::from(positions)
    }

    pub(crate) fn record(&mut self, position: u32) {
        self.resolved.insert(position);
    }
}
