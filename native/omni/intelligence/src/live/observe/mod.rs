//! Derive conclusions only from bounded, authorized facts. No transport or polling.
mod remote;
use super::{
    Error, Grant,
    source::{Attempt, Stream},
};
pub use remote::{Counts, Remote};

/// Time from a trusted clock, preserving the basis of comparison.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Age {
    /// Elapsed milliseconds from the observation itself.
    Source(u64),
    /// Only local receipt time is comparable.
    Received(u64),
    /// Neither is available.
    Unknown,
}
impl Age {
    /// All available timestamps have already been translated into the same clock domain.
    pub fn at(now: u64, source: Option<u64>, received: Option<u64>) -> Self {
        source
            .and_then(|n| now.checked_sub(n))
            .map(Self::Source)
            .or_else(|| received.and_then(|n| now.checked_sub(n)).map(Self::Received))
            .unwrap_or(Self::Unknown)
    }
}

/// Origin-owned counter with a stable identity per reset and stage.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Count {
    /// Executor, counter, unit, stage and coverage generation.
    pub key: [String; 5],
    /// Confirmed completions, irrespective of success.
    pub completed: u64,
    /// Confirmed denominator, when known.
    pub total: Option<u64>,
}
/// Evidence in the current interval.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Output {
    /// Complete output with no new text.
    Quiet,
    /// Confirmed terminal bytes, unrelated to disk traffic.
    Bytes(u64),
    /// A hole, including an unknown number of missed bytes.
    Incomplete,
    /// Not observed.
    Unknown,
}
/// Attempt-scoped observations. Timestamps in milliseconds.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sample {
    /// Origin time if comparable.
    pub measured: Option<u64>,
    /// Local receipt time.
    pub received: Option<u64>,
    /// Cumulative CPU in ms.
    pub cpu: Option<u64>,
    /// Output during this interval.
    pub output: Output,
    /// Explicit case count.
    pub count: Option<Count>,
    /// Confirmed root exit code, independent of the operation.
    pub exit: Option<i32>,
    /// Positive cleanup confirmation only.
    pub cleaned: bool,
    /// Confirmed output closure, independently of cleanup.
    pub drained: bool,
}
/// Optional, authorized drill-down. A listening port is not readiness.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Details {
    /// Process ID and source label.
    pub processes: Vec<(u32, String)>,
    /// Resident memory in bytes.
    pub rss: Option<u64>,
    /// Cumulative disk reads and writes in bytes.
    pub disk: [Option<u64>; 2],
    /// Owning process and listening port.
    pub ports: Vec<(u32, u16)>,
    /// Incomplete process tree coverage.
    pub partial: bool,
}
/// One observation per attempt. Only the current sample and computed deltas survive.
pub struct Observation {
    attempt: Attempt,
    stream: Stream<Sample>,
    delta: Option<u64>,
    cpu: Option<u64>,
}
/// Borrowed interpretation, valid only for the authorized read.
#[derive(Debug)]
pub struct Facts<'a> {
    /// Attempt identity checked against the request by the consumer.
    pub attempt: &'a Attempt,
    /// Last confirmation.
    pub sample: &'a Sample,
    /// Source age or fallback.
    pub age: Age,
    /// CPU during a comparable interval.
    pub cpu_ms: Option<u64>,
    /// Confirmed new completions. None means unknown.
    pub progress: Option<u64>,
    /// The source can still vouch for this sample.
    pub current: bool,
}
impl Observation {
    /// Open the authorized stream for exactly one attempt.
    pub fn open(attempt: Attempt, g: Grant) -> Result<Self, Error> {
        Ok(Self {
            attempt,
            stream: Stream::new(g)?,
            delta: None,
            cpu: None,
        })
    }
    /// Ticket for the producer.
    pub fn ticket(&self) -> u64 {
        self.stream.ticket()
    }
    /// Preserve the last confirmed facts as historical.
    pub fn disconnect(&mut self) {
        self.stream.disconnect()
    }
    /// Restore authorization without treating historical evidence as current.
    pub fn reconnect(&mut self, g: Grant) -> Result<u64, Error> {
        self.stream.reconnect(g)
    }
    /// Apply one measurement from this specific producer.
    pub fn record(&mut self, a: &Attempt, ticket: u64, seq: u64, s: Sample, g: Grant) -> Result<bool, Error> {
        if a != &self.attempt {
            return Err(Error::Stale);
        }
        if s.count
            .as_ref()
            .is_some_and(|c| c.key.iter().any(String::is_empty) || c.total.is_some_and(|t| t < c.completed))
        {
            return Err(Error::Invalid);
        }
        let previous = self.stream.last(g)?;
        let before = previous.map(|(_, x)| x);
        let cpu = before.and_then(|old| s.cpu?.checked_sub(old.cpu?));
        let delta = before.and_then(|old| {
            let (first, last) = (old.count.as_ref()?, s.count.as_ref()?);
            if first.key != last.key || first.total.zip(last.total).is_some_and(|(a, b)| a != b) {
                return None;
            }
            last.completed.checked_sub(first.completed)
        });
        if !self.stream.publish(ticket, seq, s)? {
            return Ok(false);
        }
        self.delta = delta;
        self.cpu = cpu;
        Ok(true)
    }
    /// Fetch the authorized drill-down from the original attempt only on explicit demand.
    pub fn details<'a>(
        &self,
        grant: Grant,
        load: impl FnOnce(&Attempt) -> Option<&'a Details>,
    ) -> Result<&'a Details, Error> {
        self.stream.last(grant)?.ok_or(Error::Unavailable)?;
        if !self.stream.connected() {
            return Err(Error::Reconnect);
        }
        load(&self.attempt).ok_or(Error::Unavailable)
    }
    /// Read without sampling the origin again.
    pub fn facts(&self, g: Grant, now: u64) -> Result<Facts<'_>, Error> {
        let (_, sample) = self.stream.last(g)?.ok_or(Error::Unavailable)?;
        Ok(Facts {
            attempt: &self.attempt,
            sample,
            age: Age::at(now, sample.measured, sample.received),
            cpu_ms: self.cpu,
            progress: self.delta,
            current: self.stream.connected(),
        })
    }
}
