//! Shared service attempts owned by the origin. Each native start uses the
//! same admission, journal and custody as a managed command.

mod definition;
mod health;
mod host;
mod schedule;
#[cfg(test)]
mod tests;

pub use definition::{Definition, Delivery, Dependency, Plan, Port, Probe};

use crate::execution::Custody;
use crate::owner::Job;
use crate::state::identity::Session;
use std::collections::{BTreeMap, BTreeSet};
use std::time::Instant;
use tokio::runtime::Handle;
use tokio::sync::{mpsc, watch};

type Key = (String, String);
type ResultSet = Result<Vec<Service>, Failure>;

/// Reason a service request cannot establish a working environment.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Failure {
    /// The definition or injection is invalid.
    Invalid,
    /// Dependency graph contains a cycle.
    Cycle,
    /// A named prerequisite has no readiness criterion.
    NoCheck(String),
    /// Another effective definition already owns this name.
    Conflict(String),
    /// The session or the mission binding changed.
    Binding,
    /// The entire set would never fit this budget.
    TooLarge(String),
    /// The request expired before its prerequisites were proven.
    Expired,
    /// A dependency or launch failed.
    Failed(String),
    /// Host or underlying evidence was lost.
    Unavailable,
    /// The requested port was already occupied.
    Occupied(u16),
}

/// Present state. A start without a check never becomes ready automatically.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ServiceState {
    /// Not dispatched yet.
    Waiting,
    /// Dispatch committed, awaiting native creation.
    Starting,
    /// Running, with no evidence of readiness.
    Running,
    /// Current attempt has the requested positive evidence.
    Ready,
    /// Last continuous health criterion failed after readiness.
    Unhealthy,
    /// Requested stop. Debit remains pending.
    Stopping,
    /// Definitive cleanup.
    Stopped,
    /// Start failed, or the child exited unexpectedly.
    Failed,
    /// Tree cleanup or delivery is unconfirmed.
    Unknown,
}

/// Read-only service facts. The owner never derives an application effect from these.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Service {
    /// Creator's session.
    pub session: String,
    /// Original mission at admission.
    pub mission: Option<String>,
    /// Name within the session.
    pub name: String,
    /// Origin-local admission. Zero for an undispatched definition.
    pub attempt: u64,
    /// Stable key for reading this attempt's logs.
    pub key: Option<String>,
    /// Present status.
    pub state: ServiceState,
    /// Endpoint assigned to this attempt, if known.
    pub address: Option<String>,
    /// Last observed HTTP status if the current probe reported one.
    pub http_status: Option<u16>,
    /// Actual prerequisite attempts injected into this process.
    pub dependencies: BTreeMap<String, u64>,
}

#[derive(Clone)]
struct Executor {
    runtime: Handle,
    jobs: mpsc::WeakSender<Job>,
}

struct Group {
    key: String,
    owner: Session,
    plan: Plan,
    scopes: Vec<String>,
    deadline: Instant,
    executor: Executor,
    outcome: watch::Sender<Option<ResultSet>>,
    attached: bool,
}

struct Instance {
    owner: Session,
    definition: Definition,
    view: Service,
    users: BTreeSet<u64>,
    keep: bool,
    retries: u32,
    custody: Option<Custody>,
    executor: Executor,
    scopes: Vec<String>,
    failure: Option<Failure>,
}

impl Instance {
    fn new(group: &Group, d: &Definition) -> Self {
        Self {
            owner: group.owner.clone(),
            definition: d.clone(),
            users: BTreeSet::new(),
            keep: false,
            retries: 0,
            custody: None,
            executor: group.executor.clone(),
            scopes: group.scopes.clone(),
            failure: None,
            view: Service {
                session: group.owner.id.clone(),
                mission: group.owner.mission.clone(),
                name: d.name.clone(),
                attempt: 0,
                key: None,
                address: None,
                state: ServiceState::Waiting,
                dependencies: BTreeMap::new(),
                http_status: None,
            },
        }
    }

    fn stop(&mut self) {
        self.keep = false;
        if let Some(custody) = &self.custody {
            self.view.state = ServiceState::Stopping;
            custody.cancel();
        } else {
            self.view.state = ServiceState::Stopped;
        }
    }

    fn ready_for(&self, ready: bool) -> bool {
        matches!(self.view.state, ServiceState::Ready)
            || (!ready && matches!(self.view.state, ServiceState::Running | ServiceState::Unhealthy))
    }
}

/// One owner-side collection, serialized with budget decisions.
#[derive(Default)]
pub(crate) struct Services {
    sequence: u64,
    groups: BTreeMap<u64, Group>,
    instances: BTreeMap<Key, Instance>,
    history: Vec<Service>,
}

impl Drop for Services {
    fn drop(&mut self) {
        for instance in self.instances.values_mut() {
            if let Some(custody) = &instance.custody {
                custody.cancel();
            }
        }
    }
}
