//! Only the occurrence of a dedicated receipt resolves a recognized tree.

use std::sync::Arc;

use hugr_fabric::binding::ManagedEvent;
use hugr_fabric::{Error, ErrorCode, Exit};

/// Origin-local identity. Each retry requires a fresh obligation and a new custody.
/// The owner resolves its request key from this obligation, never from a PID.
#[derive(Debug, Clone, Copy, Eq, PartialEq, Hash)]
pub struct Stage {
    /// Persisted owner generation in the originating installation.
    pub owner: u64,
    /// Unique obligation in this origin.
    pub obligation: u64,
    /// Zero-based declared position, independent of creation order.
    pub position: u32,
}

/// What the Core proved about the program's start.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Creation {
    /// Dispatch is still possible.
    #[default]
    Ready,
    /// The dispatch right has left the owner.
    InFlight,
    /// The call never reached the supervisor.
    Prevented,
    /// SpawnFailed was received for Spawn.
    Rejected,
    /// A Unix terminal exists and still needs Go.
    Held,
    /// Spawned for an unheld child, or an acknowledged Go.
    Started,
    /// The supervisor did not confirm Go. The tree remains owed.
    GoUnconfirmed,
    /// The dispatch may have been transmitted.
    Unknown,
}

/// Cleanup evidence alone controls whether a proof can be issued.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Cleanup {
    /// Future dispatch, creation or tree cleanup remains possible.
    #[default]
    Pending,
    /// Proven absence of a tree for this position.
    NotRequired,
    /// The supervisor confirmed the end of the recognized tree.
    Stopped,
    /// The observation failed. Keep the obligation for recovery.
    Lost,
}

/// Original typed diagnosis, also retained for observers that lost the dispatch response.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Failure {
    /// Stable Core code.
    pub code: ErrorCode,
    /// Core diagnostic for the authorized owner.
    pub message: Arc<str>,
}

impl From<&Error> for Failure {
    fn from(error: &Error) -> Self {
        Self {
            code: error.code(),
            message: error.to_string().into(),
        }
    }
}

/// Factual view of a single ordered position. No status is inferred from a sibling field.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Snapshot {
    /// Start evidence.
    pub creation: Creation,
    /// Unique host-local generation and tree, scoped to this owner.
    pub tree_id: Option<Arc<str>>,
    /// A request to stop, never a replacement for the actual root status.
    pub cancel_requested: bool,
    /// Failure of host-side assembly after a recognized tree.
    pub assembly_failed: bool,
    /// Original validation, transport, assembly or exec error.
    pub start_failure: Option<Failure>,
    /// Root outcome, independent of remaining descendants.
    pub root: Option<Exit>,
    /// Root observation error.
    pub root_failure: Option<Failure>,
    /// Source pumps settled. Does not imply complete capture.
    pub output_ended: bool,
    /// End of the cleanup obligation or outstanding evidence.
    pub cleanup: Cleanup,
    /// Diagnosis when a supervisor failed to confirm cleanup.
    pub cleanup_failure: Option<Failure>,
}

/// Evidence minted only from the specific dispatch's retained observation.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Proof {
    stage: Stage,
    tree_id: Option<Arc<str>>,
}

impl Proof {
    /// Identity to compare against the original obligation.
    pub fn stage(&self) -> Stage {
        self.stage
    }

    /// None proves no spawn. Some identifies the exact tree proved stopped.
    pub fn tree_id(&self) -> Option<&str> {
        self.tree_id.as_deref()
    }
}

impl Snapshot {
    pub(super) fn proof(&self, stage: Stage) -> Option<Proof> {
        match (self.cleanup, &self.tree_id) {
            (Cleanup::NotRequired, None) | (Cleanup::Stopped, Some(_)) => Some(Proof {
                stage,
                tree_id: self.tree_id.clone(),
            }),
            _ => None,
        }
    }

    pub(super) fn prevent(&mut self) {
        self.creation = Creation::Prevented;
        self.cleanup = Cleanup::NotRequired;
    }

    pub(super) fn lose(&mut self) {
        if self.creation == Creation::InFlight {
            self.creation = Creation::Unknown;
        }
        self.cleanup = Cleanup::Lost;
    }

    pub(super) fn apply(&mut self, event: ManagedEvent) {
        let dispatching = self.creation == Creation::InFlight;
        match event {
            ManagedEvent::NotSent if dispatching => self.prevent(),
            ManagedEvent::Rejected if dispatching => {
                self.creation = Creation::Rejected;
                self.cleanup = Cleanup::NotRequired;
            }
            ManagedEvent::Unknown if dispatching => self.lose(),
            ManagedEvent::Spawned { tree_id, held } if dispatching => {
                self.tree_id = Some(tree_id.into());
                self.creation = if held { Creation::Held } else { Creation::Started };
            }
            ManagedEvent::Released if self.creation == Creation::Held => self.creation = Creation::Started,
            ManagedEvent::GoFailed if self.creation == Creation::Held => self.creation = Creation::GoUnconfirmed,
            ManagedEvent::AssemblyFailed => self.assembly_failed = true,
            ManagedEvent::Root(Ok(exit)) => self.root = Some(exit),
            ManagedEvent::Root(Err(error)) => self.root_failure = Some(Failure::from(&error)),
            ManagedEvent::OutputEnded => self.output_ended = true,
            ManagedEvent::Cleanup(result) if self.tree_id.is_some() && self.cleanup == Cleanup::Pending => match result
            {
                Ok(()) => self.cleanup = Cleanup::Stopped,
                Err(error) => {
                    self.cleanup_failure = Some(Failure::from(&error));
                    self.lose();
                }
            },
            _ => {}
        }
    }
}
