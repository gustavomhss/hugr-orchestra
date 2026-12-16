//! Values passed across the decision and persistence boundary.

use super::Denial;
use std::num::NonZeroU64;
use std::sync::Arc;

/// A required native guarantee for the whole tree or the whole pipeline.
/// Monitoring a threshold is intentionally distinct from enforcing it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Limit {
    /// Observe RSS measurements without imposing a ceiling.
    ObserveRss,
    /// Observe cumulative CPU time without enforcing a limit.
    ObserveCpuMs,
    /// Observe the sampled tree RSS and stop after excess.
    MonitorRss(NonZeroU64),
    /// Require a strict RSS ceiling in bytes.
    EnforceRss(NonZeroU64),
    /// Require a strict cumulative CPU ceiling in milliseconds.
    EnforceCpuMs(NonZeroU64),
}

/// Coverage proven by the destination for a particular native limit.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Coverage {
    /// One process tree.
    Tree,
    /// All stages together.
    Pipeline,
}

/// The requested charge and proofs, excluding the one slot implicit in each launch.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Reservation {
    /// Logical CPU units held until confirmed cleanup.
    pub cpu: Option<NonZeroU64>,
    /// Memory reservation in bytes. No runtime ceiling is implied.
    pub memory: Option<NonZeroU64>,
    /// Native conditions to prove before dispatch.
    pub limits: Vec<Limit>,
    /// Exact service attempts required at admission, if any.
    pub services: Vec<crate::services::Requirement>,
}

/// One immutable charge across all scopes selected by the origin.
///
/// A pipeline has many creation positions but consumes one slot. Reusing an
/// existing service requires no new admission, so no new request is constructed.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Request {
    id: u64,
    scopes: Vec<String>,
    version: String,
    positions: u32,
    pub(super) interactive: bool,
    pub(super) cpu: Option<NonZeroU64>,
    pub(super) memory: Option<NonZeroU64>,
    pub(super) limits: Vec<Limit>,
    services: Vec<crate::services::Requirement>,
}

impl Request {
    /// New background command. The origin assigns a new, increasing obligation
    /// number at admission, independently of the client's opaque request key.
    pub fn new(id: u64, scopes: Vec<String>, version: String) -> Self {
        Self {
            id,
            scopes,
            version,
            positions: 1,
            interactive: false,
            cpu: None,
            memory: None,
            limits: Vec::new(),
            services: Vec::new(),
        }
    }

    /// Origin-local obligation.
    pub fn id(&self) -> u64 {
        self.id
    }

    /// All applicable, kind-qualified budget identities in the origin.
    pub fn scopes(&self) -> &[String] {
        &self.scopes
    }

    /// Opaque mission binding, including for independent sessions.
    pub fn version(&self) -> &str {
        &self.version
    }

    /// Number of positions whose cleanup is owed.
    pub fn positions(&self) -> u32 {
        self.positions
    }

    /// Whether the single-command, slots-only persistence path can represent this charge.
    pub fn is_basic(&self) -> bool {
        self.positions == 1
            && !self.interactive
            && self.cpu.is_none()
            && self.memory.is_none()
            && self.limits.is_empty()
            && self.services.is_empty()
    }

    /// Bind a pipeline to all of its positions. An empty pipeline is invalid.
    pub fn pipeline(mut self, positions: u32) -> Result<Self, Denial> {
        if positions < 2 {
            return Err(Denial::Invalid);
        }
        self.positions = positions;
        Ok(self)
    }

    /// Use only for the priority class authorized by the origin.
    pub fn interactive(mut self) -> Self {
        self.interactive = true;
        self
    }

    /// Effective logical CPU and memory reservations for the whole workload.
    pub fn resources(mut self, cpu: Option<NonZeroU64>, memory: Option<NonZeroU64>) -> Self {
        self.cpu = cpu;
        self.memory = memory;
        self
    }

    /// Attach a complete normalized charge to this indivisible request.
    pub fn reserve_with(mut self, reservation: Reservation) -> Self {
        self.cpu = reservation.cpu;
        self.memory = reservation.memory;
        self.limits = reservation.limits;
        self.services = reservation.services;
        self
    }

    /// Exact charge captured by the receipt, including its prerequisites.
    pub fn reservation(&self) -> Reservation {
        Reservation {
            cpu: self.cpu,
            memory: self.memory,
            limits: self.limits.clone(),
            services: self.services.clone(),
        }
    }

    /// A normalized native requirement. The origin supplies support independently.
    pub fn requiring(mut self, limit: Limit) -> Self {
        if !self.limits.contains(&limit) {
            self.limits.push(limit);
        }
        self
    }

    pub(super) fn valid(&self) -> bool {
        self.id != 0
            && !self.version.is_empty()
            && !self.scopes.is_empty()
            && self
                .scopes
                .iter()
                .enumerate()
                .all(|(i, scope)| !scope.is_empty() && !self.scopes[..i].contains(scope))
            && self.limits.iter().enumerate().all(|(i, limit)| {
                self.limits[..i]
                    .iter()
                    .all(|other| std::mem::discriminant(other) != std::mem::discriminant(limit))
            })
    }

    pub(super) fn coverage(&self) -> Coverage {
        if self.positions == 1 {
            Coverage::Tree
        } else {
            Coverage::Pipeline
        }
    }
}

/// Immutable handle to the exact admission, retained across journal I/O.
#[derive(Clone, Debug)]
pub struct Debit(pub(super) Arc<Request>);

impl PartialEq for Debit {
    fn eq(&self, other: &Self) -> bool {
        Arc::ptr_eq(&self.0, &other.0)
    }
}

impl Eq for Debit {}

impl Debit {
    /// Unique number to persist together with the original request association.
    pub fn id(&self) -> u64 {
        self.0.id()
    }

    /// Each named scope owes exactly one slot until settlement.
    pub fn scopes(&self) -> &[String] {
        self.0.scopes()
    }

    /// Full normalized charge offered to the journal.
    pub fn request(&self) -> &Request {
        &self.0
    }
}

/// Fresh facts supplied by the owner at both reservation and dispatch.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Check<'a> {
    /// Current mission binding of the same session.
    pub version: &'a str,
    /// The origin has accepted cancellation.
    pub cancelled: bool,
    /// The total deadline is exhausted or no longer trustworthy.
    pub expired: bool,
}

impl<'a> Check<'a> {
    /// A live request with a confirmed binding and unexpired deadline.
    pub fn new(version: &'a str) -> Self {
        Self {
            version,
            cancelled: false,
            expired: false,
        }
    }

    pub(super) fn validate(self, request: &Request) -> Result<(), Denial> {
        if self.cancelled {
            Err(Denial::Cancelled)
        } else if self.expired {
            Err(Denial::Expired)
        } else if self.version != request.version() {
            Err(Denial::MissionChanged)
        } else {
            Ok(())
        }
    }
}
