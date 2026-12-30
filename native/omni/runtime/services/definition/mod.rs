//! Validate the entire environment before any native allocation.

use super::Failure;
use crate::state::identity::valid_id;
use hugr_fabric::Stream;
use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::time::Duration;

/// How the service learns its own port.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Delivery {
    /// Already present in configuration.
    Fixed,
    /// An environment variable receives the decimal port.
    Env(String),
    /// Replace one argument at the given zero-based index.
    Arg(usize),
}

/// Endpoint on the loopback interface.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Port {
    /// Zero asks for dynamic allocation.
    pub number: u16,
    /// Explicit delivery mechanism.
    pub delivery: Delivery,
    /// Format as an HTTP URL instead of a host and port.
    pub http: bool,
}

/// The meaning of a proof is specific to its attempt and criterion.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Probe {
    /// TCP connection to the declared port.
    Tcp,
    /// GET on the local service's declared route.
    Http {
        /// Absolute URL path, without authority.
        path: String,
        /// Exact required response code.
        status: u16,
    },
    /// A newly created or changed file, compared with a pre-launch observation.
    File(PathBuf),
    /// Literal marker observed before any truncation.
    Output {
        /// One exposed source.
        stream: Stream,
        /// Exact bytes. Never treated as a regular expression.
        marker: Vec<u8>,
    },
}

/// The dependency relation also describes how to deliver an address.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Dependency {
    /// Service within this same environment.
    pub name: String,
    /// True requires current readiness. Otherwise prefer confirmed start.
    pub ready: bool,
    /// Optional environment key for the dependency's address.
    pub env: Option<String>,
}

/// Effective configuration. Equality excludes the assigned dynamic port.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Definition {
    /// Stable name within a session.
    pub name: String,
    /// Executable, never a shell command.
    pub program: String,
    /// Ordered arguments.
    pub args: Vec<String>,
    /// Environment overrides.
    pub env: BTreeMap<String, String>,
    /// Optional working directory.
    pub cwd: Option<PathBuf>,
    /// Dependencies in the same session.
    pub dependencies: Vec<Dependency>,
    /// Optional port contract.
    pub port: Option<Port>,
    /// Proof to collect once per launch.
    pub readiness: Option<Probe>,
    /// Optional continuous check, distinct from startup evidence.
    pub health: Option<Probe>,
    /// Interval between subsequent checks.
    pub interval: Duration,
    /// CPU, memory and supported native conditions per actual attempt.
    pub reservation: crate::admission::budget::Reservation,
    /// Maximum extra launches after confirmed unexpected failure.
    pub restarts: u32,
}

impl Definition {
    /// A single service with no implicit health inference or retries.
    pub fn new(name: String, program: String, args: Vec<String>) -> Self {
        Self {
            name,
            program,
            args,
            env: BTreeMap::new(),
            cwd: None,
            dependencies: Vec::new(),
            port: None,
            readiness: None,
            health: None,
            interval: Duration::from_secs(1),
            restarts: 0,
            reservation: Default::default(),
        }
    }

    fn valid(&self) -> bool {
        if !self.reservation.services.is_empty() {
            return false;
        }
        if !valid_id(&self.name) || self.program.is_empty() || self.interval.is_zero() {
            return false;
        }
        let mut env = BTreeSet::new();
        let mut insert = |key: &str| {
            !key.is_empty()
                && !key.contains(['=', '\0'])
                && env.insert(if cfg!(windows) {
                    key.to_ascii_uppercase()
                } else {
                    key.to_owned()
                })
        };
        if !self.env.keys().all(|key| insert(key)) {
            return false;
        }
        if let Some(port) = &self.port {
            match &port.delivery {
                Delivery::Fixed if port.number == 0 => return false,
                Delivery::Arg(index) if *index >= self.args.len() => return false,
                Delivery::Env(key) if !insert(key) => return false,
                _ => {}
            }
        }
        if self
            .dependencies
            .iter()
            .filter_map(|d| d.env.as_ref())
            .any(|key| !insert(key))
        {
            return false;
        }
        if matches!(self.health, Some(Probe::Output { .. })) {
            return false;
        }
        self.readiness.iter().chain(&self.health).all(|probe| match probe {
            Probe::Tcp => self.port.is_some(),
            Probe::Http { path, status } => {
                self.port.is_some()
                    && (100..600).contains(status)
                    && path.starts_with('/')
                    && !path.bytes().any(|b| b.is_ascii_control() || b == b' ')
            }
            Probe::File(path) => path.is_absolute(),
            Probe::Output { stream, marker } => {
                matches!(stream, Stream::Stdout | Stream::Stderr) && !marker.is_empty() && marker.len() <= 65536
            }
        })
    }
}

/// Canonical topological order. Graph traversal never recurses on user data.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Plan(pub(super) Vec<Definition>);

impl Plan {
    /// Resolve names, reject cycles, and verify prerequisites atomically.
    pub fn new(definitions: Vec<Definition>) -> Result<Self, Failure> {
        if definitions.is_empty() {
            return Err(Failure::Invalid);
        }
        let mut by_name = BTreeMap::new();
        let mut ports = BTreeSet::new();
        for mut d in definitions {
            d.dependencies.sort_by(|a, b| a.name.cmp(&b.name));
            if !d.valid()
                || d.dependencies.windows(2).any(|p| p[0].name == p[1].name)
                || d.port
                    .as_ref()
                    .is_some_and(|p| p.number != 0 && !ports.insert(p.number))
                || by_name.insert(d.name.clone(), d).is_some()
            {
                return Err(Failure::Invalid);
            }
        }
        let mut next = BTreeSet::new();
        let mut edges: BTreeMap<String, Vec<String>> = BTreeMap::new();
        let mut remaining = BTreeMap::new();
        for d in by_name.values() {
            if d.dependencies.is_empty() {
                next.insert(d.name.clone());
            }
            remaining.insert(d.name.clone(), d.dependencies.len());
            for dep in &d.dependencies {
                let target = by_name.get(&dep.name).ok_or(Failure::Invalid)?;
                if dep.ready && target.readiness.is_none() {
                    return Err(Failure::NoCheck(dep.name.clone()));
                }
                if dep.env.is_some() && target.port.is_none() {
                    return Err(Failure::Invalid);
                }
                edges.entry(dep.name.clone()).or_default().push(d.name.clone());
            }
        }
        let mut ordered = Vec::with_capacity(by_name.len());
        while let Some(name) = next.pop_first() {
            ordered.push(by_name.remove(&name).ok_or(Failure::Invalid)?);
            for listener in edges.remove(&name).unwrap_or_default() {
                let count = remaining.get_mut(&listener).ok_or(Failure::Invalid)?;
                *count -= 1;
                if *count == 0 {
                    next.insert(listener);
                }
            }
        }
        if !by_name.is_empty() {
            return Err(Failure::Cycle);
        }
        Ok(Self(ordered))
    }
}
