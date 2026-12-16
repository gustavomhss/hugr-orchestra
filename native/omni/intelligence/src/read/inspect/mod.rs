//! Select an inclusive historical interval without moving a replay cursor.
mod reference;
pub use reference::{Reference, Selection};

use super::trace::{Detail, Event, Execution, Trace};
use crate::Access;
use std::fmt;

/// An unsuccessful lookup never silently opens a different attempt or interval.
#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    /// Invalid citation or mismatched identity.
    Reference,
    /// More than one eligible copy.
    Ambiguous,
    /// The host cannot confirm access now.
    Denied,
    /// Only the unavailable origin can authorize this read.
    Reconnect,
    /// Invalid endpoints.
    Range,
    /// Position outside confirmed coverage.
    Outside,
    /// No events are available in this window.
    Empty,
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Reference => "Invalid reference. Check the source, target, session and stream.",
            Self::Ambiguous => "Multiple copies match. Select one source first.",
            Self::Denied => "Access unavailable. Refresh this reader's authorization.",
            Self::Reconnect => "Reconnect to the origin to confirm access to this reference.",
            Self::Range => "Invalid inclusive range. Choose ordered positions starting at one.",
            Self::Outside => "Position unavailable. Open the whole attempt separately.",
            Self::Empty => "No confirmed event in this window. Request more coverage.",
        })
    }
}
impl std::error::Error for Error {}

/// A single source selected by the host. No path or permission is derived from its IDs.
pub struct Evidence<'a> {
    origin: &'a str,
    stream: &'a str,
    execution: &'a Execution,
    events: &'a [Event],
    lower: u64,
    upper: u64,
    samples: Vec<usize>,
    files: Vec<usize>,
    root: Option<&'a Event>,
    cleanup: Option<&'a Event>,
    gap: Option<(u64, u64)>,
}

impl<'a> Evidence<'a> {
    pub(crate) fn latest(&self) -> Option<u64> {
        self.events.last().map(|e| e.seq)
    }

    pub(crate) fn tail(&self, after: u64) -> &'a [Event] {
        &self.events[self.events.partition_point(|event| event.seq <= after)..]
    }

    /// The document describes missing positions from 1 to its last event.
    pub fn trace(origin: &'a str, t: &'a Trace) -> Self {
        Self::index(origin, "trace", t.execution(), t.events(), 1)
    }

    /// Index a validated stream slice. The host supplies the first covered position.
    /// Events earlier than this boundary are unknown, not counted as lost.
    pub fn window(
        origin: &'a str,
        stream: &'a str,
        execution: &'a Execution,
        events: &'a [Event],
        lower: u64,
    ) -> Result<Self, Error> {
        if origin.is_empty()
            || stream.is_empty()
            || lower == 0
            || events.first().is_some_and(|e| e.seq < lower)
            || events.windows(2).any(|w| w[0].seq >= w[1].seq)
            || events.last().is_some_and(|e| e.seq > (1 << 53) - 1)
        {
            return Err(Error::Range);
        }
        Ok(Self::index(origin, stream, execution, events, lower))
    }

    fn index(origin: &'a str, stream: &'a str, execution: &'a Execution, events: &'a [Event], lower: u64) -> Self {
        let mut source = Self {
            origin,
            stream,
            execution,
            events,
            lower,
            upper: events.last().map_or(0, |e| e.seq),
            samples: vec![],
            files: vec![],
            root: None,
            cleanup: None,
            gap: None,
        };
        let mut next = lower;
        for (i, e) in events.iter().enumerate() {
            if e.seq > next && e.seq > 2 && source.cleanup.is_none() && source.gap.is_none() {
                source.gap = Some((next, e.seq - 1));
            }
            match &e.detail {
                Detail::RootExited(_) => source.root = Some(e),
                Detail::TreeStopped => source.cleanup = Some(e),
                Detail::Sample(_) => source.samples.push(i),
                Detail::Artifact(_) => source.files.push(i),
                Detail::Started => {}
            }
            next = e.seq + 1;
        }
        source
    }

    /// Source identity within this installation.
    pub fn origin(&self) -> &str {
        self.origin
    }
    /// The bound attempt metadata.
    pub fn execution(&self) -> &Execution {
        self.execution
    }
    /// Stream identity for access checks.
    pub fn stream(&self) -> &str {
        self.stream
    }

    fn focus(&self) -> (u64, u64) {
        if let Some(e) = self.root {
            if matches!(&e.detail,Detail::RootExited(o) if !o.success()) {
                return (e.seq, e.seq);
            }
        } else if let Some(gap) = self.gap {
            return gap;
        }
        (self.upper, self.upper)
    }
    fn at(&self, pos: u64) -> Selection {
        let i = self.events.partition_point(|e| e.seq < pos);
        if let Some(right) = self.events.get(i)
            && right.seq > pos
        {
            let first = i.checked_sub(1).map_or(self.lower, |j| self.events[j].seq + 1);
            return Selection::new(self.stream, first, right.seq - 1);
        }
        Selection::new(self.stream, pos, pos)
    }
    /// Navigate to an observation or an entire contiguous gap in one step.
    pub fn navigate(&self, current: &Selection, action: Move) -> Result<Selection, Error> {
        self.bounds(current)?;
        let pos = match action {
            Move::First => self.lower,
            Move::Last => self.upper,
            Move::Previous if current.from_seq > self.lower => current.from_seq - 1,
            Move::Next if current.last() < self.upper => current.last() + 1,
            _ => return Ok(current.clone()),
        };
        Ok(self.at(pos))
    }
    fn bounds(&self, s: &Selection) -> Result<(), Error> {
        s.check()?;
        if s.stream_id != self.stream {
            return Err(Error::Reference);
        }
        if s.from_seq < self.lower || s.last() > self.upper {
            return Err(Error::Outside);
        }
        Ok(())
    }
}

/// Keyboard-independent movement, including missing positions.
#[derive(Clone, Copy)]
pub enum Move {
    /// First covered position.
    First,
    /// Last covered position.
    Last,
    /// One observation or gap back.
    Previous,
    /// One observation or gap forward.
    Next,
}

/// Borrowed evidence. Local display and agent answers consume this same selection.
#[derive(Debug)]
pub struct View<'a> {
    /// Selection with the session and stream filled in.
    pub citation: Reference,
    /// Observations actually present in the inclusive interval.
    pub events: &'a [Event],
    /// Exact count of missing positions inside this interval.
    pub missing: u64,
    /// Last sample at or before the selection start.
    pub sample: Option<&'a Event>,
    /// Age at the first selected event, when calculable.
    pub age_ms: Option<u64>,
    /// Whole-attempt evidence. Compare sequence with the selected interval before attribution.
    pub root: Option<&'a Event>,
    /// Whole-attempt tree confirmation, independent of the root outcome.
    pub cleanup: Option<&'a Event>,
    /// First artifact event strictly after the interval, if available.
    pub next_artifact: Option<&'a Event>,
    /// Timestamp of a confirmed start, when present.
    pub started_ms: Option<u64>,
}

/// Resolve one locally authorized source. The host checks expiry and permission for the current
/// reader on each lookup. No choice is made by recency, name or PID.
pub fn inspect<'a>(
    sources: &[Evidence<'a>],
    r: &Reference,
    access: impl Fn(&Evidence<'_>) -> Access,
) -> Result<View<'a>, Error> {
    r.check()?;
    let mut matched = sources.iter().filter(|s| {
        s.origin == r.origin_id
            && s.execution.id == r.execution_id
            && s.execution.target == r.target_id
            && r.session_id.as_ref().is_none_or(|id| id == &s.execution.session)
            && r.selection.as_ref().is_none_or(|sel| sel.stream_id == s.stream)
    });
    let source = matched.next().ok_or(Error::Reference)?;
    match access(source) {
        Access::Allowed => {}
        Access::Denied => return Err(Error::Denied),
        Access::Reconnect => return Err(Error::Reconnect),
    }
    if matched.next().is_some() {
        return Err(Error::Ambiguous);
    }
    if source.events.is_empty() {
        return Err(Error::Empty);
    }
    let selection = r.selection.clone().unwrap_or_else(|| {
        let (a, b) = source.focus();
        Selection::new(source.stream, a, b)
    });
    source.bounds(&selection)?;
    let (a, b) = (selection.from_seq, selection.last());
    let first = source.events.partition_point(|e| e.seq < a);
    let end = source.events.partition_point(|e| e.seq <= b);
    let events = &source.events[first..end];
    let n = source.samples.partition_point(|i| source.events[*i].seq <= a);
    let sample = n.checked_sub(1).map(|j| &source.events[source.samples[j]]);
    let age_ms = events
        .first()
        .filter(|e| e.seq == a)
        .and_then(|e| e.at_ms.checked_sub(sample?.at_ms));
    let file = source.files.partition_point(|i| *i < end);
    let next_artifact = source.files.get(file).map(|i| &source.events[*i]);
    let mut citation = r.clone();
    citation.session_id = Some(source.execution.session.clone());
    citation.selection = Some(selection);
    Ok(View {
        citation,
        events,
        missing: b - a + 1 - events.len() as u64,
        sample,
        age_ms,
        root: source.root,
        cleanup: source.cleanup,
        next_artifact,
        started_ms: source
            .events
            .first()
            .filter(|e| matches!(e.detail, Detail::Started))
            .map(|e| e.at_ms),
    })
}
