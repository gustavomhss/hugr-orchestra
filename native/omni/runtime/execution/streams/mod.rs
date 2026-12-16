//! One native read, an independent capture prefix and a bounded replay window.
//! Cursors select all sources in arrival order or one source in its own byte offsets.

mod marker;
#[cfg(test)]
mod tests;

use std::collections::VecDeque;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use hugr_fabric::{CancellationToken, Stream};
use tokio::sync::Notify;

use marker::Search;
pub use marker::{InvalidMarker, Marker};

const WINDOW: u64 = 1 << 20;
const ITEMS: usize = 1024;

/// Retained bytes in arrival order, or an empty block reporting an evicted suffix.
#[derive(Debug, Clone)]
pub struct Block {
    /// Underlying source.
    pub stream: Stream,
    /// First available offset in this cursor's stream, or the end of a gap.
    pub position: u64,
    /// Bytes this cursor missed in its selected stream before the returned block.
    pub missing: u64,
    /// At most a single Core read, shared with other consumers.
    pub data: Arc<[u8]>,
}

/// Contiguous capture of one source, independent of the cursor window.
#[derive(Debug, Default, Clone)]
pub struct Capture {
    /// Prefix, or the tail for pipeline diagnostics.
    pub data: Vec<u8>,
    /// Count of observed bytes beyond the capture budget.
    pub dropped: u64,
    /// A clean end with no truncation, known only after the drain.
    pub complete: bool,
}

#[derive(Debug, Default)]
struct Source {
    next: u64,
    prefix: Capture,
    tail: Option<VecDeque<u8>>,
    limit: usize,
    failed: bool,
    marker: Option<Search>,
}

// All three end offsets are monotonic. Binary search locates a block in any
// one stream without a second byte queue or scanning unrelated output.
#[derive(Debug)]
struct Entry {
    stream: Stream,
    position: u64,
    ends: [u64; 3],
    data: Arc<[u8]>,
}

impl Entry {
    fn end(&self, stream: Option<Stream>) -> u64 {
        match stream {
            Some(source) => self.ends[index(source)],
            None => self.position.saturating_add(self.data.len() as u64),
        }
    }
}

#[derive(Debug, Default)]
struct State {
    window: VecDeque<Entry>,
    next: u64,
    started: bool,
    ended: bool,
    sources: [Source; 3],
}

fn index(stream: Stream) -> usize {
    match stream {
        Stream::Stdout => 0,
        Stream::Stderr => 1,
        Stream::Pty => 2,
    }
}

#[derive(Debug, Default)]
struct Shared {
    state: Mutex<State>,
    changed: Notify,
    limit: CancellationToken,
}

/// Shared recording for a single position. Readers may leave without affecting the producer.
#[derive(Debug, Clone)]
pub struct Streams(Arc<Shared>);

impl Streams {
    pub(super) fn new() -> Self {
        let streams = Self(Arc::default());
        streams.limits(16 << 20, 16 << 20);
        streams
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.0.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Configure capture before the worker receives the call. Zero is a valid budget.
    pub fn limits(&self, stdout_max: usize, stderr_max: usize) -> bool {
        let mut state = self.state();
        if state.started || state.ended {
            return false;
        }
        for (slot, max) in state.sources.iter_mut().zip([stdout_max, stderr_max, stdout_max]) {
            slot.limit = max;
        }
        true
    }

    pub(super) fn diagnostic_tail(&self, limit: usize) {
        let mut state = self.state();
        let source = &mut state.sources[index(Stream::Stderr)];
        source.limit = limit;
        source.tail = Some(VecDeque::new());
    }

    /// Install at most one raw marker per source before launch.
    pub fn mark(&self, stream: Stream, pattern: &[u8]) -> Result<Marker, InvalidMarker> {
        let (search, marker) = Search::new(pattern)?;
        let mut state = self.state();
        if state.started || state.ended || state.sources[index(stream)].marker.is_some() {
            return Err(InvalidMarker);
        }
        state.sources[index(stream)].marker = Some(search);
        Ok(marker)
    }

    pub(super) fn start(&self) {
        self.state().started = true;
    }

    pub(super) fn push(&self, stream: Stream, data: Arc<[u8]>) {
        let mut state = self.state();
        if state.ended || data.is_empty() {
            return;
        }
        let source = &mut state.sources[index(stream)];
        if let Some(marker) = &mut source.marker {
            marker.accept(&data);
        }
        let extra = if let Some(tail) = &mut source.tail {
            let excess = (tail.len() + data.len()).saturating_sub(source.limit);
            tail.drain(..excess.min(tail.len()));
            tail.extend(&data[data.len().saturating_sub(source.limit)..]);
            excess as u64
        } else {
            let room = source.limit.saturating_sub(source.prefix.data.len());
            let kept = data.len().min(room);
            source.prefix.data.extend_from_slice(&data[..kept]);
            (data.len() - kept) as u64
        };
        // A run bounds both prefixes. A pipeline's stderr is a diagnostic
        // tail: rotating that budget never interrupts the chain.
        let exceeded = extra != 0 && source.tail.is_none();
        source.prefix.dropped = source.prefix.dropped.saturating_add(extra);
        source.next = source.next.saturating_add(data.len() as u64);
        let ends = state.sources.each_ref().map(|item| item.next);
        let position = state.next;
        state.next = position.saturating_add(data.len() as u64);
        state.window.push_back(Entry {
            stream,
            data,
            position,
            ends,
        });
        while state.window.len() > ITEMS
            || state
                .window
                .front()
                .is_some_and(|block| state.next - block.position > WINDOW)
        {
            state.window.pop_front();
        }
        drop(state);
        if exceeded {
            self.0.limit.cancel();
        }
        self.0.changed.notify_waiters();
    }

    pub(super) fn incomplete(&self, stream: Stream) {
        self.state().sources[index(stream)].failed = true;
    }

    pub(super) fn finish(&self, clean: bool) {
        let mut state = self.state();
        if state.ended {
            return;
        }
        state.ended = true;
        for source in &mut state.sources {
            let intact = clean && !source.failed;
            source.prefix.complete = intact && source.prefix.dropped == 0;
            if let Some(marker) = source.marker.take() {
                marker.end(intact);
            }
        }
        drop(state);
        self.0.changed.notify_waiters();
    }

    /// True if any source failed even when all retained bytes fit.
    pub fn interrupted(&self) -> bool {
        self.state().sources.iter().any(|source| source.failed)
    }

    /// The exclusive global byte offset for the next read.
    pub fn position(&self) -> u64 {
        self.state().next
    }

    /// Capture includes the retained bytes even on a failure.
    pub fn capture(&self, stream: Stream) -> Capture {
        let state = self.state();
        let source = &state.sources[index(stream)];
        let mut result = source.prefix.clone();
        if let Some(tail) = &source.tail {
            result.data.extend(tail);
        }
        result
    }

    /// Subscribe from an exclusive byte offset (zero for the first byte).
    pub fn cursor(&self, position: u64) -> Cursor {
        Cursor {
            streams: self.clone(),
            stream: None,
            position,
        }
    }

    /// A remote checkpoint must already belong to the observed byte range.
    pub(crate) fn resume_cursor(&self, position: u64) -> Option<Cursor> {
        (position <= self.state().next).then(|| self.cursor(position))
    }

    /// Subscribe to one source of this attempt. Reject positions beyond its
    /// observed extent, and report any evicted bytes on the first read.
    pub fn reader(&self, stream: Stream, position: u64) -> Option<Cursor> {
        (position <= self.state().sources[index(stream)].next).then(|| Cursor {
            streams: self.clone(),
            stream: Some(stream),
            position,
        })
    }

    /// Wait for the end of native drainage. This makes no claim about the tree.
    pub async fn ended(&self) {
        loop {
            let changed = self.0.changed.notified();
            if self.state().ended {
                return;
            }
            changed.await;
        }
    }

    pub(super) fn overflowed(&self) -> bool {
        self.0.limit.is_cancelled()
    }

    pub(super) async fn overflow(&self) {
        self.0.limit.cancelled().await;
    }
}

/// One independent replay position. A pending read can be abandoned without moving it.
#[derive(Debug)]
pub struct Cursor {
    streams: Streams,
    stream: Option<Stream>,
    position: u64,
}

impl Cursor {
    /// Resume offset for this reader, including any explicitly reported gaps.
    pub fn position(&self) -> u64 {
        self.position
    }

    /// Await one complete block, or the end of this capture. No queue per reader.
    pub async fn next(&mut self) -> Option<Block> {
        loop {
            let changed = self.streams.0.changed.notified();
            {
                let state = self.streams.state();
                // A different source at the head records only bytes already
                // evicted from this stream. Skip that entire plateau.
                let seek = match (self.stream, state.window.front()) {
                    (Some(stream), Some(first)) if stream != first.stream => {
                        self.position.max(first.ends[index(stream)])
                    }
                    _ => self.position,
                };
                let at = state.window.partition_point(|block| block.end(self.stream) <= seek);
                if let Some(block) = state.window.get(at) {
                    let end = block.end(self.stream);
                    let start = end.saturating_sub(block.data.len() as u64);
                    let position = start.max(self.position);
                    let missing = start.saturating_sub(self.position);
                    let skip = (position - start) as usize;
                    let data = if skip == 0 {
                        block.data.clone()
                    } else {
                        block.data[skip..].into()
                    };
                    self.position = end;
                    return Some(Block {
                        stream: block.stream,
                        position,
                        missing,
                        data,
                    });
                }
                // The entire suffix was evicted. Publish its gap once, even
                // when this source produces no further data before EOF.
                if let Some(stream) = self.stream {
                    let position = state.sources[index(stream)].next;
                    if position > self.position {
                        let missing = position - self.position;
                        self.position = position;
                        return Some(Block {
                            stream,
                            position,
                            missing,
                            data: Arc::default(),
                        });
                    }
                }
                if state.ended {
                    return None;
                }
            }
            changed.await;
        }
    }
}
