//! Read-only observations. The embedding host owns authorization, time, network and scheduling.
pub mod observe;
pub mod readers;
pub mod source;
pub mod view;

/// Refusal without disclosing source data.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Error {
    /// No current permission.
    Denied,
    /// Only the origin can confirm permission.
    Reconnect,
    /// Different attempt, connection or reader.
    Stale,
    /// Same position with different facts or incompatible binding.
    Conflict,
    /// Invalid address, bounds or response.
    Invalid,
    /// Reader, response or source budget exhausted.
    Limit,
    /// Source has no live view.
    Unavailable,
}
/// Current host decision. Equal group IDs assert equivalent access in this host instance.
/// Assign unique groups when equivalence is unknown. These IDs never carry credentials.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Grant {
    /// Host-issued equivalence class.
    pub group: u64,
    /// Current status. Check again on delivery.
    pub access: crate::Access,
}
impl Grant {
    pub(super) fn check(self, group: u64) -> Result<(), Error> {
        match self.access {
            crate::Access::Allowed if self.group == group => Ok(()),
            crate::Access::Reconnect if self.group == group => Err(Error::Reconnect),
            _ => Err(Error::Denied),
        }
    }
}
/// Unique in-flight identity within this process. No reader relies on wall time.
fn token() -> u64 {
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(1);
    NEXT.fetch_add(1, Ordering::Relaxed)
}
