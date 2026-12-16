//! In-memory admission of a whole command, service instance or pipeline.
//!
//! The origin owns one ledger, derives trusted scopes and serializes short
//! decisions. It performs journal operations between calls, never under a lock.
//! No method here starts work, writes a record, or creates an execution ID.

mod capacity;
mod demand;
pub(crate) use demand::{Demand, Protection};
mod request;
#[cfg(test)]
mod tests;

pub use capacity::{Balance, Budget};
pub use request::{Check, Coverage, Debit, Limit, Request, Reservation};

use crate::state::settlement::{Evidence, Progress};
use capacity::Account;
use std::collections::HashMap;
use std::sync::Arc;

/// Admission failure. Only temporary contention is a reason to await a free slot.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Denial {
    /// Invalid or incomplete charge, scope or policy.
    Invalid,
    /// The named scope is temporarily busy.
    Capacity(String),
    /// Even an empty budget cannot admit the request.
    ExceedsBudget(String),
    /// The origin already used this obligation number or a newer one.
    Duplicate,
    /// A mandatory native condition lacks evidence of exact support.
    UnsupportedLimit,
    /// The corresponding reservation cannot be dispatched.
    Stale,
    /// Cancellation won before dispatch.
    Cancelled,
    /// Total deadline exhausted.
    Expired,
    /// Mission binding changed, including a change away and back.
    MissionChanged,
}

#[derive(Debug)]
enum Phase {
    Reserved,
    Prevented,
    Dispatched(Progress),
}

#[derive(Debug)]
struct Held {
    debit: Debit,
    phase: Phase,
}

/// Single-origin admission state. Instances do not share balances.
#[derive(Debug)]
pub struct Ledger {
    accounts: HashMap<String, Account>,
    active: HashMap<u64, Held>,
    last_id: u64,
    supported: Vec<(Coverage, Limit)>,
}

impl Ledger {
    /// Create a slots-only ledger with no protected slots.
    pub fn new(scopes: impl IntoIterator<Item = (String, u64)>) -> Result<Self, Denial> {
        Self::with_budgets(scopes.into_iter().map(|(key, slots)| (key, Budget::slots(slots))))
    }

    /// Reject duplicate or invalid policy identities instead of shadowing a limit.
    pub fn with_budgets(scopes: impl IntoIterator<Item = (String, Budget)>) -> Result<Self, Denial> {
        let mut accounts = HashMap::new();
        for (name, budget) in scopes {
            if name.is_empty() || accounts.insert(name, Account::new(budget)?).is_some() {
                return Err(Denial::Invalid);
            }
        }
        if accounts.is_empty() {
            return Err(Denial::Invalid);
        }
        Ok(Self {
            accounts,
            active: HashMap::new(),
            last_id: 0,
            supported: Vec::new(),
        })
    }

    pub(crate) fn add_budget(&mut self, scope: String, budget: Budget) -> Result<(), Denial> {
        if scope.is_empty() || self.accounts.contains_key(&scope) {
            return Err(Denial::Invalid);
        }
        self.accounts.insert(scope, Account::new(budget)?);
        Ok(())
    }

    /// Snapshot all charges and protected capacity in stable scope order.
    pub fn balances(&self) -> Vec<Balance> {
        let mut balances: Vec<_> = self
            .accounts
            .iter()
            .map(|(scope, a)| a.balance(scope.clone()))
            .collect();
        balances.sort_unstable_by(|a, b| a.scope.cmp(&b.scope));
        balances
    }

    /// Background ceiling and currently available units, including protection.
    pub fn room(&self, scope: &str) -> Option<(u64, u64)> {
        self.accounts.get(scope).map(Account::room)
    }

    /// Replace the exact conditions supported by this ledger's destination.
    /// Unknown capabilities are omitted. Actual application is a separate Core fact.
    pub fn set_supported_limits(&mut self, supported: Vec<(Coverage, Limit)>) {
        self.supported = supported;
    }

    /// Restore one unresolved prior-owner charge without granting a launch
    /// right. Recovery must deduplicate journal rows by obligation first.
    pub fn restore_slots(&mut self, scopes: &[String]) -> Result<(), Denial> {
        self.restore(scopes, None, None)
    }

    /// Restore all historical charges together. No new launch right is created.
    pub fn restore(
        &mut self,
        scopes: &[String],
        cpu: Option<std::num::NonZeroU64>,
        memory: Option<std::num::NonZeroU64>,
    ) -> Result<(), Denial> {
        if scopes.is_empty() {
            return Err(Denial::Invalid);
        }
        let mut updates = Vec::with_capacity(scopes.len());
        for (i, scope) in scopes.iter().enumerate() {
            if scopes[..i].contains(scope) {
                return Err(Denial::Invalid);
            }
            let next = self.accounts.get(scope).ok_or(Denial::Invalid)?.recover(
                scope,
                cpu.map(std::num::NonZeroU64::get),
                memory.map(std::num::NonZeroU64::get),
            )?;
            updates.push((scope, next));
        }
        for (scope, next) in updates {
            if let Some(account) = self.accounts.get_mut(scope) {
                account.used = next;
            }
        }
        Ok(())
    }

    /// All free slots, including any still protected for interactive use.
    pub fn available(&self, scope: &str) -> Option<u64> {
        self.accounts.get(scope).map(Account::available)
    }

    fn validate(&self, request: &Request, check: Check<'_>) -> Result<(), Denial> {
        check.validate(request)?;
        if request
            .limits
            .iter()
            .any(|limit| !self.supported.contains(&(request.coverage(), *limit)))
        {
            return Err(Denial::UnsupportedLimit);
        }
        Ok(())
    }

    /// Preview every scope before taking any capacity. While the journal is
    /// pending, competing requests already see this debit, never a partial one.
    pub fn reserve(&mut self, request: Request, check: Check<'_>) -> Result<Debit, Denial> {
        if !request.valid() {
            return Err(Denial::Invalid);
        }
        if request.id() <= self.last_id {
            return Err(Denial::Duplicate);
        }
        self.validate(&request, check)?;
        let mut updates = Vec::with_capacity(request.scopes().len());
        let mut wait = None;
        for scope in request.scopes() {
            let account = self.accounts.get(scope).ok_or(Denial::Invalid)?;
            match account.preview(scope, &request) {
                Ok(next) => updates.push((scope, next)),
                Err(denial @ Denial::Capacity(_)) => {
                    // A later permanent failure takes precedence over waiting.
                    wait.get_or_insert(denial);
                }
                Err(denial) => return Err(denial),
            }
        }
        if let Some(reason) = wait {
            return Err(reason);
        }
        for (scope, next) in updates {
            // Scope identities are fixed for this ledger. All entries were
            // validated under the same exclusive borrow above.
            if let Some(account) = self.accounts.get_mut(scope) {
                account.used = next;
            }
        }
        self.last_id = request.id();
        let debit = Debit(Arc::new(request));
        self.active.insert(
            debit.id(),
            Held {
                debit: debit.clone(),
                phase: Phase::Reserved,
            },
        );
        Ok(debit)
    }

    /// Call only after durable confirmation. A successful call consumes the
    /// dispatch right, even when the supervisor never returns a response.
    pub fn authorize(&mut self, debit: &Debit, check: Check<'_>) -> Result<(), Denial> {
        let decision = self.validate(debit.request(), check);
        let held = self
            .active
            .get_mut(&debit.id())
            .filter(|h| h.debit == *debit && matches!(h.phase, Phase::Reserved))
            .ok_or(Denial::Stale)?;
        // A losing dispatch must never recover its right even if a caller
        // later supplies an older snapshot, or carrying out the abort fails.
        held.phase = if decision.is_ok() {
            Phase::Dispatched(Progress::default())
        } else {
            Phase::Prevented
        };
        decision
    }

    /// Undo a reservation only before dispatch and after the journal is known
    /// to carry no outstanding obligation. Uncertain commits must remain held.
    #[must_use]
    pub fn abort(&mut self, debit: &Debit) -> bool {
        if !self
            .active
            .get(&debit.id())
            .is_some_and(|held| held.debit == *debit && !matches!(held.phase, Phase::Dispatched(_)))
        {
            return false;
        }
        self.release(debit);
        true
    }

    fn resolve(&self, debit: &Debit, evidence: Evidence) -> Option<(u32, bool)> {
        let held = self.active.get(&debit.id()).filter(|held| held.debit == *debit)?;
        let Phase::Dispatched(progress) = &held.phase else {
            return None;
        };
        let count = debit.request().positions();
        let position = progress.pending_position(debit.id(), count, evidence)?;
        Some((position, progress.is_last(count)))
    }

    /// Does this fact complete the entire set? The origin must persist that
    /// retirement before applying a final proof. A failed commit gives no credit.
    pub fn would_settle(&self, debit: &Debit, evidence: Evidence) -> bool {
        self.resolve(debit, evidence).is_some_and(|(_, last)| last)
    }

    /// Record a correlated proof. Return true exactly once after the last one,
    /// when capacity can be reconsidered. Irrelevant or duplicate facts are inert.
    #[must_use]
    pub fn settle(&mut self, debit: &Debit, evidence: Evidence) -> bool {
        let Some((position, last)) = self.resolve(debit, evidence) else {
            return false;
        };
        if last {
            self.release(debit);
        } else if let Some(Held {
            phase: Phase::Dispatched(progress),
            ..
        }) = self.active.get_mut(&debit.id())
        {
            progress.record(position);
        }
        last
    }

    fn release(&mut self, debit: &Debit) {
        self.active.remove(&debit.id());
        for scope in debit.scopes() {
            if let Some(account) = self.accounts.get_mut(scope) {
                account.release(debit.request());
            }
        }
    }
}
