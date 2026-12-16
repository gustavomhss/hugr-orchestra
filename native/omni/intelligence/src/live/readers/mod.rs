//! Host-owned readers. All state transitions are short synchronous operations.
//! No reference to a producer window survives the current read.
mod bytes;
mod waits;
pub use bytes::*;
pub use waits::*;

use super::{Error, Grant, source::Attempt};
use crate::read::{
    inspect::{Evidence, Reference, Selection, View, inspect},
    trace::Event,
};

/// Event cursor and fixed selection are independent.
pub struct Timeline {
    key: Reference,
    group: u64,
    seen: u64,
}
impl Timeline {
    /// Attach to the C1 trace for a named attempt.
    pub fn new(a: &Attempt, g: Grant) -> Result<Self, Error> {
        g.check(g.group)?;
        let mut key = Reference::whole(&a.origin, &a.target, &a.execution);
        key.session_id = Some(a.session.clone());
        Ok(Self {
            key,
            group: g.group,
            seen: 0,
        })
    }
    /// Pin a citation, including a known hole, without pinning the event bytes.
    pub fn select(&mut self, s: Selection) {
        self.key.selection = Some(s)
    }
    /// Go back to the newest position in one action.
    pub fn present(&mut self) {
        self.key.selection = None
    }
    /// Last consumed sequence. Rendering does not advance it.
    pub fn cursor(&self) -> u64 {
        self.seen
    }
    /// Off-window selections remain pinned until an explicit action.
    pub fn read<'a>(&self, source: &Evidence<'a>, g: Grant) -> Result<(View<'a>, bool), Error> {
        g.check(self.group)?;
        let mut r = self.key.clone();
        let last = source.latest().ok_or(Error::Unavailable)?;
        if r.selection.is_none() {
            r.selection = Some(Selection::new("trace", last, last))
        }
        let newer = r.selection.as_ref().is_some_and(|s| last > s.last());
        let view = inspect(std::slice::from_ref(source), &r, |_| g.access).map_err(|_| Error::Unavailable)?;
        Ok((view, newer))
    }
    /// Confirm actual consumption of a live page from this source, never a historical click.
    pub fn consume(&mut self, source: &Evidence<'_>, g: Grant) -> Result<u64, Error> {
        g.check(self.group)?;
        let x = source.execution();
        if source.origin() != self.key.origin_id
            || source.stream() != "trace"
            || x.target != self.key.target_id
            || x.id != self.key.execution_id
            || self.key.session_id.as_ref() != Some(&x.session)
        {
            return Err(Error::Stale);
        }
        let events = source.tail(self.seen);
        let cursor = events.last().map_or(self.seen, |e: &Event| e.seq);
        let missed = cursor - self.seen - events.len() as u64;
        self.seen = cursor;
        Ok(missed)
    }
}
