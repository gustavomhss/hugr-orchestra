//! Fixed reservations. A transferred batch stays charged to its original lease.
use super::*;
use std::sync::atomic::{AtomicUsize, Ordering};

/// C2 resources in use or allowed. Payload accounting is separate from process RSS.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Usage {
    /// Reserved buffer and index bytes.
    pub memory: usize,
    /// Reserved private file bytes.
    pub disk: usize,
    /// Active operations.
    pub io: usize,
}
struct Counter {
    limit: usize,
    used: AtomicUsize,
}
impl Counter {
    fn new(limit: usize) -> Arc<Self> {
        Arc::new(Self {
            limit,
            used: AtomicUsize::new(0),
        })
    }
    fn take(self: &Arc<Self>, n: usize) -> Result<Permit> {
        self.used
            .fetch_update(Ordering::Relaxed, Ordering::Relaxed, |u| {
                u.checked_add(n).filter(|x| *x <= self.limit)
            })
            .map_err(|_| Error::Limit)?;
        Ok(Permit(self.clone(), n))
    }
    fn read(&self) -> usize {
        self.used.load(Ordering::Relaxed)
    }
}
pub(super) struct Permit(Arc<Counter>, usize);
impl Drop for Permit {
    fn drop(&mut self) {
        self.0.used.fetch_sub(self.1, Ordering::Relaxed);
    }
}
/// Share one budget across admissions and worker operations. No global disk lock.
#[derive(Clone)]
pub struct Budget {
    memory: Arc<Counter>,
    disk: Arc<Counter>,
    io: Arc<Counter>,
}
impl Budget {
    /// Configure all three limits before admitting producers.
    pub fn new(limit: Usage) -> Self {
        Self {
            memory: Counter::new(limit.memory),
            disk: Counter::new(limit.disk),
            io: Counter::new(limit.io),
        }
    }
    /// Current charges including work in transit.
    pub fn usage(&self) -> Usage {
        Usage {
            memory: self.memory.read(),
            disk: self.disk.read(),
            io: self.io.read(),
        }
    }
    pub(super) fn worker(&self) -> Result<Permit> {
        self.io.take(1)
    }
    pub(super) fn memory(&self, n: usize) -> Result<Permit> {
        self.memory.take(n)
    }
    /// Reserve a catalog entry, including a retained copy after a restart.
    /// The trusted catalog supplies the original grant independently of the files.
    pub fn retain(&self, directory: PathBuf, policy: Policy) -> Result<Recording> {
        let edges = policy.check()?;
        // Event bytes, raw edges, maximum frame/fragment headers, index, metadata and seal.
        let disk = self.disk.take(EVENT_BYTES + edges + 2 * 1024 * 1024)?;
        Ok(Recording(Arc::new(Entry {
            directory,
            policy,
            budget: self.clone(),
            _disk: disk,
        })))
    }
    /// Off returns immediately. Enabled admission never touches the filesystem.
    pub fn start(
        &self,
        directory: PathBuf,
        policy: Option<Policy>,
        now: u64,
    ) -> Result<Option<(Recording, Capture, Writer)>> {
        let Some(p) = policy else { return Ok(None) };
        if p.expires <= now {
            return Err(Error::Expired);
        }
        if self.io.limit == 0 {
            return Err(Error::Limit);
        }
        let recording = self.retain(directory, p)?;
        let (capture, writer) = capture::prepare(&recording)?;
        Ok(Some((recording, capture, writer)))
    }
}
