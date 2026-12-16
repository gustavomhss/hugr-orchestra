//! Bytes are positioned in the producer's delivered stream, excluding original drops.
use crate::{
    coverage::covered,
    live::{Error, Grant, source::Attempt, token},
};
use std::collections::HashMap;

/// One source within the authorized attempt.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Channel {
    /// Output pipe.
    Stdout,
    /// Error pipe.
    Stderr,
    /// Merged terminal stream.
    Pty,
}
/// Explicit end state of this channel only.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum End {
    /// No confirmation.
    Unknown,
    /// Source drained.
    Complete,
    /// Interrupted at source.
    Interrupted,
}
/// Borrowed contiguous block in C1's authorized window, split at every source gap.
pub struct Block<'a> {
    /// Bound attempt.
    pub attempt: &'a Attempt,
    /// Producer channel.
    pub channel: Channel,
    /// Stable increasing block ordinal, including empty loss notices.
    pub id: u64,
    /// Offset of first available byte, excluding origin losses.
    pub start: u64,
    /// No copy per reader until explicitly queued.
    pub data: &'a [u8],
    /// Loss immediately before this block. None means unquantifiable.
    pub lost_before: Option<u64>,
    /// Cumulative loss through this block, if supplied.
    pub dropped: Option<u64>,
    /// Channel state after the last byte.
    pub end: End,
}
/// At most one bounded answer per reader, dropped on interruption.
#[derive(Debug)]
pub struct Chunk {
    /// Unique delivery receipt, including empty final blocks.
    pub receipt: u64,
    /// Missed delivered bytes owing to reader lag.
    pub lag: u64,
    /// Source loss distinct from reader lag.
    pub lost: Option<u64>,
    /// Authorized bytes.
    pub bytes: Vec<u8>,
    /// State after consumption.
    pub end: End,
    next: Position,
}
#[derive(Default, Debug, Clone, Copy)]
struct Position {
    offset: u64,
    block: u64,
    dropped: u64,
    unknown: bool,
    ended: bool,
}
struct Slot {
    group: u64,
    position: Position,
    pending: Option<Chunk>,
}
/// Opaque per-consumer handle.
#[derive(Debug, Clone, Copy, Hash, PartialEq, Eq)]
pub struct Reader(u64);
/// A channel has one shared window and a fixed number of delivery slots.
pub struct Readers {
    key: Attempt,
    channel: Channel,
    slots: HashMap<Reader, Slot>,
    limit: usize,
    chunk: usize,
}
impl Readers {
    /// Maximum aggregate payload is slots times chunk. Host reserves it before attaching.
    pub fn new(key: Attempt, channel: Channel, slots: usize, chunk: usize) -> Result<Self, Error> {
        if slots == 0 || slots > 64 || chunk == 0 || chunk > 65536 {
            return Err(Error::Limit);
        }
        Ok(Self {
            key,
            channel,
            slots: HashMap::new(),
            limit: slots,
            chunk,
        })
    }
    /// New readers never inherit an earlier reader's position.
    pub fn join(&mut self, g: Grant) -> Result<Reader, Error> {
        g.check(g.group)?;
        if self.slots.len() >= self.limit {
            return Err(Error::Limit);
        }
        let id = Reader(token());
        self.slots.insert(
            id,
            Slot {
                group: g.group,
                position: Position::default(),
                pending: None,
            },
        );
        Ok(id)
    }
    /// Disconnect discards the pending answer. Reauthorization is required on the next read.
    pub fn disconnect(&mut self, id: Reader) {
        if let Some(slot) = self.slots.get_mut(&id) {
            slot.pending = None;
        }
    }
    /// Exit or revoke without affecting other readers.
    pub fn leave(&mut self, id: Reader) {
        self.slots.remove(&id);
    }
    /// Active reservations and actual pending bytes.
    pub fn usage(&self) -> (usize, usize) {
        (
            self.slots.len() * self.chunk,
            self.slots
                .values()
                .filter_map(|x| x.pending.as_ref())
                .map(|x| x.bytes.len())
                .sum(),
        )
    }
    fn check(&mut self, id: Reader, g: Grant) -> Result<&mut Slot, Error> {
        let group = self.slots.get(&id).ok_or(Error::Stale)?.group;
        if let Err(e) = g.check(group) {
            self.disconnect(id);
            if e == Error::Denied {
                self.leave(id)
            }
            return Err(e);
        }
        self.slots.get_mut(&id).ok_or(Error::Stale)
    }
    /// Prepare one response only. Return false when caught up or already pending.
    pub fn queue(&mut self, id: Reader, g: Grant, b: &Block<'_>) -> Result<bool, Error> {
        let cap = self.chunk;
        if self.channel != b.channel || self.key != *b.attempt {
            return Err(Error::Stale);
        }
        let slot = self.check(id, g)?;
        let pos = slot.position;
        if slot.pending.is_some() || pos.ended {
            return Ok(false);
        }
        if b.id == 0 || b.id < pos.block {
            return Err(Error::Stale);
        }
        let offset = pos.offset.max(b.start);
        let index = usize::try_from(offset - b.start).map_err(|_| Error::Invalid)?;
        let data = b.data.get(index..).ok_or(Error::Stale)?;
        if b.id == pos.block && data.is_empty() {
            return Ok(false);
        }
        let n = data.len().min(cap);
        let end = if n == data.len() { b.end } else { End::Unknown };
        let lag = offset - pos.offset;
        let lost = if b.id == pos.block {
            Some(0)
        } else if pos.unknown && b.dropped.is_some() {
            None
        } else if let Some(total) = b.dropped {
            let delta = total.checked_sub(pos.dropped).ok_or(Error::Conflict)?;
            if b.lost_before.is_some_and(|x| x > delta) {
                return Err(Error::Conflict);
            }
            // Cumulative and immediate notices refer to overlapping source loss.
            covered((&id, Some(0..delta)), (&id, Some(0..b.lost_before.unwrap_or(0))))
        } else if pos.block.checked_add(1) == Some(b.id) {
            b.lost_before
        } else {
            None
        };
        let next = Position {
            offset: offset.checked_add(n as u64).ok_or(Error::Invalid)?,
            block: b.id,
            dropped: b
                .dropped
                .unwrap_or_else(|| pos.dropped.saturating_add(lost.unwrap_or(0))),
            unknown: b.dropped.is_none() && (pos.unknown || lost.is_none()),
            ended: end != End::Unknown,
        };
        slot.pending = Some(Chunk {
            receipt: token(),
            bytes: data[..n].to_vec(),
            end,
            lag,
            lost,
            next,
        });
        Ok(true)
    }
    /// Check current access before exposing a pending response.
    pub fn pending(&mut self, id: Reader, g: Grant) -> Result<Option<&Chunk>, Error> {
        Ok(self.check(id, g)?.pending.as_ref())
    }
    /// Confirm exactly the consumed response. A delayed receipt cannot skip a newer one.
    pub fn ack(&mut self, id: Reader, g: Grant, receipt: u64) -> Result<(), Error> {
        let slot = self.check(id, g)?;
        let chunk = slot
            .pending
            .as_ref()
            .filter(|x| x.receipt == receipt)
            .ok_or(Error::Stale)?;
        slot.position = chunk.next;
        slot.pending = None;
        Ok(())
    }
}

/// Bounded UTF-8 line assembly. A missing byte breaks both the line and decoder.
#[derive(Default)]
pub struct Lines {
    partial: Vec<u8>,
    overflow: bool,
}
impl Lines {
    /// Consume only a delivered chunk. Oversized lines are discarded through the delimiter.
    pub fn push(&mut self, c: &Chunk, mut line: impl FnMut(&str)) {
        if c.lag > 0 || c.lost != Some(0) {
            self.partial.clear();
            self.overflow = false;
        }
        for &b in &c.bytes {
            if b == b'\n' {
                if !self.overflow
                    && let Ok(s) = std::str::from_utf8(&self.partial)
                {
                    line(s)
                }
                self.partial.clear();
                self.overflow = false;
            } else if self.partial.len() < 4096 {
                self.partial.push(b)
            } else {
                self.overflow = true;
            }
        }
        if c.end != End::Unknown {
            self.partial.clear();
            self.overflow = false;
        }
    }
}
