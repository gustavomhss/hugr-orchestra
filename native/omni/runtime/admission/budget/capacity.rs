//! Per-scope accounting. A successful preview yields the entire next balance.

use super::{Denial, Request};

/// Effective policy for one scope. CPU and memory are reservations, not measurements.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Budget {
    /// Maximum concurrent charges.
    pub slots: u64,
    /// Number of slots protected from background charges.
    pub reserved_interactive: u64,
    /// Optional ceiling on reserved logical CPU units.
    pub cpu_units: Option<u64>,
    /// Optional ceiling on reserved bytes.
    pub memory_bytes: Option<u64>,
}

impl Budget {
    /// A slot budget with no extra resource requirements.
    pub fn slots(slots: u64) -> Self {
        Self {
            slots,
            reserved_interactive: 0,
            cpu_units: None,
            memory_bytes: None,
        }
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub(super) struct Usage {
    slots: u64,
    background: u64,
    cpu: u64,
    memory: u64,
}

#[derive(Debug)]
pub(super) struct Account {
    budget: Budget,
    pub(super) used: Usage,
}

impl Account {
    pub(super) fn new(budget: Budget) -> Result<Self, Denial> {
        if budget.reserved_interactive > budget.slots {
            return Err(Denial::Invalid);
        }
        Ok(Self {
            budget,
            used: Usage::default(),
        })
    }

    pub(super) fn available(&self) -> u64 {
        self.budget.slots - self.used.slots
    }

    pub(super) fn recover(&self, scope: &str, cpu: Option<u64>, memory: Option<u64>) -> Result<Usage, Denial> {
        let total = |used: u64, charge: Option<u64>, limit: Option<u64>| {
            if limit.is_some() && charge.is_none() {
                return Err(Denial::Invalid);
            }
            used.checked_add(charge.unwrap_or_default())
                .filter(|value| limit.is_none_or(|max| *value <= max))
                .ok_or_else(|| Denial::Capacity(scope.to_owned()))
        };
        if self.available() == 0 {
            return Err(Denial::Capacity(scope.to_owned()));
        }
        // Count unknown historical priority against background room. A new
        // interactive reserve can never erase a prior obligation.
        Ok(Usage {
            slots: self.used.slots + 1,
            background: self.used.background + 1,
            cpu: total(self.used.cpu, cpu, self.budget.cpu_units)?,
            memory: total(self.used.memory, memory, self.budget.memory_bytes)?,
        })
    }

    pub(super) fn preview(&self, scope: &str, request: &Request) -> Result<Usage, Denial> {
        let budget = self.budget;
        let background_max = budget.slots - budget.reserved_interactive;
        let demand = |limit: Option<u64>, value: Option<u64>| match (limit, value) {
            (Some(_), None) => Err(Denial::Invalid),
            (Some(max), Some(cost)) if cost > max => Err(Denial::ExceedsBudget(scope.to_owned())),
            (_, value) => Ok(value.unwrap_or_default()),
        };
        let cpu = demand(budget.cpu_units, request.cpu.map(|n| n.get()))?;
        let memory = demand(budget.memory_bytes, request.memory.map(|n| n.get()))?;
        if budget.slots == 0 || (!request.interactive && background_max == 0) {
            return Err(Denial::ExceedsBudget(scope.to_owned()));
        }

        let used = self.used;
        if self.available() == 0 || (!request.interactive && used.background >= background_max) {
            return Err(Denial::Capacity(scope.to_owned()));
        }
        let charge = |current: u64, cost: u64, limit: Option<u64>| {
            current
                .checked_add(cost)
                .filter(|&next| limit.is_none_or(|max| next <= max))
                .ok_or_else(|| Denial::Capacity(scope.to_owned()))
        };
        Ok(Usage {
            slots: used.slots + 1,
            background: used.background + u64::from(!request.interactive),
            cpu: charge(used.cpu, cpu, budget.cpu_units)?,
            memory: charge(used.memory, memory, budget.memory_bytes)?,
        })
    }

    // Called exactly once for a charge held by this account. Policies and
    // admitted amounts are immutable for the lifetime of the debit.
    pub(super) fn release(&mut self, request: &Request) {
        self.used.slots -= 1;
        self.used.background -= u64::from(!request.interactive);
        self.used.cpu -= request.cpu.map_or(0, |n| n.get());
        self.used.memory -= request.memory.map_or(0, |n| n.get());
    }
}

/// Read-only point-in-time accounting from a single origin decision.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Balance {
    /// Qualified budget identity.
    pub scope: String,
    /// Ceiling and configured protection.
    pub budget: Budget,
    /// Includes all pending or inconclusive cleanup.
    pub used: u64,
    /// All uncharged slots.
    pub available: u64,
    /// Free slots kept for interactive requests.
    pub protected_free: u64,
    /// Logical CPU units reserved.
    pub cpu_units: u64,
    /// Total reserved bytes, independent of measured RSS.
    pub memory_bytes: u64,
}

impl Account {
    pub(super) fn balance(&self, scope: String) -> Balance {
        let interactive = self.used.slots - self.used.background;
        Balance {
            scope,
            budget: self.budget,
            used: self.used.slots,
            available: self.available(),
            protected_free: self
                .budget
                .reserved_interactive
                .saturating_sub(interactive)
                .min(self.available()),
            cpu_units: self.used.cpu,
            memory_bytes: self.used.memory,
        }
    }

    pub(super) fn room(&self) -> (u64, u64) {
        let max = self.budget.slots - self.budget.reserved_interactive;
        (max, self.available().min(max.saturating_sub(self.used.background)))
    }
}
