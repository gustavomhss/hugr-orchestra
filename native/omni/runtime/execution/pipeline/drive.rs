//! Spawn on workers, sink first. Stop and drain every started position concurrently.

use std::future::pending;
use std::time::Duration;

use hugr_fabric::{CancellationToken, ErrorCode};
use tokio::task::JoinSet;
use tokio::time::{Instant, sleep_until};

use super::{Custody, Failure, Invalid, Launch, Outcome, Pipeline, Report, report};
use crate::execution::ManagedChild;
use crate::execution::pipes::{Pending, prepare};

pub(super) async fn run(pipeline: Pipeline, launches: Vec<Launch>) -> Result<Report, Invalid> {
    let started = Instant::now();
    let Pipeline {
        commands,
        destination,
        command_capture,
        mut input,
        timeout,
        grace,
        max_output_bytes,
        cancel,
    } = pipeline;
    let max = Duration::from_millis(u64::from(u32::MAX));
    if grace > max || timeout.is_some_and(|duration| duration > max) {
        return Err(Invalid::Duration);
    }
    let positions: Vec<_> = launches.iter().map(Launch::custody).collect();
    let mut stages = prepare(commands, launches, input.is_some(), grace)?;
    let Some(last) = positions.last() else {
        return Err(Invalid::Positions);
    };
    let redirected = destination.is_some();
    if let Some(writer) = destination {
        stages.last_mut().ok_or(Invalid::Positions)?.ports.redirect(writer);
    }
    let cancel = cancel.child_token();
    let final_output = last.streams();
    for custody in &positions {
        custody.link_group(&cancel);
        let streams = custody.streams();
        streams.limits(max_output_bytes, max_output_bytes);
        if !command_capture || positions.len() != 1 {
            streams.diagnostic_tail(64 << 10);
        }
    }
    let mut errors = vec![None; positions.len()];
    let stop = CancellationToken::new();
    // If the owner abandons this private future mid-Spawn, disarm later positions. Dropping
    // an in-flight blocking worker's output hands cleanup to its ordinary Child drop path.
    let _guard = stop.clone().drop_guard();
    let deadline = timeout.map(|duration| started + duration);
    let mut decision = None;
    let mut workers = JoinSet::new();
    while let Some(stage) = stages.pop() {
        let position = stages.len();
        if let Some(reason) = interrupted(&cancel, deadline, &final_output) {
            decision = Some(reason);
            break;
        }
        if stop.is_cancelled() {
            decision = Some(Outcome::Failure);
            break;
        }
        let gate = stop.clone();
        let group = cancel.clone();
        let mut launch = tokio::task::spawn_blocking(move || {
            let Pending { launch, command, ports } = stage;
            if gate.is_cancelled() || group.is_cancelled() {
                return None;
            }
            Some(launch.spawn_stage(&command, ports))
        });
        let result = tokio::select! {
            biased;
            reason = interruption(&cancel, deadline, &final_output) => {
                decision = Some(reason);
                stop.cancel();
                positions[position].cancel();
                // Pending endpoints must close before waiting for any child.
                stages.clear();
                launch.await
            }
            result = &mut launch => result,
        };
        match result {
            Ok(Some(Ok(child))) => {
                let bytes = if position == 0 { input.take() } else { None };
                let owner = positions[position].clone();
                let signal = stop.clone();
                workers.spawn(async move { (position, finish(child, owner, bytes, grace, signal).await) });
            }
            Ok(Some(Err(error))) => {
                decision.get_or_insert(if error.code() == ErrorCode::Aborted {
                    Outcome::Cancelled
                } else {
                    Outcome::Failure
                });
                break;
            }
            Ok(None) => {
                decision.get_or_insert(if cancel.is_cancelled() {
                    Outcome::Cancelled
                } else {
                    Outcome::Failure
                });
                break;
            }
            Err(_) => {
                decision.get_or_insert(Outcome::Unknown);
                break;
            }
        }
        if decision.is_some() {
            break;
        }
    }
    drop(stages);
    if decision.is_some() {
        stop.cancel();
    }
    while !workers.is_empty() {
        tokio::select! {
            biased;
            reason = interruption(&cancel, deadline, &final_output), if decision.is_none() => {
                decision = Some(reason);
                stop.cancel();
            }
            done = workers.join_next() => match done {
                Some(Ok((position, failure))) => {
                    if failure.is_some() {
                        decision.get_or_insert(Outcome::Failure);
                        stop.cancel();
                    }
                    errors[position] = failure;
                }
                _ => { decision.get_or_insert(Outcome::Unknown); stop.cancel(); }
            }
        }
    }
    // Includes transfer to the asynchronous rollback path after failed assembly.
    for custody in &positions {
        let _ = custody.wait_cleanup().await;
    }
    if decision.is_none() {
        decision = interrupted(&cancel, deadline, &final_output);
    }
    Ok(report(&positions, errors, decision, redirected))
}

use crate::execution::streams::Streams;

fn interrupted(cancel: &CancellationToken, deadline: Option<Instant>, output: &Streams) -> Option<Outcome> {
    if cancel.is_cancelled() {
        Some(Outcome::Cancelled)
    } else if deadline.is_some_and(|at| Instant::now() >= at) {
        Some(Outcome::Timeout)
    } else if output.overflowed() {
        Some(Outcome::OutputLimit)
    } else {
        None
    }
}

async fn interruption(cancel: &CancellationToken, deadline: Option<Instant>, output: &Streams) -> Outcome {
    tokio::select! {
        biased;
        _ = cancel.cancelled() => Outcome::Cancelled,
        _ = async {
            if let Some(at) = deadline { sleep_until(at).await } else { pending().await }
        } => Outcome::Timeout,
        _ = output.overflow() => Outcome::OutputLimit,
    }
}

/// Feed in parallel with wait. A program closing its own input is a legal early consumer.
async fn input_failure(child: &ManagedChild, input: Option<Vec<u8>>) -> Failure {
    if let (ManagedChild::Pipe(pipe), Some(bytes)) = (child, input) {
        let result = match pipe.write(bytes).await {
            Ok(()) => pipe.close_stdin().await,
            Err(error) => Err(error),
        };
        if let Err(error) = result
            && error.code() != ErrorCode::Closed
        {
            return Failure::from(&error);
        }
    }
    pending().await
}

async fn finish(
    child: ManagedChild,
    owner: Custody,
    input: Option<Vec<u8>>,
    grace: Duration,
    stop: CancellationToken,
) -> Option<Failure> {
    let streams = owner.streams();
    let mut failure = None;
    let root = tokio::select! {
        exited = child.wait() => Some(exited),
        error = input_failure(&child, input) => { failure = Some(error); stop.cancel(); None }
        _ = stop.cancelled() => None,
    };
    let end = Instant::now() + grace;
    if let Some(exit) = root {
        if let Err(error) = &exit {
            failure = Some(Failure::from(error));
            stop.cancel();
        }
        owner.record_root(exit);
        tokio::select! {
            _ = streams.ended() => {}
            _ = sleep_until(end) => {}
            _ = stop.cancelled() => {}
        }
    }
    let stopped = child.stop(Some(end.saturating_duration_since(Instant::now()))).await;
    match stopped {
        Ok(exit) => owner.record_root(Ok(exit)),
        Err(error) => {
            failure.get_or_insert_with(|| Failure::from(&error));
            stop.cancel();
        }
    }
    drop(child);
    streams.ended().await;
    failure
}
