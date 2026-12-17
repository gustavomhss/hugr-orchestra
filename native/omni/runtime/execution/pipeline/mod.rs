//! Ordered stages travel through a single native pipe chain. A request owns one custody per
//! position and one aggregate decision, while the admission owner alone accounts for the charge.

mod drive;
#[cfg(test)]
mod tests;

use hugr_fabric::{CancellationToken, Command, Error, Stream};
use std::time::Duration;

use super::{Creation, Custody, Failure, Launch, Snapshot, Stage, streams::Capture};

/// A pre-effect refusal. Any transferred launch rights are returned unused.
#[derive(Debug)]
pub enum Invalid {
    /// Empty chain or stage identities unrelated to the ordered request.
    Positions,
    /// A stage contains collective options or a PTY.
    Options(usize),
    /// An invalid program or argument.
    Command {
        /// Zero-based declaration order.
        position: usize,
        /// Original Core validation failure.
        error: Error,
    },
    /// The shared grace or timeout exceeds the Core's millisecond range.
    Duration,
    /// Native pipe allocation failed before any launch.
    Pipe(Error),
}

/// Overall decision. A diagnostic alone never determines this result.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    /// All roots completed successfully and the final output is complete.
    Success,
    /// A stage failed, even if the last program exited successfully.
    Failure,
    /// Explicit cancellation won before a final decision.
    Cancelled,
    /// The one end-to-end deadline won.
    Timeout,
    /// The final stdout exceeded the requested bound.
    OutputLimit,
    /// Insufficient evidence to infer an outcome.
    Unknown,
}

/// A position never disappears, even when launch was prevented.
#[derive(Debug)]
pub struct StageOutcome {
    /// Creation, native exit and cleanup facts for this position.
    pub facts: Snapshot,
    /// Retained tail of stderr for pipelines, never mixed into stdout.
    pub diagnostic: Capture,
    /// An input or stop error independent of creation or native exit.
    pub error: Option<Failure>,
}

/// Public positions are always in declaration order.
#[derive(Debug)]
pub struct Report {
    /// Aggregate decision.
    pub result: Outcome,
    /// Last program's stdout when available. An empty capture differs from no capture.
    pub output: Option<Capture>,
    /// All outcomes including unstarted positions.
    pub stages: Vec<StageOutcome>,
    /// True only when every position is excluded or has a positive receipt.
    pub cleanup: bool,
}

/// Composition input. Durations apply once to the entire group.
pub struct Pipeline {
    commands: Vec<Command>,
    destination: Option<std::io::PipeWriter>,
    command_capture: bool,
    /// Bytes for the first command, followed by EOF.
    pub input: Option<Vec<u8>>,
    /// Remaining time after any prior wait at the origin.
    pub timeout: Option<Duration>,
    /// Shared termination interval.
    pub grace: Duration,
    /// Bound solely on the final stdout.
    pub max_output_bytes: usize,
    /// Owner cancellation. An observer leaving must not cancel this token.
    pub cancel: CancellationToken,
}

impl Pipeline {
    /// Describe the commands in data-flow order.
    pub fn new(commands: Vec<Command>) -> Self {
        Self {
            commands,
            destination: None,
            command_capture: false,
            input: None,
            timeout: None,
            grace: Duration::from_secs(2),
            max_output_bytes: 16 << 20,
            cancel: CancellationToken::new(),
        }
    }

    /// Forward the last stdout directly into a pipe instead of a capture.
    /// Drain the reader concurrently. The output limit applies only to captures.
    pub async fn run_streaming(mut self, writer: std::io::PipeWriter) -> Result<Report, Invalid> {
        self.destination = Some(writer);
        self.run().await
    }

    /// One managed command, as distinct from a one-stage pipeline.
    pub fn command_capture(&mut self) {
        self.command_capture = true;
    }

    /// No journal, IPC or shared admission. Zero identity is reserved for these local positions.
    pub async fn run(self) -> Result<Report, Invalid> {
        let count = u32::try_from(self.commands.len()).map_err(|_| Invalid::Positions)?;
        let mut launches = Vec::with_capacity(self.commands.len());
        for position in 0..count {
            let mut custody = Custody::new(Stage {
                owner: 0,
                obligation: 0,
                position,
            });
            launches.push(custody.begin().ok_or(Invalid::Positions)?);
        }
        self.run_managed(launches).await
    }

    /// The owner retains a custody clone per position and settles its one debit separately.
    pub async fn run_managed(self, launches: Vec<Launch>) -> Result<Report, Invalid> {
        drive::run(self, launches).await
    }
}

fn report(custodies: &[Custody], errors: Vec<Option<Failure>>, decision: Option<Outcome>, redirected: bool) -> Report {
    let stages: Vec<_> = custodies
        .iter()
        .zip(errors)
        .map(|(custody, error)| StageOutcome {
            facts: custody.snapshot(),
            diagnostic: custody.streams().capture(Stream::Stderr),
            error,
        })
        .collect();
    let output = custodies
        .last()
        .filter(|last| {
            let status = last.snapshot();
            !redirected && status.creation == Creation::Started && !status.assembly_failed
        })
        .map(|last| last.streams().capture(Stream::Stdout));
    let cleanup = custodies.iter().all(|item| item.proof().is_some());
    let result = decision.unwrap_or_else(|| {
        if output.as_ref().is_some_and(|capture| capture.dropped != 0) {
            Outcome::OutputLimit
        } else if stages.iter().any(|stage| {
            stage.error.is_some()
                || stage.facts.start_failure.is_some()
                || stage.facts.root.as_ref().is_some_and(|exit| !exit.success())
        }) {
            Outcome::Failure
        } else if (!redirected && !output.as_ref().is_some_and(|capture| capture.complete))
            || stages.iter().any(|stage| stage.facts.root.is_none())
        {
            Outcome::Unknown
        } else {
            Outcome::Success
        }
    });
    Report {
        result,
        output,
        stages,
        cleanup,
    }
}
