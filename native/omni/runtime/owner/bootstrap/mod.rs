//! The worker holds exclusivity from before SQLite open through its close.

use std::collections::HashMap;
use std::fs::{File, TryLockError};
use std::path::PathBuf;
use tokio::sync::{mpsc, oneshot};

use super::{Error, Receipt};
use crate::admission::budget::{Budget, Debit, Ledger};
use crate::execution::Custody;
use crate::storage::journal::Journal;

/// Trusted installation information supplied by the host after verification.
#[derive(Clone)]
pub struct Origin {
    /// Existing private local directory outside the working tree.
    pub directory: PathBuf,
    /// Stable opaque origin ID.
    pub name: String,
    /// Comparison value from REF. WP3 task 3C supplies the active binding.
    /// This is neither the private reference itself nor client authentication.
    pub binding: [u8; 32],
}

/// Reopening must not silently initialize a missing origin.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Opening {
    /// Authorized creation in a new directory only.
    Create,
    /// Require existing database, origin, format, and binding.
    Reopen,
}

pub(crate) struct Worker {
    pub(super) observations: Option<(tokio::runtime::Handle, mpsc::WeakSender<Job>)>,
    pub(crate) ledger: Ledger,
    pub(crate) services: crate::services::Services,
    pub(crate) queue: crate::admission::queue::Pending,
    pub(crate) sessions: crate::state::identity::Sessions,
    pub(crate) active: HashMap<u64, (Debit, Vec<Custody>)>,
    pub(crate) journal: Journal,
    // Dropped last so nobody can reopen during SQLite shutdown.
    _lock: File,
}

impl Worker {
    pub(super) fn lock(origin: &Origin) -> Result<File, Error> {
        if origin.name.is_empty() || !origin.directory.is_absolute() {
            return Err(Error::Incompatible);
        }
        let lock = File::options()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(origin.directory.join("runtime.lock"))?;
        lock.try_lock().map_err(|e| match e {
            TryLockError::WouldBlock => Error::Occupied,
            TryLockError::Error(source) => Error::Io(source),
        })?;
        Ok(lock)
    }

    pub(super) fn new(journal: Journal, mut limits: Vec<(String, Budget)>, lock: File) -> Result<Self, Error> {
        limits.extend(journal.load_budgets()?);
        let ledger = Ledger::with_budgets(limits)?;
        journal.init_queue()?;
        Ok(Self {
            ledger,
            observations: None,
            active: HashMap::new(),
            queue: Default::default(),
            services: Default::default(),
            sessions: journal.load_sessions()?,
            journal,
            _lock: lock,
        })
    }
}

pub(crate) type Job = Box<dyn FnOnce(&mut Worker) + Send>;

/// One active host. Borrow it for operations, including read-only observations.
/// Dropping a pending reply does not revoke work already queued.
pub struct Owner {
    pub(crate) jobs: mpsc::Sender<Job>,
    closed: oneshot::Receiver<()>,
}

impl Owner {
    /// Start the dedicated writer. An independent host must already be running
    /// before it can promise continuity beyond a client's lifetime.
    pub async fn open(origin: Origin, opening: Opening, limits: Vec<(String, u64)>) -> Result<Self, Error> {
        Self::open_with_budgets(
            origin,
            opening,
            limits
                .into_iter()
                .map(|(name, slots)| (name, Budget::slots(slots)))
                .collect(),
        )
        .await
    }

    /// Open a trusted origin with explicit slot and resource budgets.
    pub async fn open_with_budgets(
        origin: Origin,
        opening: Opening,
        limits: Vec<(String, Budget)>,
    ) -> Result<Self, Error> {
        Self::start(move || {
            let lock = Worker::lock(&origin)?;
            let worker = Worker::new(Journal::open(&origin, opening)?, limits, lock)?;
            Ok((worker, ()))
        })
        .await
        .map(|(owner, ())| owner)
    }

    pub(super) async fn start<T: Send + 'static>(
        init: impl FnOnce() -> Result<(Worker, T), Error> + Send + 'static,
    ) -> Result<(Self, T), Error> {
        let (jobs, mut queue) = mpsc::channel::<Job>(64);
        let observations = tokio::runtime::Handle::try_current()
            .ok()
            .map(|runtime| (runtime, jobs.downgrade()));
        let (ready, opened) = oneshot::channel();
        let (finish, closed) = oneshot::channel();
        std::thread::Builder::new()
            .name("fabric-origin".into())
            .spawn(move || {
                let (mut worker, data) = match init() {
                    Ok(worker) => worker,
                    Err(error) => {
                        let _ = ready.send(Err(error));
                        return;
                    }
                };
                worker.observations = observations;
                if ready.send(Ok(data)).is_err() {
                    return;
                }
                while let Some(job) = queue.blocking_recv() {
                    job(&mut worker);
                }
                drop(worker);
                let _ = finish.send(());
            })?;
        let data = opened.await.map_err(|_| Error::Unavailable)??;
        Ok((Self { jobs, closed }, data))
    }

    pub(crate) async fn call<T: Send + 'static>(
        &self,
        job: impl FnOnce(&mut Worker) -> Result<T, Error> + Send + 'static,
    ) -> Result<T, Error> {
        let (finish, reply) = oneshot::channel();
        self.jobs
            .send(Box::new(move |worker| {
                let result = job(worker);
                if matches!(
                    result,
                    Err(Error::Storage(_) | Error::RecoveryRequired | Error::Incompatible)
                ) {
                    worker.journal.recovery_required = true;
                }
                // The client may have left while SQLite was committing. The job
                // and custody finish independently of this observer.
                let _ = finish.send(result);
            }))
            .await
            .map_err(|_| Error::Unavailable)?;
        reply.await.map_err(|_| Error::Unavailable)?
    }

    /// Observe an existing debit without attempting admission or launch.
    pub async fn lookup(&self, key: &str) -> Result<Option<Receipt>, Error> {
        let key = key.to_owned();
        self.call(move |worker| worker.journal.lookup(&key, None)).await
    }

    /// Drain outstanding decisions and wait for the database and lock to close.
    /// The host must stop or reconcile active trees separately.
    pub async fn close(self) -> Result<(), Error> {
        drop(self.jobs);
        self.closed.await.map_err(|_| Error::Unavailable)
    }
}

#[cfg(test)]
mod tests;
