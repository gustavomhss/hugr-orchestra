//! A request belongs to the host. Dropping a reply abandons a wait only.
use super::{ExecOptions, Managed, Report, RunOptions, prepared::Prepared};
use crate::admission::budget::Denial;
use crate::execution::{
    Creation,
    pipeline::{self, Outcome, Pipeline},
    terminal::Terminal,
};
use crate::owner::{Error, Owner, Receipt};
use hugr_fabric::{CancellationToken, Command};
use std::sync::Arc;

impl Owner {
    /// Authorized explicit stop, distinct from releasing an observer.
    pub async fn stop(&self, key: &str) -> Result<bool, Error> {
        self.stop_granted(key, CancellationToken::new()).await
    }

    pub(crate) async fn stop_granted(&self, key: &str, revoked: CancellationToken) -> Result<bool, Error> {
        let key = key.to_owned();
        self.call(move |w| {
            if revoked.is_cancelled() {
                return Err(Error::Unavailable);
            }
            if w.cancel_queued(&key)? {
                return Ok(true);
            }
            let Some(receipt) = w.journal.lookup(&key, None)? else {
                return Ok(false);
            };
            let Some((_, stages)) = w.active.get(&receipt.obligation) else {
                return Ok(false);
            };
            if revoked.is_cancelled() {
                return Err(Error::Unavailable);
            }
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

    /// Run under one total deadline. A retry with the same key observes the original.
    pub async fn run_with(
        &self,
        key: &str,
        program: &str,
        args: &[String],
        options: RunOptions,
    ) -> Result<Report, Error> {
        self.run_bound(key, program, args, options, None).await
    }

    /// Require an expected mission binding before accepting work.
    pub async fn run_bound(
        &self,
        key: &str,
        program: &str,
        args: &[String],
        options: RunOptions,
        expected: Option<String>,
    ) -> Result<Report, Error> {
        let limits = ExecOptions::default();
        let prepared = self
            .prepare(key, options, expected, &limits, |intent| {
                intent.field("command.native.v1", &[]);
                intent.command(program, args);
            })
            .await?;
        let mut command = Command::new(program);
        command.args(args);
        run(prepared, command, limits).await
    }

    /// Trusted binding entry. Intent is a complete, stable canonical encoding
    /// of the effective command including cwd, environment, and every option.
    pub async fn execute_with(
        &self,
        key: &str,
        command: Command,
        intent: &[u8],
        options: RunOptions,
        expected: Option<String>,
        limits: ExecOptions,
    ) -> Result<Report, Error> {
        if intent.is_empty() {
            return Err(Denial::Invalid.into());
        }
        let prepared = self
            .prepare(key, options, expected, &limits, |h| h.field("command.v1", intent))
            .await?;
        run(prepared, command, limits).await
    }

    /// Reserve one charge across an ordered chain of programs.
    pub async fn pipe(
        &self,
        key: &str,
        commands: &[(String, Vec<String>)],
        options: RunOptions,
    ) -> Result<(Receipt, Option<pipeline::Report>), Error> {
        self.pipe_bound(key, commands, options, None).await
    }

    /// As for run_bound, with the same deadline and original binding.
    pub async fn pipe_bound(
        &self,
        key: &str,
        commands: &[(String, Vec<String>)],
        options: RunOptions,
        expected: Option<String>,
    ) -> Result<(Receipt, Option<pipeline::Report>), Error> {
        let limits = ExecOptions::default();
        let prepared = self
            .prepare(key, options, expected, &limits, |intent| {
                intent.field("pipeline.native.v1", &(commands.len() as u64).to_be_bytes());
                for (program, args) in commands {
                    intent.command(program, args);
                }
            })
            .await?;
        let commands = commands
            .iter()
            .map(|(p, a)| {
                let mut c = Command::new(p);
                c.args(a);
                c
            })
            .collect();
        pipe(prepared, commands, limits).await
    }

    /// Trusted binding entry. The canonical intent covers every stage in order.
    pub async fn pipe_with(
        &self,
        key: &str,
        commands: Vec<Command>,
        intent: &[u8],
        options: RunOptions,
        expected: Option<String>,
        limits: ExecOptions,
    ) -> Result<(Receipt, Option<pipeline::Report>), Error> {
        if intent.is_empty() {
            return Err(Denial::Invalid.into());
        }
        let prepared = self
            .prepare(key, options, expected, &limits, |h| h.field("pipeline.v1", intent))
            .await?;
        pipe(prepared, commands, limits).await
    }

    /// Only a newly admitted request receives a terminal. A repeat cannot
    /// regain keyboard authority by retrieving the same receipt.
    pub async fn terminal(
        &self,
        key: &str,
        command: Command,
        intent: &[u8],
        options: RunOptions,
        expected: Option<String>,
    ) -> Result<(Receipt, Option<Arc<Terminal>>), Error> {
        self.terminal_with(key, command, intent, options, expected, ExecOptions::default())
            .await
    }

    /// Terminal with host-supplied service and reservation requirements.
    /// Interactive input must go through the keyboard grant.
    pub async fn terminal_with(
        &self,
        key: &str,
        command: Command,
        intent: &[u8],
        options: RunOptions,
        expected: Option<String>,
        limits: ExecOptions,
    ) -> Result<(Receipt, Option<Arc<Terminal>>), Error> {
        let mut command = command;
        limits.apply(std::slice::from_mut(&mut command))?;
        if intent.is_empty() || limits.input.is_some() {
            return Err(Denial::Invalid.into());
        }
        let prepared = self
            .prepare(key, options, expected, &limits, |h| h.field("terminal.v1", intent))
            .await?;
        tokio::spawn(async move {
            let owner = prepared.owner.clone();
            let deadline = prepared.options.deadline;
            let (receipt, work) = prepared.admit(1).await?;
            let Some(handoff) = work.and_then(|mut group| group.pop()) else {
                return Ok((receipt, None));
            };
            let custody = handoff.custody;
            let terminal = tokio::task::spawn_blocking(move || Terminal::open(handoff.launch, &command)).await;
            let Ok(Ok(terminal)) = terminal else {
                tokio::spawn(async move {
                    if custody.wait_cleanup().await.is_some() {
                        let _ = owner.settle(receipt.obligation).await;
                    }
                });
                return Err(Error::Unavailable);
            };
            let terminal = Arc::new(terminal);
            let retained = terminal.clone();
            tokio::spawn(async move {
                // Losing the opening reply must never drop the last terminal.
                let mut report = Report::receipt_only(receipt);
                report.start_known = true;
                report.started = true;
                let wait = retained.child().wait();
                let root = if let Some(end) = deadline {
                    match tokio::time::timeout_at(end.into(), wait).await {
                        Ok(exit) => exit.ok(),
                        Err(_) => {
                            report.timed_out = true;
                            custody.cancel();
                            None
                        }
                    }
                } else {
                    wait.await.ok()
                };
                report.cancelled = !report.timed_out && custody.snapshot().cancel_requested;
                let stopped = retained.stop(Some(limits.grace)).await.ok();
                let exit = root.or(stopped);
                report.outcome = if report.timed_out {
                    Outcome::Timeout
                } else if report.cancelled {
                    Outcome::Cancelled
                } else {
                    match exit.as_ref() {
                        Some(exit) if exit.success() => Outcome::Success,
                        Some(_) => Outcome::Failure,
                        None => Outcome::Unknown,
                    }
                };
                report.exit_code = exit.and_then(|exit| exit.code);
                drop(retained);
                let _ = custody.wait_cleanup().await;
                let _ = commit(&owner, report).await;
            });
            Ok((receipt, Some(terminal)))
        })
        .await
        .map_err(|_| Error::Unavailable)?
    }
}

async fn run(prepared: Prepared, command: Command, limits: ExecOptions) -> Result<Report, Error> {
    tokio::spawn(async move {
        let owner = prepared.owner.clone();
        let (receipt, result) = perform(prepared, vec![command], limits, true).await?;
        let Some(mut result) = result else {
            return owner
                .call(move |w| {
                    let mut report = w.journal.report(receipt)?;
                    w.live_start(&mut report);
                    Ok(report)
                })
                .await;
        };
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
    })
    .await
    .map_err(|_| Error::Unavailable)?
}

async fn pipe(
    prepared: Prepared,
    commands: Vec<Command>,
    limits: ExecOptions,
) -> Result<(Receipt, Option<pipeline::Report>), Error> {
    if commands.is_empty() {
        return Err(Denial::Invalid.into());
    }
    tokio::spawn(async move {
        let owner = prepared.owner.clone();
        let (receipt, result) = perform(prepared, commands, limits, false).await?;
        let Some(outcome) = result else {
            return Ok((receipt, None));
        };
        let mut report = summary(receipt, &outcome);
        // Pipeline success is never inferred from a single exit code.
        report.exit_code = None;
        let receipt = commit(&owner, report).await?.receipt;
        Ok((receipt, Some(outcome)))
    })
    .await
    .map_err(|_| Error::Unavailable)?
}

async fn perform(
    prepared: Prepared,
    commands: Vec<Command>,
    limits: ExecOptions,
    single_command: bool,
) -> Result<(Receipt, Option<pipeline::Report>), Error> {
    let owner = prepared.owner.clone();
    let deadline = prepared.options.deadline;
    let mut commands = commands;
    limits.apply(&mut commands)?;
    let (receipt, work) = prepared.admit(commands.len()).await?;
    let Some(work) = work else { return Ok((receipt, None)) };
    let mut pipe = Pipeline::new(commands);
    if single_command {
        pipe.command_capture();
    }
    pipe.timeout = deadline.map(|d| d.saturating_duration_since(std::time::Instant::now()));
    pipe.grace = limits.grace;
    pipe.max_output_bytes = limits.max_output_bytes;
    pipe.input = limits.input;
    let launches = work.into_iter().map(|h| h.launch).collect();
    match pipe.run_managed(launches).await {
        Ok(report) => Ok((receipt, Some(report))),
        Err(error) => {
            owner.settle(receipt.obligation).await?;
            Err(Error::InvalidPipeline(error))
        }
    }
}

fn summary(receipt: Receipt, outcome: &pipeline::Report) -> Report {
    let mut report = Report::receipt_only(receipt);
    report.outcome = outcome.result;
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
