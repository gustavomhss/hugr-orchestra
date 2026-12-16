//! Producer half. No file handles, timers or process control.
use super::{buffer::Buffer, store::Batch, *};
use crate::{read::trace::Event, source::Block};
use std::{
    collections::VecDeque,
    sync::{Mutex, MutexGuard},
};

/// Maximum batching delay in milliseconds, driven by the host's worker tick.
pub(super) const WAIT: u64 = 100;
struct Events {
    since: u64,
    first: u64,
    last: u64,
    bytes: Vec<u8>,
}
struct State {
    queue: VecDeque<Events>,
    event_bytes: usize,
    last: u64,
    end: End,
    result: Option<String>,
    outputs: Vec<Buffer>,
    writing: usize,
    stopped: bool,
}
pub(super) struct Shared {
    state: Mutex<State>,
    pub recording: Recording,
    _memory: Permit,
}
/// Capture queue and retained extremes, excluding fixed metadata.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Pending {
    /// Serialized event bytes waiting.
    pub events: usize,
    /// Retained channel bytes awaiting confirmation.
    pub text: usize,
    /// Detached payload on the disk worker, charged once.
    pub writing: usize,
}
/// One independent cursor over the authorized C1 window. Drop to interrupt outstanding sources.
pub struct Capture(Arc<Shared>);

pub(super) fn prepare(r: &Recording) -> Result<(Capture, Writer)> {
    let policy = r.policy();
    let edges = policy.check()?;
    // Include deque rounding, two event batches, detached frame, seal, and bounded fragment tables.
    let memory =
        r.0.budget
            .memory(2 * edges + 6 * BATCH + policy.outputs.len() * BATCH)?;
    let state = State {
        queue: VecDeque::new(),
        event_bytes: 0,
        last: 0,
        end: End::Unknown,
        result: None,
        outputs: policy.outputs.iter().copied().map(Buffer::new).collect(),
        writing: 0,
        stopped: false,
    };
    let shared = Arc::new(Shared {
        state: Mutex::new(state),
        recording: r.clone(),
        _memory: memory,
    });
    Ok((Capture(shared.clone()), Writer::new(shared)))
}
impl Shared {
    fn lock(&self) -> Result<MutexGuard<'_, State>> {
        self.state.lock().map_err(|_| Error::Stopped)
    }
    pub fn stop(&self) {
        if let Ok(mut s) = self.lock() {
            s.stopped = true;
            s.writing = 0;
            s.queue.clear();
            s.outputs.clear();
        }
    }
    pub fn authorized(&self, lane: usize) -> Result<bool> {
        let s = self.lock()?;
        if s.stopped {
            return Err(Error::Stopped);
        }
        Ok(lane == 0
            || s.outputs
                .iter()
                .any(|o| store::lane(o.coverage.channel) == lane && !o.coverage.revoked))
    }
    pub fn done(&self) -> Result<()> {
        self.lock()?.writing = 0;
        Ok(())
    }
    pub fn next(&self, now: u64, turn: &mut usize) -> Result<Option<Batch>> {
        let mut s = self.lock()?;
        if s.stopped {
            return Err(Error::Stopped);
        }
        let count = s.outputs.len() + 1;
        for _ in 0..count {
            let i = *turn;
            *turn = (*turn + 1) % count;
            if i == 0 {
                if let Some(q) = s.queue.front()
                    && (s.queue.len() > 1
                        || q.bytes.len() == BATCH
                        || s.end != End::Unknown
                        || now.saturating_sub(q.since) >= WAIT)
                {
                    let q = s.queue.pop_front().ok_or(Error::Invalid)?;
                    s.writing = q.bytes.len();
                    return Ok(Some(Batch::Data(0, q.first, q.last, false, q.bytes)));
                }
            } else {
                let o = &mut s.outputs[i - 1];
                if o.ready(now)
                    && let Some((start, gap, bytes)) = o.take()
                {
                    let lane = store::lane(o.coverage.channel);
                    s.writing = bytes.len();
                    return Ok(Some(Batch::Data(lane, start, start + bytes.len() as u64, gap, bytes)));
                }
            }
        }
        if s.end == End::Unknown || s.outputs.iter().any(|o| o.coverage.end == End::Unknown) {
            return Ok(None);
        }
        s.stopped = true;
        Ok(Some(Batch::Final(Finish {
            events: s.end,
            outputs: s.outputs.iter().map(|o| o.coverage.clone()).collect(),
            result: s.result.take(),
        })))
    }
}
impl Capture {
    /// Current subscription mask. Check before fetching a block from the managed window.
    pub fn wants(&self, channel: Channel) -> bool {
        self.0.lock().is_ok_and(|s| {
            !s.stopped
                && s.outputs
                    .iter()
                    .any(|o| o.coverage.channel == channel && o.coverage.end == End::Unknown)
        })
    }
    /// Enqueue a validated fact from the named attempt. No artifact bytes are accepted here.
    pub fn event(&mut self, a: &Attempt, event: &Event, now: u64) -> Result<()> {
        let p = self.0.recording.policy();
        if now >= p.expires {
            self.0.stop();
            return Err(Error::Expired);
        }
        if &p.key.attempt != a || event.seq < p.first.unwrap_or(1) || event.seq >= 1 << 53 {
            return Err(Error::Invalid);
        }
        let mut s = self.0.lock()?;
        if s.stopped || s.end != End::Unknown {
            return Err(Error::Stopped);
        }
        if event.seq <= s.last {
            return Err(Error::Invalid);
        }
        let mut scratch = [0u8; 4096];
        let mut sink = &mut scratch[..4095];
        if serde_json::to_writer(&mut sink, event).is_err() {
            s.end = End::Interrupted;
            return Err(Error::Limit);
        }
        let used = 4095 - sink.len();
        scratch[used] = b'\n';
        let data = &scratch[..=used];
        if s.event_bytes + data.len() > EVENT_BYTES {
            s.end = End::Interrupted;
            return Err(Error::Limit);
        }
        if s.queue.back().is_none_or(|q| q.bytes.len() + data.len() > BATCH) {
            if s.queue.len() == 2 {
                s.end = End::Interrupted;
                return Err(Error::Limit);
            }
            s.queue.push_back(Events {
                first: event.seq,
                last: event.seq,
                since: now,
                bytes: Vec::with_capacity(BATCH),
            })
        }
        let q = s.queue.back_mut().ok_or(Error::Invalid)?;
        q.bytes.extend_from_slice(data);
        q.last = event.seq;
        s.last = event.seq;
        s.event_bytes += data.len();
        Ok(())
    }
    /// Event source completion includes the original request result if authorized.
    pub fn end_events(&mut self, end: End, result: Option<String>) -> Result<()> {
        let mut s = self.0.lock()?;
        if s.stopped || s.end != End::Unknown {
            return Err(Error::Stopped);
        }
        if end == End::Unknown || result.as_ref().is_some_and(|x| x.len() > 1024) {
            return Err(Error::Invalid);
        }
        s.end = end;
        s.result = result;
        Ok(())
    }
    /// Accept one borrowed block. No cursor is borrowed from another consumer.
    pub fn block(&mut self, b: &Block<'_>, now: u64) -> Result<()> {
        if now >= self.0.recording.policy().expires {
            self.0.stop();
            return Err(Error::Expired);
        }
        if b.attempt != &self.0.recording.policy().key.attempt {
            return Err(Error::Invalid);
        }
        let mut s = self.0.lock()?;
        if s.stopped {
            return Err(Error::Stopped);
        }
        s.outputs
            .iter_mut()
            .find(|o| o.coverage.channel == b.channel)
            .ok_or(Error::Denied)?
            .push(b, now)
    }
    /// Revoke a channel immediately and discard unsent bytes without stopping event capture.
    pub fn revoke(&mut self, channel: Channel) -> Result<()> {
        let mut s = self.0.lock()?;
        if s.stopped {
            return Err(Error::Stopped);
        }
        s.outputs
            .iter_mut()
            .find(|o| o.coverage.channel == channel)
            .ok_or(Error::Denied)?
            .revoke();
        Ok(())
    }
    /// Withdraw the entire recording grant. Already committed material requires a new read grant.
    pub fn cancel(self) {
        self.0.stop()
    }
    /// Current pending payloads.
    pub fn pending(&self) -> Result<Pending> {
        let s = self.0.lock()?;
        Ok(Pending {
            events: s.queue.iter().map(|q| q.bytes.len()).sum(),
            text: s.outputs.iter().map(Buffer::pending).sum(),
            writing: s.writing,
        })
    }
}
impl Drop for Capture {
    fn drop(&mut self) {
        if let Ok(mut s) = self.0.lock() {
            if s.end == End::Unknown {
                s.end = End::Interrupted
            }
            for o in &mut s.outputs {
                if o.coverage.end == End::Unknown {
                    o.coverage.end = End::Interrupted
                }
            }
        }
    }
}
