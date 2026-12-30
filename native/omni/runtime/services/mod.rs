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
    /// The caller withdrew this outstanding request.
    Cancelled,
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
    /// The root exited. Cleanup and any restart decision are still pending.
    Exiting,
    /// Requested stop. Debit remains pending.
    Stopping,
    /// Definitive cleanup.
    Stopped,
    /// Start failed, or the child exited unexpectedly.
    Failed,
    /// Tree cleanup or delivery is unconfirmed.
    Unknown,
}

/// Dependency checked again by the owner at admission time.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Requirement {
    /// Service within the same session.
    pub name: String,
    /// Require current readiness rather than evidence of start.
    pub ready: bool,
    /// Exact attempt when the command embeds an observed address.
    pub attempt: Option<u64>,
}

/// The evidence for one particular service attempt.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CheckObservation {
    /// Startup check when true, continuous health otherwise.
    pub initial: bool,
    /// Criterion supplied by the owner.
    pub probe: Probe,
    /// Whether the observation satisfied the criterion.
    pub positive: bool,
    /// Owner observation time, milliseconds since the Unix epoch.
    pub observed_at_ms: u64,
    /// Exact HTTP status, if the probe produced one.
    pub http_status: Option<u16>,
}

/// Original service request in the current owner, independent of the observer.
#[derive(Clone, Debug)]
pub struct ServiceRequest {
    /// Owning session at admission.
    pub session: String,
    /// Owning mission at admission.
    pub mission: Option<String>,
    /// Last result. Absence indicates the request is still pending.
    pub outcome: Option<Result<Vec<Service>, Failure>>,
    /// At least one new service was confirmed started for this request.
    pub started: bool,
    /// The owner accepted a withdrawal of this outstanding request.
    pub cancel_requested: bool,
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
    /// Present only on a group result. True for the request that dispatched
    /// the observed attempt. False means the request joined another start.
    pub created: Option<bool>,
    /// Previous attempt during a bounded recovery.
    pub previous: Option<u64>,
    /// Number of extra launches already requested.
    pub restarts_used: u32,
    /// Configured recovery ceiling.
    pub max_restarts: u32,
    /// Positive startup observation, retained if later health deteriorates.
    pub ready_proof: Option<CheckObservation>,
    /// Most recent observation for this attempt.
    pub last_check: Option<CheckObservation>,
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
    owner: Session,
    plan: Plan,
    scopes: Vec<String>,
    deadline: Instant,
    executor: Executor,
    outcome: watch::Sender<Option<ResultSet>>,
    attached: bool,
    started: bool,
}

struct Instance {
    owner: Session,
    definition: Definition,
    view: Service,
    changes: watch::Sender<Service>,
    users: BTreeMap<u64, Instant>,
    // This follows the current interests even while launch preparation is
    // off the owner thread. None means the session now retains the service.
    launch_deadline: watch::Sender<Option<Instant>>,
    keep: bool,
    creator: Option<u64>,

    custody: Option<Custody>,
    executor: Executor,
    scopes: Vec<String>,
    failure: Option<Failure>,
}

impl Instance {
    fn new(group: &Group, d: &Definition) -> Self {
        let view = Service {
            session: group.owner.id.clone(),
            mission: group.owner.mission.clone(),
            name: d.name.clone(),
            attempt: 0,
            created: None,
            previous: None,
            restarts_used: 0,
            max_restarts: d.restarts,
            ready_proof: None,
            last_check: None,
            key: None,
            address: None,
            state: ServiceState::Waiting,
            dependencies: BTreeMap::new(),
            http_status: None,
        };
        Self {
            owner: group.owner.clone(),
            definition: d.clone(),
            users: BTreeMap::new(),
            launch_deadline: watch::channel(Some(group.deadline)).0,
            keep: false,
            creator: None,

            custody: None,
            executor: group.executor.clone(),
            scopes: group.scopes.clone(),
            failure: None,
            changes: watch::channel(view.clone()).0,
            view,
        }
    }

    fn refresh_deadline(&self) {
        let deadline = if self.keep {
            None
        } else {
            Some(self.users.values().copied().max().unwrap_or_else(Instant::now))
        };
        self.launch_deadline.send_replace(deadline);
    }

    fn publish(&self) {
        self.changes.send_if_modified(|previous| {
            if *previous == self.view {
                return false;
            }
            *previous = self.view.clone();
            true
        });
    }

    fn stop(&mut self) {
        self.keep = false;
        self.launch_deadline.send_replace(Some(Instant::now()));
        if let Some(custody) = &self.custody {
            self.view.state = ServiceState::Stopping;
            custody.cancel();
        } else {
            self.view.state = ServiceState::Stopped;
        }
        self.publish();
    }

    fn ready_for(&self, ready: bool) -> bool {
        (matches!(self.view.state, ServiceState::Ready)
            || (!ready && matches!(self.view.state, ServiceState::Running | ServiceState::Unhealthy)))
            && self.custody.as_ref().is_some_and(|c| {
                let facts = c.snapshot();
                facts.root.is_none() && !facts.cancel_requested
            })
    }
}

/// One owner-side collection, serialized with budget decisions.
#[derive(Default)]
pub(crate) struct Services {
    sequence: u64,
    keys: BTreeMap<String, u64>,
    active: BTreeSet<u64>,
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

impl Services {
    /// Resolve a live service attempt by its exact obligation within this owner.
    pub(crate) fn attempt(&self, obligation: u64) -> Option<&Service> {
        self.instances
            .values()
            .find(|s| obligation != 0 && s.view.attempt == obligation && s.custody.is_some())
            .map(|s| &s.view)
    }

    /// Session closure and explicit mission cancellation affect the original
    /// bindings only. Cancel dependents before prerequisites.
    pub(crate) fn stop_bound(&mut self, id: &str, mission: bool) -> usize {
        let matches = |s: &Session| {
            if mission {
                s.mission.as_deref() == Some(id)
            } else {
                s.id == id
            }
        };
        self.active.retain(|seq| {
            if let Some(group) = self.groups.get(seq)
                && matches(&group.owner)
            {
                group.outcome.send_replace(Some(Err(Failure::Binding)));
                return false;
            }
            true
        });
        let mut pending: BTreeSet<_> = self
            .instances
            .iter()
            .filter(|(_, s)| matches(&s.owner))
            .map(|(k, _)| k.clone())
            .collect();
        let count = pending.len();
        while !pending.is_empty() {
            let mut dependencies = BTreeSet::new();
            for key in &pending {
                if let Some(s) = self.instances.get(key) {
                    for dep in &s.definition.dependencies {
                        dependencies.insert((key.0.clone(), dep.name.clone()));
                    }
                }
            }
            let mut next: Vec<_> = pending.difference(&dependencies).cloned().collect();
            if next.is_empty() {
                next.extend(pending.iter().cloned());
            }
            for key in next {
                if let Some(s) = self.instances.get_mut(&key) {
                    s.users.clear();
                    s.stop();
                }
                pending.remove(&key);
            }
        }
        count
    }
}
