//! Optional private recording of one authorized producer window.
//! Only Writer and History do I/O. Run them on host workers.
mod budget;
mod buffer;
mod capture;
mod history;
mod store;

pub use crate::budget::{Budget, Usage};
pub use capture::{Capture, Pending};
pub use history::{Authority, History, Part, Summary, Validation};
pub use store::{Step, Writer};

use crate::budget::Permit;
use crate::{
    read::trace::Execution,
    source::{Attempt, Channel, End},
};
use serde::{Deserialize, Serialize};
use std::{path::PathBuf, sync::Arc};

const BATCH: usize = 64 * 1024;
const MAX_FRAMES: usize = 2048;
const MAX_EDGE: usize = 4 * 1024 * 1024;
const EVENT_BYTES: usize = 8 * 1024 * 1024;
const CHANNELS: [Channel; 3] = [Channel::Stdout, Channel::Stderr, Channel::Pty];

/// Failures belong only to this copy. Never translate into a process outcome.
#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    /// Unauthorized or revoked.
    Denied,
    /// Only the origin can authorize this action.
    Reconnect,
    /// Copy retention ended.
    Expired,
    /// Insufficient capacity, including a busy worker pool.
    Limit,
    /// Invalid source, identity, sequence or coverage.
    Invalid,
    /// The writer has stopped accepting input.
    Stopped,
    /// Private storage or sync failed.
    Storage,
    /// A referenced interval is not available.
    Missing,
    /// The host must retry removal of expired material.
    CleanupPending,
}
impl From<std::io::Error> for Error {
    fn from(_: std::io::Error) -> Self {
        Self::Storage
    }
}
impl From<serde_json::Error> for Error {
    fn from(_: serde_json::Error) -> Self {
        Self::Invalid
    }
}
type Result<T> = std::result::Result<T, Error>;

/// Stable identity selected by the trusted local catalog. Never resolved by recency.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Key {
    /// Unique recording ID, also the Inspector stream.
    pub copy: String,
    /// Original source, target, session and execution.
    pub attempt: Attempt,
}
/// Extra grant for one output channel. No input or intermediate pipe is representable.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct Output {
    /// Authorized source.
    pub channel: Channel,
    /// Bytes per extremity.
    pub edge: usize,
    /// First authorized offset, or unknown for a late join.
    pub start: Option<u64>,
    /// Source loss counter at admission if known.
    pub dropped: Option<u64>,
}
/// Effective grant supplied by the origin. Absence of a grant means off.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Policy {
    /// Exact catalog key.
    pub key: Key,
    /// Authorized original metadata.
    pub execution: Execution,
    /// Original request, when disclosed.
    pub request: Option<String>,
    /// Original mission, when disclosed.
    pub mission: Option<String>,
    /// Earliest permitted event sequence. None records unknown initial coverage.
    pub first: Option<u64>,
    /// Exclusive end of local retention in Unix milliseconds.
    pub expires: u64,
    /// Additional permissions. Empty is events only.
    pub outputs: Vec<Output>,
}
impl Policy {
    /// An explicit events-only grant, prepared before the first event.
    pub fn events(key: Key, execution: Execution, expires: u64) -> Self {
        Self {
            key,
            execution,
            expires,
            request: None,
            mission: None,
            first: Some(1),
            outputs: vec![],
        }
    }
    fn check(&self) -> Result<usize> {
        let a = &self.key.attempt;
        if self.key.copy.is_empty()
            || a.origin.is_empty()
            || Attempt::from_trace(&a.origin, &self.execution) != *a
            || self.first.is_some_and(|x| x == 0 || x >= 1 << 53)
            || self.outputs.len() > 3
            || serde_json::to_vec(self)?.len() > 8192
        {
            return Err(Error::Invalid);
        }
        let mut edges = 0;
        for (i, g) in self.outputs.iter().enumerate() {
            if g.edge == 0 || g.edge > MAX_EDGE || self.outputs[..i].iter().any(|t| t.channel == g.channel) {
                return Err(Error::Invalid);
            }
            edges += 2 * g.edge;
        }
        Ok(edges)
    }
}
/// Confirmed coverage. A valid close can still contain known cuts or interruptions.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Coverage {
    /// Enabled channel.
    pub channel: Channel,
    /// Next delivered-stream offset.
    pub next: Option<u64>,
    /// Origin drop count, independent of delivered offsets.
    pub lost: Option<u64>,
    /// Bytes unavailable to this cursor.
    pub lag: u64,
    /// Authorized bytes omitted by the size policy.
    pub cut: u64,
    /// Source end, independent of process exit.
    pub end: End,
    /// Pending output was withdrawn.
    pub revoked: bool,
}
#[derive(Clone, Serialize, Deserialize, Debug)]
struct Finish {
    events: End,
    outputs: Vec<Coverage>,
    result: Option<String>,
}
/// Keep one catalog entry per private directory, including while removal is pending.
/// The host supplies a stable, private parent and restores retained entries at startup.
#[derive(Clone)]
pub struct Recording(Arc<Entry>);
struct Entry {
    directory: PathBuf,
    policy: Policy,
    budget: Budget,
    _disk: Permit,
}
impl Recording {
    /// The host's original effective policy, available before any drain.
    pub fn policy(&self) -> &Policy {
        &self.0.policy
    }
    /// The reserved private location, never derived from an event or an ID.
    pub fn directory(&self) -> &std::path::Path {
        &self.0.directory
    }
}
