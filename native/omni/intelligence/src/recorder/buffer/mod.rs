//! Fixed prefix and circular suffix. Only gaps need segment metadata.
use super::*;
use crate::{coverage::covered, source::Block};
use std::collections::VecDeque;

const SEGMENTS: usize = 1024;
#[derive(Clone, Copy)]
struct Run {
    start: u64,
    len: usize,
    gap: bool,
}
#[derive(Default)]
struct Bytes {
    bytes: VecDeque<u8>,
    runs: VecDeque<Run>,
}
impl Bytes {
    fn append(&mut self, start: u64, data: &[u8], gap: bool) -> Result<()> {
        if data.is_empty() {
            return Ok(());
        }
        if !gap
            && let Some(last) = self.runs.back_mut()
            && last.start + last.len as u64 == start
        {
            last.len += data.len()
        } else {
            if self.runs.len() == SEGMENTS {
                return Err(Error::Limit);
            }
            self.runs.push_back(Run {
                start,
                len: data.len(),
                gap,
            });
        }
        self.bytes.extend(data);
        Ok(())
    }
    fn remove(&mut self, mut n: usize) {
        self.bytes.drain(..n);
        while n > 0
            && let Some(run) = self.runs.front_mut()
        {
            let size = n.min(run.len);
            run.start += size as u64;
            run.len -= size;
            run.gap = false;
            n -= size;
            if run.len == 0 {
                self.runs.pop_front();
            }
        }
    }
    fn take(&mut self) -> Option<(u64, bool, Vec<u8>)> {
        let run = self.runs.front()?;
        let n = run.len.min(BATCH);
        let start = run.start;
        let gap = run.gap;
        let bytes = self.bytes.iter().take(n).copied().collect();
        self.remove(n);
        Some((start, gap, bytes))
    }
}
pub(super) struct Buffer {
    pub coverage: Coverage,
    edge: usize,
    prefix: usize,
    head: Bytes,
    tail: Bytes,
    last: u64,
    total: Option<u64>,
    gap: bool,
    pub since: Option<u64>,
}
impl Buffer {
    pub fn new(g: Output) -> Self {
        Self {
            edge: g.edge,
            coverage: Coverage {
                channel: g.channel,
                next: g.start,
                lost: Some(0),
                lag: 0,
                cut: 0,
                end: End::Unknown,
                revoked: false,
            },
            prefix: 0,
            head: Bytes::default(),
            tail: Bytes::default(),
            last: 0,
            total: g.dropped,
            gap: false,
            since: None,
        }
    }
    pub fn revoke(&mut self) {
        self.coverage.revoked = true;
        self.coverage.end = End::Interrupted;
        self.head = Bytes::default();
        self.tail = Bytes::default();
    }
    pub fn pending(&self) -> usize {
        self.head.bytes.len() + self.tail.bytes.len()
    }
    pub fn ready(&self, now: u64) -> bool {
        self.coverage.end != End::Unknown
            || self.head.bytes.len() >= BATCH
            || self.since.is_some_and(|t| now.saturating_sub(t) >= capture::WAIT)
    }
    pub fn take(&mut self) -> Option<(u64, bool, Vec<u8>)> {
        let item = self.head.take();
        if self.head.bytes.is_empty() {
            self.since = None;
        }
        if item.is_some() || self.coverage.end == End::Unknown {
            return item;
        }
        self.tail.take()
    }
    pub fn push(&mut self, b: &Block<'_>, now: u64) -> Result<()> {
        let c = &mut self.coverage;
        if c.revoked {
            return Err(Error::Denied);
        }
        if c.end != End::Unknown || b.id <= self.last || c.next.is_some_and(|x| b.start < x) {
            return Err(Error::Invalid);
        }
        let next = b.start.checked_add(b.data.len() as u64).ok_or(Error::Invalid)?;
        let lag = b.start - c.next.unwrap_or(b.start);
        let lost = if let (Some(old), Some(new)) = (self.total, b.dropped) {
            let delta = new.checked_sub(old).ok_or(Error::Invalid)?;
            let immediate = b.lost_before.unwrap_or(0);
            if immediate > delta {
                return Err(Error::Invalid);
            }
            covered((&b.channel, Some(0..delta)), (&b.channel, Some(0..immediate)))
        } else if self.last.checked_add(1) == Some(b.id) || (self.last == 0 && self.total.is_none()) {
            b.lost_before
        } else {
            None
        };
        self.total = b.dropped.or_else(|| self.total?.checked_add(lost?));
        c.lost = c.lost.and_then(|n| n.checked_add(lost?));
        c.lag += lag;
        self.gap |= lost != Some(0) || lag != 0;
        self.last = b.id;
        c.next = Some(next);
        c.end = b.end;
        // Feed only the remainder to the ring. Prefix bytes never re-enter it.
        let n = b.data.len().min(self.edge - self.prefix);
        if n > 0 {
            self.since.get_or_insert(now);
        }
        let remainder = &b.data[n..];
        let skip = remainder.len().saturating_sub(self.edge);
        let discard = (self.tail.bytes.len() + remainder.len() - skip).saturating_sub(self.edge);
        c.cut += (discard + skip) as u64;
        self.tail.remove(discard);
        if self.head.append(b.start, &b.data[..n], self.gap).is_err()
            || self
                .tail
                .append(b.start + (n + skip) as u64, &remainder[skip..], self.gap && n == 0)
                .is_err()
        {
            c.end = End::Interrupted;
            return Err(Error::Limit);
        }
        self.prefix += n;
        self.gap &= b.data.is_empty();
        Ok(())
    }
}
