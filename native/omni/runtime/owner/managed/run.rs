//! The executor lives with the host. Dropping a reply abandons a wait only.
use super::{Managed, Report, RunOptions};
use crate::admission::{
    budget::Denial,
    queue::{self, Options},
};
use crate::execution::{
    Creation,
    pipeline::{self, Outcome, Pipeline},
};
use crate::owner::{Admission, Error, Gate, Handoff, Owner, Receipt, Submission};
use crate::state::identity::Intent;
use hugr_fabric::Command;
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::mpsc;

impl Owner {
    /// Authorized explicit stop, distinct from releasing an observer.
    pub async fn stop(&self, key: &str) -> Result<bool, Error> {
        if self.cancel_queued(key).await? {
            return Ok(true);
        }
        let key = key.to_owned();
        self.call(move |w| {
            let Some(receipt) = w.journal.lookup(&key, None)? else {
                return Ok(false);
            };
            let Some((_, stages)) = w.active.get(&receipt.obligation) else {
                return Ok(false);
            };
            for stage in stages {
                stage.cancel();
            }
            Ok(true)
        })
        .await
    }
}

impl Managed {
    /// Stop a live command or withdraw an outstanding queue entry.
    pub async fn stop(&self, key: &str) -> Result<bool, Error> {
        self.owner.stop(key).await
    }

    /// Submit one managed command with default limits.
    pub async fn run(&self, key: &str, program: &str, args: &[String]) -> Result<Report, Error> {
        self.run_with(key, program, args, RunOptions::default()).await
    }

    /// Run under one total deadline. Reusing the key only consults the original.
    pub async fn run_with(
        &self,
        key: &str,
        program: &str,
        args: &[String],
        options: RunOptions,
    ) -> Result<Report, Error> {
        let deadline = deadline(&options)?;
        let submission = self.submission(key, &[(program, args)], &options).await?;
        let owner = self.owner.clone();
        let mut cmd = Command::new(program);
        cmd.args(args);
        // The channel belongs to this host task. A second observer of the
        // same key receives the original status but never a launch.
        tokio::spawn(async move {
            let (tx, mut rx) = mpsc::channel(1);
            let version = submission.version.clone();
            let mut state = owner
                .enqueue(
                    submission,
                    move || gate(&version, deadline),
                    tx,
                    Options {
                        deadline,
                        interactive: options.interactive,
                        session: options.session,
                    },
                )
                .await?;
            let receipt = loop {
                let status = state.borrow_and_update().clone();
                match status {
                    queue::Status::Admitted(r) => break r,
                    queue::Status::Queued(_) => state.changed().await.map_err(|_| Error::Unavailable)?,
                    queue::Status::Denied(reason) => return Err(Error::Denied(reason)),
                    queue::Status::Unavailable => return Err(Error::Unavailable),
                }
            };
            match rx.try_recv() {
                Ok(handoff) => drive(owner, receipt, vec![handoff], vec![cmd], deadline).await,
                Err(_) => owner.call(move |w| w.journal.report(receipt)).await,
            }
        })
        .await
        .map_err(|_| Error::Unavailable)?
    }

    /// One debit for the complete chain. Stage results retain declaration order.
    /// A repeated key has no second execution or regenerated stage outputs.
    pub async fn pipe(
        &self,
        key: &str,
        commands: &[(String, Vec<String>)],
        options: RunOptions,
    ) -> Result<(Receipt, Option<pipeline::Report>), Error> {
        if options.interactive || options.session.is_some() || commands.len() < 2 {
            return Err(Error::Denied(Denial::Invalid));
        }
        let positions = u32::try_from(commands.len()).map_err(|_| Error::Incompatible)?;
        let deadline = deadline(&options)?;
        let borrowed = commands
            .iter()
            .map(|(p, a)| (p.as_str(), a.as_slice()))
            .collect::<Vec<_>>();
        let request = self.submission(key, &borrowed, &options).await?;
        let owner = self.owner.clone();
        let cmds = commands
            .iter()
            .map(|(program, args)| {
                let mut c = Command::new(program);
                c.args(args);
                c
            })
            .collect();
        tokio::spawn(async move {
            let (tx, mut rx) = mpsc::channel(1);
            let version = request.version.clone();
            let handoff = owner
                .submit_pipeline(request, move || gate(&version, deadline), positions, tx)
                .await?;
            match handoff {
                Admission::Existing(receipt) => Ok((receipt, None)),
                Admission::Forwarded(receipt) => {
                    let work = rx.recv().await.ok_or(Error::Unavailable)?;
                    let outcome = perform(&owner, receipt, work, cmds, deadline).await?;
                    let mut report = summary(receipt, &outcome);
                    // Pipeline success is never inferred from the last exit.
                    report.exit_code = None;
                    let receipt = commit(&owner, report).await?.receipt;
                    Ok((receipt, Some(outcome)))
                }
            }
        })
        .await
        .map_err(|_| Error::Unavailable)?
    }

    async fn submission(
        &self,
        key: &str,
        commands: &[(&str, &[String])],
        options: &RunOptions,
    ) -> Result<Submission, Error> {
        let scopes = vec!["target".to_owned()];
        let mut intent = Intent::new(&self.comparison)?;
        for (program, args) in commands {
            intent.command(program, args);
        }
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
        intent.policy(options.timeout, options.interactive, &scopes);
        Ok(Submission {
            key: key.into(),
            fingerprint: intent.finish(),
            version,
            scopes,
        })
    }
}

fn deadline(options: &RunOptions) -> Result<Option<Instant>, Error> {
    options
        .timeout
        .map(|duration| {
            Instant::now()
                .checked_add(duration)
                .ok_or(Error::Denied(Denial::Invalid))
        })
        .transpose()
}

fn gate(version: &str, deadline: Option<Instant>) -> Gate {
    Gate {
        expired: deadline.is_some_and(|d| Instant::now() >= d),
        ..Gate::live(version)
    }
}

async fn drive(
    owner: Arc<Owner>,
    receipt: Receipt,
    work: Vec<Handoff>,
    commands: Vec<Command>,
    deadline: Option<Instant>,
) -> Result<Report, Error> {
    let mut result = perform(&owner, receipt, work, commands, deadline).await?;
    let mut report = summary(receipt, &result);
    if let Some(stage) = result.stages.first_mut() {
        report.stderr = std::mem::take(&mut stage.diagnostic.data);
        if let Some(output) = result.output {
            report.stdout = output.data;
            report.output_available = true;
            report.output_complete = output.complete && stage.diagnostic.complete;
        }
    }
    commit(&owner, report).await
}

async fn perform(
    owner: &Owner,
    receipt: Receipt,
    work: Vec<Handoff>,
    commands: Vec<Command>,
    deadline: Option<Instant>,
) -> Result<pipeline::Report, Error> {
    let mut pipe = Pipeline::new(commands);
    pipe.timeout = deadline.map(|d| d.saturating_duration_since(Instant::now()));
    let launches = work.into_iter().map(|handoff| handoff.launch).collect();
    match pipe.run_managed(launches).await {
        Ok(report) => Ok(report),
        Err(error) => {
            owner.settle(receipt.obligation).await?;
            Err(Error::InvalidPipeline(error))
        }
    }
}

fn summary(receipt: Receipt, outcome: &pipeline::Report) -> Report {
    let mut report = Report::receipt_only(receipt);
    report.cancelled = outcome.result == Outcome::Cancelled;
    report.timed_out = outcome.result == Outcome::Timeout;
    report.started = outcome
        .stages
        .iter()
        .any(|stage| stage.facts.creation == Creation::Started);
    report.start_known = report.started
        || outcome
            .stages
            .iter()
            .all(|stage| matches!(stage.facts.creation, Creation::Prevented | Creation::Rejected));
    report.exit_code = outcome.stages.first().and_then(|s| s.facts.root.as_ref()?.code);
    report
}

async fn commit(owner: &Owner, report: Report) -> Result<Report, Error> {
    let obligation = report.receipt.obligation;
    let mut report = owner
        .call(move |w| {
            w.journal.completed(&report)?;
            Ok(report)
        })
        .await?;
    owner.settle(obligation).await?;
    report.receipt.status = owner.call(move |w| w.journal.status(obligation)).await?;
    Ok(report)
}
