//! Single-writer coordination for one trusted local origin.
//!
//! Internal only. The caller is the responsible host, never an untrusted
//! client. It supplies an already verified private directory and binding.

mod bootstrap;
mod dispatch;
mod managed;
mod recovery;
pub use crate::storage::reference::{Item, PrivateStore};
pub(crate) use bootstrap::{Job, Worker};
pub use managed::{ExecOptions, Managed, Report, RunOptions};
pub use recovery::Boot;

pub use bootstrap::{Opening, Origin, Owner};
pub use dispatch::{Admission, Attempt, Gate, Handoff, Submission};

use crate::admission::budget::Denial;

/// Last durable state of a single-command debit, independent of root exit.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    /// The debit committed. The command may or may not have started.
    Outstanding,
    /// No child was created. Dispatch was fenced or the supervisor rejected creation.
    Prevented,
    /// Custody proved that the tree stopped. No inference about exit code.
    Cleaned,
}

/// Read-only receipt. It grants neither control nor a second dispatch.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Receipt {
    /// Monotone within this origin, across owner restarts.
    pub obligation: u64,
    /// Original owner generation.
    pub owner: u64,
    /// What the journal confirms about this debit.
    pub status: Status,
}

/// Failures on the trusted owner side, before public error translation.
#[derive(Debug)]
pub enum Error {
    /// Another cooperative owner has the lock.
    Occupied,
    /// Failure acquiring the private directory, lock, or worker.
    Io(std::io::Error),
    /// No further effect is safe until the storage state is verified.
    Storage(rusqlite::Error),
    /// The runtime, origin binding, format or durability mode is incompatible.
    Incompatible,
    /// Unknown or incomplete obligations preclude a fresh admission.
    RecoveryRequired,
    /// The original key described a different intention.
    Conflict,
    /// Budget, lifetime, or mission rules prevented dispatch.
    Denied(Denial),
    /// No receiver accepted the launch. No effect was possible.
    NotForwarded,
    /// Core rejected the pipeline before it could begin.
    InvalidPipeline(crate::execution::pipeline::Invalid),
    /// The owner disappeared. An accepted operation may still have executed.
    Unavailable,
}

impl From<std::io::Error> for Error {
    fn from(cause: std::io::Error) -> Self {
        Self::Io(cause)
    }
}

impl From<rusqlite::Error> for Error {
    fn from(cause: rusqlite::Error) -> Self {
        Self::Storage(cause)
    }
}

impl From<Denial> for Error {
    fn from(cause: Denial) -> Self {
        Self::Denied(cause)
    }
}
