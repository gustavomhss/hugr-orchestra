//! One owner in the host event loop serializes registration and notification.
//! Work such as transport, timers and waking a model stays outside this owner.
use crate::live::{
    Error, Grant,
    observe::Remote,
    source::actions::{Contact, Cost, Feed, Get, Reply, Target},
    token,
};
use std::{
    collections::HashMap,
    task::{Context, Poll, Waker},
};

/// Independent subscription. Closing one never stops another.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Subscription(u64);
struct Waiter {
    feed: u64,
    seen: u64,
    wake: Option<Waker>,
}
/// A read is acknowledged by the host only after actual consumption.
pub struct Change<'a> {
    /// Latest available evidence.
    pub state: &'a Remote,
    /// More than one locally observed transition occurred before delivery.
    pub skipped: bool,
    /// Local position, unrelated to Trace v1.
    pub receipt: Receipt,
}
/// Only a receipt issued for this reader advances its position.
#[derive(Clone, Copy, Debug)]
pub struct Receipt(Subscription, u64);
/// Demand-driven shared observation. The host owns time and transport.
#[derive(Default)]
pub struct Actions {
    feeds: HashMap<u64, Feed>,
    readers: HashMap<Subscription, Waiter>,
    wakes: u64,
}
impl Actions {
    /// Join an equivalent observation or reserve a separate source.
    pub fn join(&mut self, url: &str, g: Grant) -> Result<Subscription, Error> {
        g.check(g.group)?;
        let target = Target::parse(url)?;
        if self.readers.len() >= 64 {
            return Err(Error::Limit);
        }
        let feed = if let Some((key, _)) = self
            .feeds
            .iter()
            .find(|(_, f)| f.group == g.group && f.matches(&target))
        {
            *key
        } else {
            if self.feeds.len() >= 8 {
                return Err(Error::Limit);
            }
            let key = token();
            self.feeds.insert(key, Feed::new(target, g.group));
            key
        };
        let id = Subscription(token());
        self.readers.insert(
            id,
            Waiter {
                feed,
                seen: 0,
                wake: None,
            },
        );
        Ok(id)
    }
    /// Voluntary exit or targeted revocation. Any late GET becomes unusable after last exit.
    pub fn leave(&mut self, id: Subscription) {
        if let Some(reader) = self.readers.remove(&id) {
            if !self.readers.values().any(|r| r.feed == reader.feed) {
                self.feeds.remove(&reader.feed);
            }
            if let Some(w) = reader.wake {
                w.wake()
            }
        }
    }
    /// Number of collectors, subscribers and actual task wakeups.
    pub fn usage(&self) -> (usize, usize, u64) {
        (self.feeds.len(), self.readers.len(), self.wakes)
    }
    fn check(&mut self, id: Subscription, g: Grant) -> Result<u64, Error> {
        let key = self.readers.get(&id).ok_or(Error::Stale)?.feed;
        let f = self.feeds.get(&key).ok_or(Error::Stale)?;
        let result = if f.remote.contact() == Contact::Denied {
            Err(Error::Denied)
        } else {
            g.check(f.group)
        };
        if let Err(err) = result {
            self.leave(id);
            return Err(err);
        }
        Ok(key)
    }
    /// Request counts are per shared feed.
    pub fn cost(&mut self, id: Subscription, g: Grant) -> Result<Cost, Error> {
        let key = self.check(id, g)?;
        Ok(self.feeds.get(&key).ok_or(Error::Stale)?.cost)
    }
    fn notify(&mut self, key: u64, before: u64) {
        if self.feeds.get(&key).is_some_and(|f| f.remote.revision != before) {
            for r in self.readers.values_mut().filter(|r| r.feed == key) {
                if let Some(w) = r.wake.take() {
                    self.wakes += 1;
                    w.wake()
                }
            }
        }
    }
    /// Return at most one GET per feed. No background polling or local executor blocking.
    pub fn next(&mut self, id: Subscription, g: Grant, now: u64) -> Result<Option<Get>, Error> {
        let key = self.check(id, g)?;
        let f = self.feeds.get_mut(&key).ok_or(Error::Stale)?;
        let before = f.remote.revision;
        let result = f.next(g, now);
        self.notify(key, before);
        result
    }
    /// A single-use ticket routes a response to the requesting feed only.
    pub fn accept(&mut self, get: Get, reply: Reply<'_>, now: u64) -> Result<(), Error> {
        let (&key, f) = self.feeds.iter_mut().find(|(_, f)| f.owns(&get)).ok_or(Error::Stale)?;
        let before = f.remote.revision;
        let result = f.accept(get, reply, now);
        self.notify(key, before);
        result
    }
    pub(crate) fn renewable(&self, id: Subscription) -> bool {
        self.readers
            .get(&id)
            .and_then(|r| self.feeds.get(&r.feed))
            .is_some_and(|f| {
                f.remote.contact() == Contact::Online
                    && !f.remote.ended()
                    && f.remote.snapshot().is_some_and(|s| s.total.is_some())
            })
    }
    /// Arm or rearm a host task and check for an unconsumed update in the same turn.
    pub fn poll(&mut self, id: Subscription, g: Grant, cx: &Context<'_>) -> Poll<Result<Change<'_>, Error>> {
        let key = self.check(id, g)?;
        let waiter = self.readers.get_mut(&id).ok_or(Error::Stale)?;
        let state = &self.feeds.get(&key).ok_or(Error::Stale)?.remote;
        if state.revision == waiter.seen {
            waiter.wake = Some(cx.waker().clone());
            return Poll::Pending;
        }
        waiter.wake = None;
        Poll::Ready(Ok(Change {
            state,
            skipped: state.revision > waiter.seen + 1,
            receipt: Receipt(id, state.revision),
        }))
    }
    /// Recheck authorization immediately before consuming, including filtered updates.
    pub fn ack(&mut self, Receipt(id, seq): Receipt, g: Grant) -> Result<(), Error> {
        self.check(id, g)?;
        let reader = self.readers.get_mut(&id).ok_or(Error::Stale)?;
        if seq <= reader.seen {
            return Err(Error::Stale);
        }
        reader.seen = seq;
        Ok(())
    }
}
