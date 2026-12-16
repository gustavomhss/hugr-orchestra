//! One canonical intent and one queue for direct and adapted commands.
use super::{Managed, RunOptions};
use crate::admission::{
    budget::{Denial, Limit, Reservation},
    queue::{self, Options},
};
use crate::owner::{Error, Gate, Handoff, Owner, Receipt, Submission};
use crate::state::identity::Intent;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::{mpsc, watch};

/// Collective stream, stdin and stop options supplied by the host.
pub struct ExecOptions {
    /// Optional initial input followed by EOF.
    pub input: Option<Vec<u8>>,
    /// Grace interval for the whole invocation.
    pub grace: Duration,
    /// Maximum final output capture.
    pub max_output_bytes: usize,
    /// Atomic reservations and service prerequisites validated by the owner.
    pub reservation: Reservation,
}

impl ExecOptions {
    pub(super) fn apply(&self, commands: &mut [hugr_fabric::Command]) -> Result<(), Error> {
        use crate::admission::budget::Coverage;
        let coverage = if commands.len() > 1 {
            Coverage::Pipeline
        } else {
            Coverage::Tree
        };
        for limit in &self.reservation.limits {
            let [command] = commands else {
                // Native capabilities currently apply only to one whole tree.
                return Err(Denial::UnsupportedLimit.into());
            };
            crate::execution::limits::apply(command, *limit, coverage).map_err(|_| Denial::UnsupportedLimit)?;
        }
        Ok(())
    }
}

impl Default for ExecOptions {
    fn default() -> Self {
        Self {
            input: None,
            grace: Duration::from_secs(2),
            max_output_bytes: 16 << 20,
            reservation: Reservation::default(),
        }
    }
}

pub(super) struct Prepared {
    pub owner: Arc<Owner>,
    pub options: Options,
    pub submission: Submission,
    reservation: Reservation,
}

impl Managed {
    pub(super) async fn prepare(
        &self,
        key: &str,
        options: RunOptions,
        expected: Option<String>,
        limits: &ExecOptions,
        extend: impl FnOnce(&mut Intent),
    ) -> Result<Prepared, Error> {
        let start = Instant::now();
        let deadline = options
            .timeout
            .map(|d| start.checked_add(d).ok_or(Error::Denied(Denial::Invalid)))
            .transpose()?;
        let max = Duration::from_millis(u64::from(u32::MAX));
        if limits.grace > max || options.timeout.is_some_and(|d| d > max) {
            return Err(Error::Denied(Denial::Invalid));
        }
        let mut intent = Intent::new(&self.comparison)?;
        extend(&mut intent);
        if let Some(input) = &limits.input {
            intent.field("stdin", input)
        }
        intent.field("grace", &limits.grace.as_nanos().to_be_bytes());
        intent.field("max_output", &(limits.max_output_bytes as u64).to_be_bytes());
        bind_reservation(&mut intent, &limits.reservation);
        let scopes = vec!["target".to_owned()];
        let version = if let Some(id) = &options.session {
            let session = self
                .owner
                .session(id)
                .await?
                .filter(|s| s.open)
                .ok_or(Error::Denied(Denial::MissionChanged))?;
            intent.binding(&session);
            session.version
        } else {
            "independent".into()
        };
        if expected.is_some_and(|v| v != version) {
            return Err(Error::Denied(Denial::MissionChanged));
        }
        intent.policy(options.timeout, options.interactive, &scopes);
        Ok(Prepared {
            owner: self.owner.clone(),
            reservation: limits.reservation.clone(),
            options: Options {
                deadline,
                session: options.session,
                interactive: options.interactive,
            },
            submission: Submission {
                key: key.into(),
                fingerprint: intent.finish(),
                version,
                scopes,
            },
        })
    }
}

impl Prepared {
    pub async fn admit(self, count: usize) -> Result<(Receipt, Option<Vec<Handoff>>), Error> {
        let Self {
            owner,
            submission,
            options,
            reservation,
        } = self;
        let deadline = options.deadline;
        let version = submission.version.clone();
        let gate = move || Gate {
            expired: deadline.is_some_and(|d| Instant::now() >= d),
            ..Gate::live(&version)
        };
        if count == 1 {
            let (tx, mut rx) = mpsc::channel(1);
            let status = owner
                .enqueue_reserved(submission, gate, tx, options, reservation)
                .await?;
            let receipt = wait(status).await?;
            Ok((receipt, rx.try_recv().ok().map(|work| vec![work])))
        } else {
            let positions = u32::try_from(count).map_err(|_| Error::Incompatible)?;
            let (tx, mut rx) = mpsc::channel(1);
            let status = owner
                .enqueue_pipeline_reserved(submission, gate, tx, options, positions, reservation)
                .await?;
            let receipt = wait(status).await?;
            Ok((receipt, rx.try_recv().ok()))
        }
    }
}

async fn wait(mut state: watch::Receiver<queue::Status>) -> Result<Receipt, Error> {
    loop {
        let status = state.borrow_and_update().clone();
        match status {
            queue::Status::Admitted(r) => return Ok(r),
            queue::Status::Queued(_) => state.changed().await.map_err(|_| Error::Unavailable)?,
            queue::Status::Denied(reason) => return Err(reason.into()),
            queue::Status::Unavailable => return Err(Error::Unavailable),
        }
    }
}

fn bind_reservation(intent: &mut Intent, charge: &Reservation) {
    if let Some(cpu) = charge.cpu {
        intent.field("cpu_units", &cpu.get().to_be_bytes());
    }
    if let Some(memory) = charge.memory {
        intent.field("memory_bytes", &memory.get().to_be_bytes());
    }
    for limit in &charge.limits {
        let (kind, amount) = match limit {
            Limit::ObserveRss => ("observe.rss", 0),
            Limit::ObserveCpuMs => ("observe.cpu_ms", 0),
            Limit::MonitorRss(n) => ("monitor.rss", n.get()),
            Limit::EnforceRss(n) => ("enforce.rss", n.get()),
            Limit::EnforceCpuMs(n) => ("enforce.cpu_ms", n.get()),
        };
        intent.field(kind, &amount.to_be_bytes());
    }
    for service in &charge.services {
        intent.field("service", service.name.as_bytes());
        intent.field("ready", &[u8::from(service.ready)]);
        if let Some(attempt) = service.attempt {
            intent.field("attempt", &attempt.to_be_bytes());
        }
    }
}
