//! Local bindings use authorized C1 facts. External observations use the host's read-only transport.
pub mod actions;
mod local;
pub use local::*;

use super::{Error, Grant, token};

/// Latest accepted position from one immutable source stream. Gaps remain explicit.
#[derive(Debug)]
pub struct Stream<T> {
    connection: u64,
    group: u64,
    latest: Option<(u64, T)>,
    connected: bool,
    fresh: bool,
}
impl<T: Eq> Stream<T> {
    /// Start with no evidence, after host admission.
    pub fn new(grant: Grant) -> Result<Self, Error> {
        grant.check(grant.group)?;
        Ok(Self {
            connection: token(),
            group: grant.group,
            latest: None,
            connected: true,
            fresh: false,
        })
    }
    /// Current ticket to attach to the host callback.
    pub fn ticket(&self) -> u64 {
        self.connection
    }
    /// Stop accepting callbacks. Preserve previously visible history.
    pub fn disconnect(&mut self) {
        self.connected = false;
        self.fresh = false;
    }
    /// Invalidate the old connection before accepting another response.
    pub fn reconnect(&mut self, grant: Grant) -> Result<u64, Error> {
        grant.check(self.group)?;
        self.connection = token();
        self.connected = true;
        self.fresh = false;
        Ok(self.connection)
    }
    /// Is the source still in contact?
    pub fn connected(&self) -> bool {
        self.connected && self.fresh
    }
    /// Read the last confirmation only under current permission.
    pub fn last(&self, grant: Grant) -> Result<Option<(u64, &T)>, Error> {
        grant.check(self.group)?;
        Ok(self.latest.as_ref().map(|(pos, x)| (*pos, x)))
    }
    /// Accept a sequenced fact once. Return false for an exact repetition.
    pub fn publish(&mut self, ticket: u64, position: u64, value: T) -> Result<bool, Error> {
        if !self.connected || ticket != self.connection || position == 0 {
            return Err(Error::Stale);
        }
        if let Some((seq, old)) = &self.latest {
            if position < *seq {
                return Err(Error::Stale);
            }
            if position == *seq {
                return if old == &value {
                    self.fresh = true;
                    Ok(false)
                } else {
                    Err(Error::Conflict)
                };
            }
        }
        self.fresh = true;
        self.latest = Some((position, value));
        Ok(true)
    }
}
