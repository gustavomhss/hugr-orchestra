//! Queue fairness uses a preview of free capacity. No debit is issued by a preview.
use super::{Denial, Ledger, Reservation};
use std::collections::HashMap;

#[derive(Clone, Copy, Default)]
pub(crate) struct Demand {
    slots: u64,
    cpu: u64,
    memory: u64,
}

impl Demand {
    pub(crate) fn add(&mut self, r: &Reservation) -> Result<(), Denial> {
        self.slots = self.slots.checked_add(1).ok_or(Denial::Invalid)?;
        self.cpu = self
            .cpu
            .checked_add(r.cpu.map_or(0, |n| n.get()))
            .ok_or(Denial::Invalid)?;
        self.memory = self
            .memory
            .checked_add(r.memory.map_or(0, |n| n.get()))
            .ok_or(Denial::Invalid)?;
        Ok(())
    }

    pub(crate) fn one(r: &Reservation) -> Self {
        Self {
            slots: 1,
            cpu: r.cpu.map_or(0, |n| n.get()),
            memory: r.memory.map_or(0, |n| n.get()),
        }
    }

    pub(crate) fn empty(self) -> bool {
        self.slots == 0
    }

    pub(crate) fn fits(self, ledger: &Ledger, scope: &str) -> Result<bool, Denial> {
        let account = ledger.accounts.get(scope).ok_or(Denial::Invalid)?;
        let (slots, free) = account.room();
        let b = account.balance(String::new());
        if self.slots > slots
            || b.budget.cpu_units.is_some_and(|v| self.cpu > v)
            || b.budget.memory_bytes.is_some_and(|v| self.memory > v)
        {
            return Err(Denial::ExceedsBudget(scope.into()));
        }
        Ok(self.slots <= free
            && b.budget
                .cpu_units
                .is_none_or(|v| self.cpu <= v.saturating_sub(b.cpu_units))
            && b.budget
                .memory_bytes
                .is_none_or(|v| self.memory <= v.saturating_sub(b.memory_bytes)))
    }
}

#[derive(Default)]
pub(crate) struct Protection(HashMap<String, Demand>);

impl Protection {
    pub(crate) fn preserve(&mut self, scopes: &[String], amount: Demand) {
        for name in scopes {
            let held = self.0.entry(name.clone()).or_default();
            held.slots = held.slots.max(amount.slots);
            held.cpu = held.cpu.max(amount.cpu);
            held.memory = held.memory.max(amount.memory);
        }
    }

    pub(crate) fn blocks(&self, ledger: &Ledger, scope: &str, next: Demand) -> bool {
        if next.empty() {
            return false;
        }
        let Some(old) = self.0.get(scope) else {
            return false;
        };
        let Some(account) = ledger.accounts.get(scope) else {
            return false;
        };
        let (_, free) = account.room();
        let b = account.balance(String::new());
        next.slots > free.saturating_sub(old.slots)
            || b.budget
                .cpu_units
                .is_some_and(|v| next.cpu > v.saturating_sub(b.cpu_units).saturating_sub(old.cpu))
            || b.budget
                .memory_bytes
                .is_some_and(|v| next.memory > v.saturating_sub(b.memory_bytes).saturating_sub(old.memory))
    }
}

impl Ledger {
    /// Reject permanently impossible charges before protecting any free capacity.
    /// The actual reserve still recomputes all live balances in the writer.
    pub(crate) fn validate_demand(
        &self,
        scopes: &[String],
        reservation: &Reservation,
        interactive: bool,
        pipeline: bool,
    ) -> Result<(), Denial> {
        let coverage = if pipeline {
            super::Coverage::Pipeline
        } else {
            super::Coverage::Tree
        };
        if reservation
            .limits
            .iter()
            .any(|&limit| !crate::execution::limits::supports(limit, coverage))
        {
            return Err(Denial::UnsupportedLimit);
        }
        if scopes.is_empty() {
            return Err(Denial::Invalid);
        }
        for scope in scopes {
            let b = self
                .accounts
                .get(scope)
                .ok_or(Denial::Invalid)?
                .balance(String::new())
                .budget;
            if b.cpu_units.is_some() && reservation.cpu.is_none()
                || b.memory_bytes.is_some() && reservation.memory.is_none()
            {
                return Err(Denial::Invalid);
            }
            if b.slots == 0
                || (!interactive && b.reserved_interactive == b.slots)
                || b.cpu_units.zip(reservation.cpu).is_some_and(|(max, n)| n.get() > max)
                || b.memory_bytes
                    .zip(reservation.memory)
                    .is_some_and(|(max, n)| n.get() > max)
            {
                return Err(Denial::ExceedsBudget(scope.clone()));
            }
        }
        Ok(())
    }
}
