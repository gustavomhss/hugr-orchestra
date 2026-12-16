//! Producer-bound files and exclusive delivery. Run filesystem operations on workers.
//! The host owns directory custody, policy and the durable request. No process is started here.
mod files;
mod preserve;
mod publish;
pub mod request;

use super::verify::{self, Usage, Version};
use crate::{
    Access,
    budget::{Budget, Permit},
};
use files::{Directory, Private};
pub use preserve::{Asset, Finalized, Retention};
pub use publish::{Batch, Delivery, Effect, Output, Target};
use std::{
    fs::{self, File},
    io,
    path::{Path, PathBuf},
    sync::Mutex,
};

/// Bounded output set for one local request.
pub const MAX_OUTPUTS: usize = 32;
/// A local error carries no path, argument or file contents.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Error {
    /// Verification or authorization failed. The B1 cause is preserved.
    Verify(verify::Error),
    /// Proven end of the validity period.
    Expired,
    /// Absent producer, directory or volume guarantee.
    Unsupported,
    /// A final name was already present, even if identical.
    Occupied,
    /// Invalid or duplicate destination.
    Destination,
    /// Shared memory, disk, handle or worker capacity unavailable.
    Limit,
    /// Failed to prepare the private copy.
    Storage,
    /// Origin cancelled the remaining work.
    Cancelled,
    /// The origin cannot establish the effect. Consult the original request.
    Unknown,
}
impl From<crate::budget::Limit> for Error {
    fn from(_: crate::budget::Limit) -> Self {
        Self::Limit
    }
}
impl From<verify::Error> for Error {
    fn from(e: verify::Error) -> Self {
        Self::Verify(e)
    }
}
impl From<io::Error> for Error {
    fn from(_: io::Error) -> Self {
        Self::Storage
    }
}
type Result<T> = std::result::Result<T, Error>;

/// Scope checked for the authenticated caller and the exact producer version.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action<'a> {
    /// Retain a private copy.
    Preserve,
    /// Inspect historical bytes.
    Read,
    /// Prepare this destination privately.
    Prepare(&'a Path),
    /// Authorize the creation of one final name.
    Publish(&'a Path),
}
/// Implemented by the embedding host for the current reader or admitted request.
/// A previous decision cannot authorize a later operation.
pub trait Authority {
    /// Trusted current Unix time in milliseconds.
    fn now(&self) -> u64;
    /// Stop before initiating the next effect.
    fn cancelled(&self) -> bool {
        false
    }
    /// Include the current principal, deadline, cancellation and origin policy.
    fn check(&self, version: Version<'_>, action: Action<'_>) -> Access;
}
/// A stable, host-exclusive private directory on a local volume. Keep this owner
/// and the common budget alive until all pending removals have succeeded.
pub struct Depot {
    root: Directory,
    budget: Budget,
    pending: Mutex<Vec<files::Owned>>,
}
impl Depot {
    /// The host guarantees private ACLs and stable ancestors for the lifetime of this depot.
    pub fn new(root: &Path, budget: Budget) -> Result<Self> {
        Ok(Self {
            root: Directory::pin(root, true)?,
            budget,
            pending: Mutex::default(),
        })
    }
    /// Count pending private names. These keep their original quota reservations.
    pub fn pending(&self) -> usize {
        self.pending.lock().unwrap_or_else(|e| e.into_inner()).len()
    }
    /// Retry only known private names. No directory scan or modification of published bytes.
    pub fn retry(&self) -> Result<usize> {
        let _worker = self.budget.worker()?;
        let mut work = std::mem::take(&mut *self.pending.lock().unwrap_or_else(|e| e.into_inner()));
        work.retain(|f| !f.remove(&self.root));
        let mut queue = self.pending.lock().unwrap_or_else(|e| e.into_inner());
        queue.extend(work);
        Ok(queue.len())
    }
}
fn check(a: &impl Authority, v: Version<'_>, op: Action<'_>, until: u64) -> Result<()> {
    if a.cancelled() {
        return Err(Error::Cancelled);
    }
    if a.now() >= until {
        return Err(Error::Expired);
    }
    a.check(v, op).require()?;
    Ok(())
}
fn bytes(v: Version<'_>) -> Result<usize> {
    v.artifact.bytes.try_into().map_err(|_| Error::Limit)
}
