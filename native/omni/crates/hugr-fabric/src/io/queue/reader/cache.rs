//! Reuses at most two idle output readers; every active pipe still has its own blocking thread.

#[cfg(test)]
mod tests;

use std::io;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError, mpsc};
use std::thread;

use crate::error::Error;
use crate::io::queue::STACK;

type Job = Box<dyn FnOnce() + Send>;
const IDLE: usize = 2;
static CACHE: Cache = Cache::new();

pub(super) fn start(job: impl FnOnce() + Send + 'static) -> Result<(), Error> {
    CACHE.dispatch(Box::new(job), |job| {
        thread::Builder::new()
            .name("hugr-fabric-out".into())
            .stack_size(STACK)
            .spawn(move || CACHE.work(job))
            .map(|_| ())
    })
}

struct Cache {
    home: AtomicU32,
    idle: Mutex<Vec<mpsc::SyncSender<Job>>>,
    #[cfg(test)]
    changed: std::sync::Condvar,
}

impl Cache {
    const fn new() -> Cache {
        Cache {
            home: AtomicU32::new(0),
            idle: Mutex::new(Vec::new()),
            #[cfg(test)]
            changed: std::sync::Condvar::new(),
        }
    }

    /// No inherited mutex, channel or lazy initializer is touched before checking the creator PID.
    fn at_home(&self) -> Result<(), Error> {
        let me = std::process::id();
        let mut home = self.home.load(Ordering::Acquire);
        if home == 0 {
            home = match self.home.compare_exchange(0, me, Ordering::AcqRel, Ordering::Acquire) {
                Ok(_) => me,
                Err(home) => home,
            };
        }
        if home != me {
            return Err(Error::forked_client(home, me));
        }
        Ok(())
    }

    fn lock(&self) -> MutexGuard<'_, Vec<mpsc::SyncSender<Job>>> {
        self.idle.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn dispatch(&self, mut job: Job, create: impl FnOnce(Job) -> io::Result<()>) -> Result<(), Error> {
        self.at_home()?;
        // A failed handoff returns ownership. Even a stale/full idle entry cannot lose the new pipe,
        // block its caller or put it behind another active reader.
        for _ in 0..IDLE {
            let Some(worker) = self.lock().pop() else { break };
            match worker.try_send(job) {
                Ok(()) => return Ok(()),
                Err(mpsc::TrySendError::Disconnected(returned) | mpsc::TrySendError::Full(returned)) => job = returned,
            }
        }
        // No idle reader: create another rather than limit the number of independently drained pipes.
        create(job).map_err(|e| Error::io_thread("an output reader", &e))
    }

    fn work(&self, mut job: Job) {
        loop {
            // FnOnce consumes its captures, including File and Shared, before this reader is offered
            // again. Dropping a child never waits for this worker or touches the cache.
            job();
            if self.at_home().is_err() {
                return;
            }
            let (ready, next) = mpsc::sync_channel(1);
            {
                let mut idle = self.lock();
                if idle.len() >= IDLE {
                    return;
                }
                idle.push(ready);
                #[cfg(test)]
                self.changed.notify_all();
            }
            // No timeout: retirement cannot race a successful handoff. Only idle workers wait here.
            job = match next.recv() {
                Ok(job) => job,
                Err(_) => return,
            };
        }
    }
}
