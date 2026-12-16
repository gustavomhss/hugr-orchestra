//! Evidence for Fabric. This workspace is private to the Intelligence campaign.
pub mod live;
pub mod read;

/// Verification of producer-bound content.
pub mod artifacts;

/// Shared interval accounting for source-local byte ranges.
pub mod coverage;

/// Access is evaluated for the calling participant at the time of use.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Access {
    /// Current authorization for the requested operation.
    Allowed,
    /// Denied, expired or revoked.
    Denied,
    /// A decision requires an unavailable origin.
    Reconnect,
}

pub mod recorder;
pub mod source;

pub mod budget;
