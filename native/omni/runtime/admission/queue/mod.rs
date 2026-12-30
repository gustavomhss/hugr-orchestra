//! Event-driven waiting on the origin worker. Receivers are observers.
//! No observer owns the pending work or its deadline.

mod host;
mod journal;
mod schedule;
#[cfg(test)]
mod tests;

use super::budget::Denial;
use crate::owner::{Gate, Handoff, Receipt, Submission};
use crate::state::identity::Session;
use std::collections::{HashMap, VecDeque};
use std::time::Instant;
use tokio::sync::{mpsc, watch};

/// Facts about the original request, independent of how long a client waits.
#[derive(Clone, Debug, Default)]
pub struct Options {
    /// Absolute deadline on the owner's monotonic clock.
    pub deadline: Option<Instant>,
    /// Priority already authorized by the host.
    pub interactive: bool,
    /// Session bound to this request, when applicable.
    pub session: Option<String>,
}

/// Measured host pressure. Policies decide which readings count as high or critical.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Signal {
    /// Local memory pressure.
    Memory,
    /// CPU load.
    Load,
    /// Battery policy is active.
    Battery,
}

/// Current observation, including an explicit distinction from unavailable readings.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Pressure {
    /// No pressure policy was configured.
    #[default]
    Disabled,
    /// The observation required by the configured policy is missing.
    Unknown,
    /// No policy threshold was reached.
    Normal,
    /// Defer only background work.
    High(Signal),
    /// Defer all new requests.
    Critical(Signal),
}

impl Pressure {
    pub(super) fn blocks(self, interactive: bool) -> bool {
        match self {
            Self::Disabled | Self::Normal => false,
            Self::High(_) => !interactive,
            Self::Unknown | Self::Critical(_) => true,
        }
    }
}

/// Current reason for waiting. Recomputed whenever a relevant fact changes.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Reason {
    /// This scope cannot currently provide a slot.
    Capacity(String),
    /// The pressure policy prevents a new admission.
    Pressure(Pressure),
    /// A viable older request needs this same free slot.
    Older(String),
    /// A required service lacks a current readiness proof.
    Service(String),
}

/// One observed admission decision. Forwarding alone does not prove execution.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Status {
    /// No partial charge and no dispatch yet.
    Queued(Reason),
    /// Consult the original receipt for facts about creation and cleanup.
    Admitted(Receipt),
    /// Definite policy rejection or withdrawal.
    Denied(Denial),
    /// Inconclusive delivery or storage. Do not resubmit.
    Unavailable,
}

#[derive(Clone)]
enum Target {
    Single(mpsc::Sender<Handoff>),
    Pipeline(u32, mpsc::Sender<Vec<Handoff>>),
}
impl Target {
    fn positions(&self) -> u32 {
        match self {
            Self::Single(_) => 1,
            Self::Pipeline(count, _) => *count,
        }
    }
    fn deliver(self, mut work: Vec<Handoff>) -> bool {
        match self {
            Self::Single(tx) => work.pop().is_some_and(|launch| tx.try_send(launch).is_ok()),
            Self::Pipeline(_, tx) => tx.try_send(work).is_ok(),
        }
    }
}

struct Entry {
    request: Submission,
    reservation: super::budget::Reservation,
    options: Options,
    gate: Box<dyn FnMut() -> Gate + Send>,
    target: Target,
    status: watch::Sender<Status>,
    binding: Option<Session>,
}

impl Entry {
    fn notify(&self, status: Status) {
        self.status.send_if_modified(move |old| {
            if old == &status {
                return false;
            }
            *old = status;
            true
        });
    }
}

/// Queue and immutable submission metadata owned by the origin.
#[derive(Default)]
pub(crate) struct Pending {
    live: HashMap<String, Entry>,
    order: VecDeque<String>,
    pumping: bool,
    pressure: Pressure,
}
