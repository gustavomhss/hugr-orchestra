//! Bounded Trace v1 reader. No artifact resolver or process handle is involved.
//! Call from a worker when the reader may block.
mod parse;

use std::{fmt, io::Read};

/// Metadata scoped to one execution. IDs never grant permission.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct Execution {
    /// Execution ID.
    pub id: String,
    /// Session ID at start.
    pub session: String,
    /// Display name, not a locator.
    pub name: String,
    /// Lifetime owner.
    pub owner: String,
    /// Target ID at start.
    pub target: String,
    /// Target operating system.
    pub os: String,
    /// Target architecture.
    pub arch: String,
    /// Session capability at execution time.
    pub sessions: String,
    /// Memory capability, including explicit unknown or unsupported.
    pub memory: String,
    /// CPU capability.
    pub cpu: String,
}

/// Reference to one producer's bytes. The source supplies a separate binding.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct Artifact {
    /// Execution-relative opaque ID.
    pub id: String,
    /// Expected size.
    pub bytes: u64,
    /// Lowercase SHA-256.
    pub sha256: String,
}

/// An observed process outcome, independent of later cleanup.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct Outcome {
    /// Closed v1 reason.
    pub reason: String,
    /// Operating system exit code when supplied.
    pub code: Option<u32>,
    /// Signal name when supplied.
    pub signal: Option<String>,
}

impl Outcome {
    /// Only a normal exit with code zero proves command success.
    pub fn success(&self) -> bool {
        self.reason == "exit" && self.code == Some(0)
    }
}

/// Tree measurements. Absent metrics are unknown.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct Sample {
    /// Resident set size in bytes.
    pub rss_bytes: Option<u64>,
    /// Accumulated CPU milliseconds.
    pub cpu_ms: Option<u64>,
}

/// Facts preserved from a v1 event.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub enum Detail {
    /// Execution began.
    Started,
    /// A measurement was taken.
    Sample(Sample),
    /// The root exited.
    RootExited(Outcome),
    /// The tree is confirmed gone.
    TreeStopped,
    /// The producer reported a file.
    Artifact(Artifact),
}

/// An event in its owning trace. Execution identity is checked once on ingestion.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct Event {
    /// Original sequence, never renumbered.
    pub seq: u64,
    /// Unix milliseconds, for display only.
    pub at_ms: u64,
    /// Validated observation.
    pub detail: Detail,
}

/// Read errors carry only fixed schema labels, never input data.
#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    /// Reading failed.
    Read,
    /// Document exceeded its byte budget.
    Limit,
    /// Invalid UTF-8 or JSON.
    Json,
    /// Schema or lifecycle violation.
    Invalid(&'static str),
    /// Invalid exclusive cursor.
    Cursor,
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Read => f.write_str("Trace read failed. Check source access and retry."),
            Self::Limit => f.write_str("Trace exceeds the input budget. Request a smaller slice."),
            Self::Json => f.write_str("Invalid JSON. Supply a complete UTF-8 document."),
            Self::Invalid(field) => write!(f, "Invalid Trace v1 at {field}. Check the producer's format."),
            Self::Cursor => f.write_str("Cursor outside this execution. Read from 0 to recover."),
        }
    }
}
impl std::error::Error for Error {}

/// A nonempty, validated document. No authority or local path comes from the wire.
#[derive(Debug)]
pub struct Trace {
    execution: Execution,
    events: Vec<Event>,
}

/// Borrowed suffix after an exclusive cursor.
#[derive(Debug)]
pub struct Replay<'a> {
    /// Only received events.
    pub events: &'a [Event],
    /// Last observed sequence.
    pub cursor: u64,
    /// Missing sequence numbers after the input cursor through this page.
    pub missing: u64,
}

impl Trace {
    /// Read at most the budget plus one probe byte. Decode only after admission.
    pub fn read(source: impl Read, limit: usize) -> Result<Self, Error> {
        admit(source, limit, parse::decode)
    }

    /// Execution shared by every event.
    pub fn execution(&self) -> &Execution {
        &self.execution
    }
    /// Ordered observations. Missing positions take no space.
    pub fn events(&self) -> &[Event] {
        &self.events
    }

    /// Resume after a sequence, including a cursor inside a hole.
    pub fn replay(&self, after: i64) -> Result<Replay<'_>, Error> {
        let after = u64::try_from(after).map_err(|_| Error::Cursor)?;
        let cursor = self.events.last().ok_or(Error::Cursor)?.seq;
        if after > cursor {
            return Err(Error::Cursor);
        }
        let events = &self.events[self.events.partition_point(|e| e.seq <= after)..];
        Ok(Replay {
            events,
            cursor,
            missing: cursor - after - events.len() as u64,
        })
    }
}

fn admit(source: impl Read, limit: usize, decode: impl FnOnce(&[u8]) -> Result<Trace, Error>) -> Result<Trace, Error> {
    let mut raw = Vec::new();
    source
        .take((limit as u64).saturating_add(1))
        .read_to_end(&mut raw)
        .map_err(|_| Error::Read)?;
    if raw.len() > limit {
        return Err(Error::Limit);
    }
    decode(&raw)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn admit_before_decode() {
        let mut raw = include_bytes!("../../../../contracts/fixtures/linux-reconnect.json").to_vec();
        raw.extend([b' '; 32]);
        let limit = raw.len();
        let mut decodes = 0;
        let mut decode = |b: &[u8]| {
            decodes += 1;
            parse::decode(b)
        };
        assert!(admit(&raw[..], limit, &mut decode).is_ok());
        raw.push(b' ');
        assert_eq!(admit(&raw[..], limit, &mut decode).unwrap_err(), Error::Limit);
        raw.extend([b' '; 7]);
        let mut input = &raw[..];
        assert_eq!(admit(&mut input, limit, &mut decode).unwrap_err(), Error::Limit);
        assert_eq!(input.len(), 7);
        assert_eq!(decodes, 1);
    }
}
