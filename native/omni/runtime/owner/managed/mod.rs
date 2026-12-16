//! Internal trusted host entry. No calls on the private path touch this module.
mod history;
mod prepared;
mod run;
pub use prepared::ExecOptions;
#[cfg(test)]
mod tests;

use super::{Error, Origin, Owner, PrivateStore, Receipt, Status, Worker};
use crate::admission::budget::Budget;
use crate::execution::pipeline::Outcome;
use crate::storage::reference;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

/// One authorized origin. Clients observe through a grant, never by opening a DB.
pub struct Managed {
    owner: Arc<Owner>,
    comparison: [u8; 32],
    name: String,
}

/// A result and a receipt describe different facts. A known start does not
/// assert that a command finished or that its external effect succeeded.
#[derive(Clone, Debug)]
pub struct Report {
    /// Last state of the debit.
    pub receipt: Receipt,
    /// True only with a confirmed start.
    pub started: bool,
    /// False means the start remains unknown.
    pub start_known: bool,
    /// An observed running position under this generation's current custody.
    /// Never restored from the journal or inferred from a past start.
    pub live: bool,
    /// Aggregate decision, independent of native exit and output retention.
    pub outcome: Outcome,
    /// Root code, when reported. No synthetic code for missing output.
    pub exit_code: Option<u32>,
    /// Capture of the last exposed output, never written into SQLite.
    pub stdout: Vec<u8>,
    /// Diagnostic bytes for the command.
    pub stderr: Vec<u8>,
    /// Availability and completeness are independent.
    pub output_available: bool,
    /// False for an interrupted, truncated, or absent capture.
    pub output_complete: bool,
    /// Confirmed cancellation.
    pub cancelled: bool,
    /// The total deadline was exhausted.
    pub timed_out: bool,
}

impl Report {
    // These codes are shared by the private wire and the journal, independent
    // of enum layout. A legacy root code cannot determine aggregate success.
    pub(crate) fn outcome_code(&self) -> u8 {
        match self.outcome {
            Outcome::Unknown => 0,
            Outcome::Success => 1,
            Outcome::Failure => 2,
            Outcome::Cancelled => 3,
            Outcome::Timeout => 4,
            Outcome::OutputLimit => 5,
        }
    }

    pub(crate) fn restore_outcome(&mut self, code: Option<u8>) -> Result<(), Error> {
        self.outcome = match code {
            None if self.cancelled => Outcome::Cancelled,
            None if self.timed_out => Outcome::Timeout,
            None | Some(0) => Outcome::Unknown,
            Some(1) => Outcome::Success,
            Some(2) => Outcome::Failure,
            Some(3) => Outcome::Cancelled,
            Some(4) => Outcome::Timeout,
            Some(5) => Outcome::OutputLimit,
            _ => return Err(Error::Incompatible),
        };
        if self.cancelled != (self.outcome == Outcome::Cancelled)
            || self.timed_out != (self.outcome == Outcome::Timeout)
        {
            return Err(Error::Incompatible);
        }
        Ok(())
    }

    pub(crate) fn receipt_only(receipt: Receipt) -> Self {
        Self {
            receipt,
            started: false,
            start_known: receipt.status == Status::Prevented,
            live: false,
            outcome: Outcome::Unknown,
            exit_code: None,
            stdout: vec![],
            stderr: vec![],
            output_available: false,
            output_complete: false,
            cancelled: false,
            timed_out: false,
        }
    }
}

/// Input from the trusted host. The same timeout covers waiting and execution.
#[derive(Clone, Debug, Default)]
pub struct RunOptions {
    /// Total elapsed time, including admission.
    pub timeout: Option<Duration>,
    /// Active session by immutable ID.
    pub session: Option<String>,
    /// Priority authorized by the host.
    pub interactive: bool,
}

impl Managed {
    /// Open or initialize a private local directory. Caller must already have
    /// host authority over the installation. The path provides no rights.
    pub async fn open(directory: PathBuf, name: String, slots: u64) -> Result<Self, Error> {
        Self::local(directory, name, slots, true).await
    }

    /// Require an existing active installation, with no creation fallback.
    pub async fn reopen(directory: PathBuf, name: String, slots: u64) -> Result<Self, Error> {
        Self::local(directory, name, slots, false).await
    }

    #[cfg(any(target_os = "linux", target_os = "macos", windows))]
    async fn local(directory: PathBuf, name: String, slots: u64, create: bool) -> Result<Self, Error> {
        if name.is_empty() || slots == 0 || !directory.is_absolute() {
            return Err(Error::Incompatible);
        }
        let path = directory.clone();
        let store = tokio::task::spawn_blocking(move || reference::Directory::open(path, create))
            .await
            .map_err(|_| Error::Unavailable)??;
        Self::with_store(directory, name, slots, store, create).await
    }

    #[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
    async fn local(_: PathBuf, _: String, _: u64, _: bool) -> Result<Self, Error> {
        // No downgrade to plaintext files when Keychain or DPAPI is unavailable.
        Err(Error::Unavailable)
    }

    /// Authorized host-specific storage, for example a Keychain or DPAPI
    /// adapter. The caller supplies a private directory already created.
    pub async fn with_store(
        directory: PathBuf,
        name: String,
        slots: u64,
        store: impl PrivateStore,
        create: bool,
    ) -> Result<Self, Error> {
        if slots == 0 {
            return Err(Error::Incompatible);
        }
        let origin = Origin {
            directory,
            name: name.clone(),
            binding: [0; 32],
        };
        let (owner, comparison) = Owner::start(move || {
            let lock = Worker::lock(&origin)?;
            let (mut journal, comparison) = reference::open(origin, &store, create)?;
            journal.tie_destination(store.boot())?;
            let mut worker = Worker::new(journal, vec![("target".into(), Budget::slots(slots))], lock)?;
            for charge in worker.journal.pending()? {
                worker.ledger.restore(&charge.scopes, charge.cpu, charge.memory)?;
            }
            worker.journal.recovery_required = false;
            Ok((worker, comparison))
        })
        .await?;
        Ok(Self {
            owner: Arc::new(owner),
            comparison,
            name,
        })
    }

    /// Trusted host only. The adapter must enforce participant rights.
    pub fn owner(&self) -> &Owner {
        &self.owner
    }

    /// Stable origin ID used alongside the request key before dispatch.
    pub fn origin(&self) -> &str {
        &self.name
    }

    /// Read only. Recovery never starts an execution.
    pub async fn lookup(&self, key: &str) -> Result<Option<Report>, Error> {
        let key = key.to_owned();
        self.owner
            .call(move |w| {
                let Some(receipt) = w.journal.lookup(&key, None)? else {
                    return Ok(None);
                };
                let mut report = w.journal.report(receipt)?;
                w.live_start(&mut report);
                Ok(Some(report))
            })
            .await
    }

    /// Live output readers are independent of command execution and cleanup.
    pub async fn streams(
        &self,
        key: &str,
        position: usize,
    ) -> Result<Option<crate::execution::streams::Streams>, Error> {
        let key = key.to_owned();
        self.owner
            .call(move |w| {
                let Some(r) = w.journal.lookup(&key, None)? else {
                    return Ok(None);
                };
                Ok(w.active
                    .get(&r.obligation)
                    .and_then(|(_, stages)| stages.get(position))
                    .map(|c| c.streams()))
            })
            .await
    }

    /// Wait for exclusive writer release. While an independent job is still
    /// active its own reference preserves the obligation.
    pub async fn close(self) -> Result<(), Error> {
        Arc::try_unwrap(self.owner).map_err(|_| Error::Occupied)?.close().await
    }
}
