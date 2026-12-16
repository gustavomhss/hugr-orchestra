//! Borrowed producer window shared by independent C2 consumers.
use crate::read::trace::Execution;
/// Producer identity, independent of reader and current mission.
#[derive(serde::Serialize, serde::Deserialize, Debug, Clone, Hash, PartialEq, Eq)]
pub struct Attempt {
    /// Installation.
    pub origin: String,
    /// Producer's execution target.
    pub target: String,
    /// Producer's original session.
    pub session: String,
    /// Original attempt.
    pub execution: String,
}
impl Attempt {
    /// Resolve an already-authorized execution without needing a request.
    pub fn from_trace(origin: &str, x: &Execution) -> Self {
        Self {
            origin: origin.into(),
            target: x.target.clone(),
            session: x.session.clone(),
            execution: x.id.clone(),
        }
    }
}
/// One source within the authorized attempt.
#[derive(serde::Serialize, serde::Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum Channel {
    /// Output pipe.
    Stdout,
    /// Error pipe.
    Stderr,
    /// Merged terminal stream.
    Pty,
}
/// Explicit end state of this channel only.
#[derive(serde::Serialize, serde::Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum End {
    /// No confirmation.
    Unknown,
    /// Source drained.
    Complete,
    /// Interrupted at source.
    Interrupted,
}
/// Borrowed contiguous block in C1's authorized window, split at every source gap.
pub struct Block<'a> {
    /// Bound attempt.
    pub attempt: &'a Attempt,
    /// Producer channel.
    pub channel: Channel,
    /// Stable increasing block ordinal, including empty loss notices.
    pub id: u64,
    /// Offset of first available byte, excluding origin losses.
    pub start: u64,
    /// No copy per reader until explicitly queued.
    pub data: &'a [u8],
    /// Loss immediately before this block. None means unquantifiable.
    pub lost_before: Option<u64>,
    /// Cumulative loss through this block, if supplied.
    pub dropped: Option<u64>,
    /// Channel state after the last byte.
    pub end: End,
}
