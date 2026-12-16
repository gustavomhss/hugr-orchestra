//! Slot-only command admission. The writer hands off a launch without waiting
//! for the Core or holding a state lock across I/O.

mod attempt;
use super::bootstrap::Worker;
use super::{Error, Owner, Receipt, Status};
use crate::admission::budget::{Check, Coverage, Denial, Request, Reservation};
use crate::execution::{Custody, Launch, Stage};
use crate::state::settlement::Evidence;
pub use attempt::Attempt;
use tokio::sync::mpsc;

/// Internal request normalized by trusted state, not a wire type.
#[derive(Clone)]
pub struct Submission {
    /// Opaque key known to the consumer before submission.
    pub key: String,
    /// Host-supplied authenticated comparison of the complete intent, including
    /// original binding, scopes and options. Never pass the command bytes.
    pub fingerprint: [u8; 32],
    /// Binding under which the original request was made.
    pub version: String,
    /// All scopes derived by the host, each charged one slot.
    pub scopes: Vec<String>,
}

/// Live facts read from the responsible host before reservation and after commit.
pub struct Gate {
    /// Current mission binding of this session.
    pub version: String,
    /// Cancellation has won.
    pub cancelled: bool,
    /// The total deadline is exhausted.
    pub expired: bool,
}

impl Gate {
    /// No cancellation or deadline expiry observed.
    pub fn live(version: impl Into<String>) -> Self {
        Self {
            version: version.into(),
            cancelled: false,
            expired: false,
        }
    }

    fn check(&self) -> Check<'_> {
        Check {
            version: &self.version,
            cancelled: self.cancelled,
            expired: self.expired,
        }
    }
}

/// The receiver belongs to the host's execution worker, independent of clients.
pub struct Handoff {
    /// Shared observation of this exact launch, retained by the writer too.
    pub custody: Custody,
    /// The only launch right for this obligation.
    pub launch: Launch,
}

/// A handoff does not confirm that a command started.
#[derive(Debug, Clone, Copy, Eq, PartialEq)]
pub enum Admission {
    /// A new, committed request reached the execution worker's queue.
    Forwarded(Receipt),
    /// Already known. No launch was sent.
    Existing(Receipt),
}

impl Owner {
    /// Submit a single, slot-only command. The gate must provide fresh facts
    /// without blocking. It may be sampled twice. Losing the reply after enqueue
    /// does not cancel delivery to the execution worker.
    pub async fn submit(
        &self,
        request: Submission,
        gate: impl FnMut() -> Gate + Send + 'static,
        target: mpsc::Sender<Handoff>,
    ) -> Result<Admission, Error> {
        self.call(move |worker| {
            worker.check_pending(&request)?;
            worker.submit_with_priority(request, gate, target, false)
        })
        .await
    }

    /// Reserve one joint debit and hand off all pipeline positions together.
    pub async fn submit_pipeline(
        &self,
        request: Submission,
        gate: impl FnMut() -> Gate + Send + 'static,
        positions: u32,
        target: mpsc::Sender<Vec<Handoff>>,
    ) -> Result<Admission, Error> {
        self.call(move |worker| {
            worker.check_pending(&request)?;
            worker.dispatch(request, gate, false, positions, move |work| {
                target.try_send(work).is_ok()
            })
        })
        .await
    }

    /// Record and apply proof only from the retained custody for this obligation.
    /// Returns false for an unknown obligation, pending cleanup or a duplicate.
    pub async fn settle(&self, obligation: u64) -> Result<bool, Error> {
        self.call(move |worker| worker.settle(obligation)).await
    }
}

impl Worker {
    pub(crate) fn submit_with_priority(
        &mut self,
        request: Submission,
        gate: impl FnMut() -> Gate,
        target: mpsc::Sender<Handoff>,
        interactive: bool,
    ) -> Result<Admission, Error> {
        self.dispatch(request, gate, interactive, 1, move |mut work| {
            work.pop().is_some_and(|single| target.try_send(single).is_ok())
        })
    }

    pub(crate) fn dispatch(
        &mut self,
        request: Submission,
        gate: impl FnMut() -> Gate,
        interactive: bool,
        positions: u32,
        send: impl FnOnce(Vec<Handoff>) -> bool,
    ) -> Result<Admission, Error> {
        self.dispatch_reserved(request, gate, interactive, positions, Reservation::default(), send)
    }

    pub(crate) fn dispatch_reserved(
        &mut self,
        request: Submission,
        mut gate: impl FnMut() -> Gate,
        interactive: bool,
        positions: u32,
        reservation: Reservation,
        send: impl FnOnce(Vec<Handoff>) -> bool,
    ) -> Result<Admission, Error> {
        if request.key.is_empty() || positions == 0 {
            return Err(Error::Denied(Denial::Invalid));
        }
        if let Some(receipt) = self.journal.lookup(&request.key, Some(&request.fingerprint))? {
            return Ok(Admission::Existing(receipt));
        }
        if self.journal.recovery_required {
            return Err(Error::RecoveryRequired);
        }
        let id = self.journal.high_water.checked_add(1).ok_or(Error::Incompatible)?;
        let mut charge = Request::new(id, request.scopes.clone(), request.version.clone());
        if interactive {
            charge = charge.interactive();
        }
        if positions > 1 {
            charge = charge.pipeline(positions)?;
        }
        let coverage = if positions > 1 {
            Coverage::Pipeline
        } else {
            Coverage::Tree
        };
        self.ledger.set_supported_limits(
            reservation
                .limits
                .iter()
                .copied()
                .filter(|limit| crate::execution::limits::supports(*limit, coverage))
                .map(|limit| (coverage, limit))
                .collect(),
        );
        let debit = self.ledger.reserve(charge.reserve_with(reservation), gate().check())?;
        // Uncertain receipts fence further dispatch even if enqueue catches the error.
        let receipt = match self.journal.record(&request, &debit) {
            Ok(receipt) => receipt,
            Err(error) => {
                self.journal.recovery_required = true;
                return Err(error);
            }
        };
        if let Err(reason) = self.ledger.authorize(&debit, gate().check()) {
            if let Err(e) = self.journal.release(id, Status::Prevented, &[]) {
                self.journal.recovery_required = true;
                return Err(e);
            }
            if !self.ledger.abort(&debit) {
                return Err(Error::RecoveryRequired);
            }
            return Err(reason.into());
        }
        let mut work = Vec::new();
        let mut retained = Vec::new();
        for position in 0..positions {
            let mut custody = Custody::new(Stage {
                owner: receipt.owner,
                obligation: id,
                position,
            });
            let launch = custody.begin().ok_or(Error::RecoveryRequired)?;
            self.follow_start(custody.clone());
            retained.push(custody.clone());
            work.push(Handoff { custody, launch });
        }
        self.active.insert(id, (debit, retained));
        if !send(work) {
            // Failed try_send drops all unconsumed launches before checking the proof.
            if !self.settle(id)? {
                return Err(Error::RecoveryRequired);
            }
            return Err(Error::NotForwarded);
        }
        Ok(Admission::Forwarded(receipt))
    }

    pub(crate) fn settle(&mut self, obligation: u64) -> Result<bool, Error> {
        let Some((debit, retained)) = self.active.get(&obligation) else {
            return Ok(false);
        };
        let mut proofs = Vec::with_capacity(retained.len());
        let mut status = Status::Prevented;
        for (position, custody) in retained.iter().enumerate() {
            let Some(proof) = custody.proof() else { return Ok(false) };
            let stage = proof.stage();
            if stage.owner != self.journal.generation
                || stage.obligation != obligation
                || stage.position as usize != position
            {
                return Err(Error::RecoveryRequired);
            }
            proofs.push(if proof.tree_id().is_some() {
                status = Status::Cleaned;
                Evidence::Stopped {
                    obligation,
                    position: stage.position,
                }
            } else {
                Evidence::NoSpawn {
                    obligation,
                    position: stage.position,
                }
            });
        }
        // No partial settlement before all positions have conclusive evidence.
        let last = proofs.pop().ok_or(Error::RecoveryRequired)?;
        for fact in proofs {
            if self.ledger.settle(debit, fact) {
                return Err(Error::RecoveryRequired);
            }
        }
        if !self.ledger.would_settle(debit, last) {
            return Err(Error::RecoveryRequired);
        }
        if let Err(e) = self.journal.release(obligation, status, retained) {
            self.journal.recovery_required = true;
            return Err(e);
        }
        if !self.ledger.settle(debit, last) {
            return Err(Error::RecoveryRequired);
        }
        self.active.remove(&obligation);
        self.pump_queue();
        Ok(true)
    }
}
