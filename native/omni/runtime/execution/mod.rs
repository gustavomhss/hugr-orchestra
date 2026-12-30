//! Managed execution. Only the origin decides when proven cleanup restores capacity.

mod lifecycle;

pub use hugr_fabric::binding::ManagedChild;
pub use lifecycle::{Cleanup, Creation, Custody, Failure, Launch, Proof, Snapshot, Stage};

pub mod limits;
pub mod pipeline;
mod pipes;
pub mod private;
pub mod streams;
pub mod terminal;
