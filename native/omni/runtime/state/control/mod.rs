//! Final authorization at the acceptance point of one terminal.
//!
//! Only the trusted owner issues grants and selects a terminal. The owner must
//! keep the same serialized decision through enqueueing the accepted bytes.

use std::collections::HashMap;

#[cfg(test)]
mod tests;

/// Identity confirmed by the host on a particular live connection.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct Participant {
    /// Opaque participant identity in the origin.
    pub id: String,
    /// Unique connection instance. Never reuse for a reconnect.
    pub connection: u64,
}

/// Effective permissions on this exact target, after grant and scope checks.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Rights {
    /// Inspect visible state and output.
    pub observe: bool,
    /// Assume control explicitly.
    pub take: bool,
    /// Accept an explicit transfer to this connection.
    pub receive: bool,
    /// Write while controlling the terminal.
    pub write: bool,
    /// Hand control to another eligible connection.
    pub transfer: bool,
    /// Request termination. This never follows from keyboard control alone.
    pub stop: bool,
}

impl Rights {
    /// Full access for an explicitly authorized owner.
    pub fn all() -> Self {
        Self {
            observe: true,
            take: true,
            receive: true,
            write: true,
            transfer: true,
            stop: true,
        }
    }
}

/// Authorization failure. Ineligible observers must not receive target details.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Refused {
    /// Connection has no current grant for this action.
    Denied,
    /// A previously valid authorization no longer applies.
    Stale,
    /// The terminal can no longer issue fresh control rights.
    Closed,
}

/// One controller per terminal, independently of other terminal instances.
#[derive(Debug, Default)]
pub struct Control {
    rights: HashMap<Participant, Rights>,
    holder: Option<Participant>,
    version: u64,
    closed: bool,
}

impl Control {
    /// Current generation, opaque outside the origin.
    pub fn version(&self) -> u64 {
        self.version
    }

    /// Current controlling connection. Apply read policy before exposing it.
    pub fn holder(&self) -> Option<&Participant> {
        self.holder.as_ref()
    }

    /// Replace a grant. Losing write access invalidates control immediately.
    pub fn grant(&mut self, participant: Participant, rights: Rights) -> Result<(), Refused> {
        if self.closed {
            return Err(Refused::Closed);
        }
        if participant.id.is_empty() {
            return Err(Refused::Denied);
        }
        if !rights.write && self.holder() == Some(&participant) {
            self.change(None)?;
        }
        self.rights.insert(participant, rights);
        Ok(())
    }

    /// Remove this exact window on disconnection or revocation. Idempotent.
    pub fn revoke(&mut self, participant: &Participant) -> Result<(), Refused> {
        self.rights.remove(participant);
        if self.holder() == Some(participant) {
            self.change(None)?;
        }
        Ok(())
    }

    /// Invalidate all outstanding input on terminal exit.
    pub fn close(&mut self) {
        self.closed = true;
        self.holder = None;
        self.rights.clear();
    }

    fn require(&self, actor: &Participant, action: impl FnOnce(&Rights) -> bool) -> Result<(), Refused> {
        if self.closed {
            return Err(Refused::Closed);
        }
        if self.rights.get(actor).is_some_and(action) {
            Ok(())
        } else {
            Err(Refused::Denied)
        }
    }

    fn current(&self, version: u64) -> Result<(), Refused> {
        if self.version == version {
            Ok(())
        } else {
            Err(Refused::Stale)
        }
    }

    fn change(&mut self, next: Option<Participant>) -> Result<u64, Refused> {
        let Some(version) = self.version.checked_add(1) else {
            self.close();
            return Err(Refused::Closed);
        };
        self.holder = next;
        self.version = version;
        Ok(version)
    }

    /// Check the target-specific right to read.
    pub fn observe(&self, actor: &Participant) -> Result<(), Refused> {
        self.require(actor, |rights| rights.observe)
    }

    /// Check the independent right to request a stop.
    pub fn stop(&self, actor: &Participant) -> Result<(), Refused> {
        self.require(actor, |rights| rights.stop)
    }

    /// Explicit takeover, including recovery from a disconnected controller.
    pub fn take(&mut self, actor: &Participant, version: u64) -> Result<u64, Refused> {
        self.require(actor, |rights| rights.take && rights.write)?;
        self.current(version)?;
        self.change(Some(actor.clone()))
    }

    /// Transfer to the exact receiving connection. Failure preserves control.
    pub fn transfer(&mut self, actor: &Participant, version: u64, to: &Participant) -> Result<u64, Refused> {
        self.accept(actor, version)?;
        self.require(actor, |rights| rights.transfer)?;
        self.require(to, |rights| rights.receive && rights.write)?;
        self.change(Some(to.clone()))
    }

    /// Call at final acceptance, including when queued transport data arrives late.
    pub fn accept(&self, actor: &Participant, version: u64) -> Result<(), Refused> {
        self.require(actor, |rights| rights.write)?;
        self.current(version)?;
        if self.holder() == Some(actor) {
            Ok(())
        } else {
            Err(Refused::Denied)
        }
    }
}
