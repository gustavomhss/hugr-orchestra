//! Single-owner input. When idle, the reader can lend the next read to a blocking pipe spawn.
//! Readiness then wakes that caller directly. An unrelated frame, a partial frame or contention
//! returns control to the asynchronous reader. Only the existing router can resolve a request.

use std::collections::VecDeque;
use std::future::poll_fn;
use std::io;
use std::pin::pin;
use std::sync::{Arc, Condvar, Mutex, PoisonError};
use std::task::{Context, Poll, Wake, Waker};
use std::time::{Duration, Instant};

use omni_proto::{Msg, decode};
use tokio::sync::Notify;

use super::{Gen, Pipe, Reply, Waiter, lock};

#[derive(Default)]
pub(super) struct Slot {
    state: Mutex<Signal>,
    changed: Condvar,
}

#[derive(Default)]
struct Signal {
    reply: Option<Reply>,
    readable: bool,
}

impl Slot {
    pub(super) fn deliver(&self, reply: Reply) {
        lock(&self.state).reply = Some(reply);
        self.changed.notify_one();
    }

    fn wait(&self, start: Instant, bound: Duration, direct: bool) -> Poll<Option<Reply>> {
        let mut state = lock(&self.state);
        loop {
            if let Some(reply) = state.reply.take() {
                return Poll::Ready(Some(reply));
            }
            let Some(left) = bound.checked_sub(start.elapsed()) else {
                return Poll::Ready(None);
            };
            if direct && std::mem::take(&mut state.readable) {
                return Poll::Pending;
            }
            (state, _) = self
                .changed
                .wait_timeout(state, left)
                .unwrap_or_else(PoisonError::into_inner);
        }
    }
}

impl Wake for Slot {
    fn wake(self: Arc<Self>) {
        self.wake_by_ref();
    }

    fn wake_by_ref(self: &Arc<Self>) {
        lock(&self.state).readable = true;
        self.changed.notify_one();
    }
}

#[derive(Default)]
struct Background(Notify);

impl Wake for Background {
    fn wake(self: Arc<Self>) {
        self.0.notify_one();
    }
}

pub(super) struct Reader {
    // Take the storage, not the lock, across decoding, routing and waiting. No two reads can
    // compete for a single Tokio read waker, or separate SCM_RIGHTS from its frame.
    idle: Mutex<Option<Frames>>,
    resume: Arc<Background>,
}

impl Default for Reader {
    fn default() -> Self {
        Self {
            idle: Mutex::new(Some(Frames {
                chunk: vec![0; 64 * 1024],
                buf: Vec::new(),
                fds: VecDeque::new(),
            })),
            resume: Arc::default(),
        }
    }
}

struct Frames {
    chunk: Vec<u8>,
    buf: Vec<u8>,
    fds: VecDeque<Pipe>,
}

impl Frames {
    fn append(&mut self, n: usize) -> Result<bool, String> {
        if n == 0 {
            return Err(match self.buf.is_empty() {
                true => "it closed the channel (the process ended)".into(),
                false => "it closed the channel in the middle of a frame".into(),
            });
        }
        crate::phase::mark("read", 0, n as u32);
        self.buf.extend_from_slice(self.chunk.get(..n).unwrap_or_default());
        Ok(true)
    }

    /// Read at most one chunk. On WouldBlock, register before suspending. The synchronous
    /// caller can itself be a runtime worker with exhausted cooperative scheduling budget.
    fn receive(&mut self, sup: &Gen, waker: &Waker) -> Result<bool, String> {
        for _ in 0..2 {
            match sup.chan.try_recv(&mut self.chunk, &mut self.fds) {
                Ok(n) => return self.append(n),
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => {}
                Err(e) => return Err(format!("reading its channel failed: {e}")),
            }
            let ready = tokio::task::coop::unconstrained(poll_fn(|cx| sup.chan.poll_read(cx)));
            match pin!(ready).poll(&mut Context::from_waker(waker)) {
                Poll::Pending => return Ok(false),
                Poll::Ready(Err(e)) => return Err(format!("reading its channel failed: {e}")),
                Poll::Ready(Ok(())) => {}
            }
        }
        // Two consecutive false positives: let the outer loop check its time or yield budget.
        Ok(true)
    }

    /// Keep general event delivery and asynchronous user wakeups off the calling thread.
    fn dispatch(&mut self, sup: &Gen, direct: Option<&Arc<Slot>>) -> Result<(), String> {
        let mut used = 0;
        while let Some((msg, len)) =
            decode(self.buf.get(used..).unwrap_or_default()).map_err(|e| format!("it sent a malformed frame ({e})"))?
        {
            if let Some(slot) = direct
                && !sup.for_caller(&msg, slot)
            {
                break;
            }
            used += len;
            sup.dispatch(msg, &mut self.fds)?;
            if direct.is_some_and(|s| lock(&s.state).reply.is_some()) {
                break;
            }
        }
        self.buf.drain(..used.min(self.buf.len()));
        if direct.is_none() && self.fds.len() > usize::from(!self.buf.is_empty()) {
            return Err("it sent a descriptor that no frame accounts for".into());
        }
        Ok(())
    }
}

impl Gen {
    /// Old trees can outlive their generation. Do not leave received descriptors in that generation.
    pub(super) fn discard_input(&self) {
        *lock(&self.input.idle) = None;
    }

    fn return_input(&self, frames: Frames) {
        let mut idle = lock(&self.input.idle);
        // die() releases the state lock before taking idle. Either it clears these frames,
        // or the generation has already died and we drop them here.
        if self.alive() {
            *idle = Some(frames);
        }
    }

    fn for_caller(&self, msg: &Msg, slot: &Arc<Slot>) -> bool {
        let st = lock(&self.st);
        match msg {
            Msg::Spawned { req, .. } | Msg::SpawnFailed { req, .. } => {
                matches!(st.pending.get(req).map(|p| &p.to), Some(Waiter::Sync(s)) if Arc::ptr_eq(s, slot))
            }
            Msg::Stopped { req, id } | Msg::Ack { req, id, .. } if !st.trees.contains_key(id) => {
                matches!(st.pending.get(req).map(|p| &p.to), Some(Waiter::Ignore))
            }
            _ => false,
        }
    }

    pub(super) async fn read_loop(self: Arc<Self>) {
        if let Err(e) = self.chan.accept().await {
            self.die(format!("its channel did not connect: {e}"));
            return;
        }
        let waker = Waker::from(self.input.resume.clone());
        loop {
            let idle = lock(&self.input.idle).take();
            if let Some(mut frames) = idle {
                let result = frames
                    .dispatch(&self, None)
                    .and_then(|()| frames.receive(&self, &waker));
                match result {
                    Err(why) => {
                        self.die(why);
                        return;
                    }
                    Ok(more) => {
                        self.return_input(frames);
                        if more {
                            tokio::task::coop::consume_budget().await;
                            continue;
                        }
                    }
                }
            }
            self.input.resume.0.notified().await;
        }
    }

    pub(super) fn wait_for_reply(&self, slot: &Arc<Slot>, direct: bool, start: Instant) -> Option<Reply> {
        if direct {
            let idle = lock(&self.input.idle).take_if(|f| f.buf.is_empty() && f.fds.is_empty());
            if let Some(mut frames) = idle {
                let outcome = self.direct_read(slot, start, &mut frames);
                // Re-arm the background reader even on a timeout, a partial frame or a late wake.
                self.return_input(frames);
                self.input.resume.0.notify_one();
                if let Poll::Ready(reply) = outcome {
                    return reply;
                }
            }
        }
        match slot.wait(start, self.bound, false) {
            Poll::Ready(reply) => reply,
            Poll::Pending => None,
        }
    }

    fn direct_read(&self, slot: &Arc<Slot>, start: Instant, frames: &mut Frames) -> Poll<Option<Reply>> {
        #[cfg(not(target_os = "macos"))]
        let waker = Waker::from(slot.clone());
        // Bound unrelated cleanup traffic. Never reset the caller's original deadline.
        for _ in 0..8 {
            if start.elapsed() >= self.bound {
                break;
            }
            #[cfg(target_os = "macos")]
            let received = {
                // The background reader may have delivered this reply before lending its storage.
                // Once we own it only shutdown can settle the slot, and shutdown wakes the socket.
                if let Some(reply) = lock(&slot.state).reply.take() {
                    return Poll::Ready(Some(reply));
                }
                match self
                    .chan
                    .recv_spawn(&mut frames.chunk, &mut frames.fds, start, self.bound)
                {
                    Ok(Some(n)) => frames.append(n),
                    Ok(None) => break,
                    Err(e) => Err(format!("reading its channel failed: {e}")),
                }
            };
            #[cfg(not(target_os = "macos"))]
            let received = frames.receive(self, &waker);
            match received {
                Ok(true) => {
                    if let Err(why) = frames.dispatch(self, Some(slot)) {
                        self.die(why);
                        break;
                    }
                    if !frames.buf.is_empty() || !frames.fds.is_empty() {
                        break;
                    }
                    if let Some(reply) = lock(&slot.state).reply.take() {
                        return Poll::Ready(Some(reply));
                    }
                }
                Ok(false) => {
                    let event = slot.wait(start, self.bound, true);
                    if event.is_ready() {
                        return event;
                    }
                }
                Err(why) => {
                    self.die(why);
                    break;
                }
            }
        }
        Poll::Pending
    }
}
