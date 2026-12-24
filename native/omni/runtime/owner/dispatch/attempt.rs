//! Recheck the original live custody on the writer. A late wake-up can never
//! identify a new obligation or resurrect an expired record.
use super::{Custody, Error, Worker};
use crate::owner::{Job, Managed};

/// Persisted facts for a single confirmed program creation.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Attempt {
    /// Original zero-based pipeline position.
    pub position: u32,
    /// Core tree identity within the original owner generation.
    pub tree: String,
    /// True when the owner observed a root result.
    pub root_observed: bool,
    /// Only a native exit code. Missing is never synthetic success.
    pub exit_code: Option<u32>,
    /// Direct tree cleanup proof, independent of the root status.
    pub stopped: bool,
}

impl Worker {
    pub(super) fn follow_start(&self, custody: Custody) {
        let Some((runtime, jobs)) = &self.observations else {
            return;
        };
        let jobs = jobs.clone();
        runtime.spawn(async move {
            let stage = custody.stage();
            if custody.wait_creation().await.is_none() {
                return;
            }
            let Some(jobs) = jobs.upgrade() else { return };
            let register: Job = Box::new(move |worker| {
                if let Some((_, group)) = worker.active.get(&stage.obligation)
                    && let Some(retained) = group.get(stage.position as usize)
                    && (retained.stage() != stage || worker.journal.started(retained).is_err())
                {
                    worker.journal.recovery_required = true;
                }
            });
            let _ = jobs.send(register).await;
        });
    }
}

impl Managed {
    /// Confirmed attempts in ascending pipeline position. An empty list
    /// alone does not establish the absence of an external effect.
    pub async fn attempts(&self, key: &str) -> Result<Vec<Attempt>, Error> {
        let key = key.to_owned();
        self.owner()
            .call(move |worker| {
                let Some(receipt) = worker.journal.lookup(&key, None)? else {
                    return Ok(Vec::new());
                };
                worker.journal.attempts(receipt.obligation)
            })
            .await
    }
}
