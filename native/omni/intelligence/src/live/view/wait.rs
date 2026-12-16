//! Poll with the host's existing task context. No timer threads or model invocations here.
use super::{Error, Grant, remote};
use crate::live::{
    readers::{Actions, Subscription},
    source::actions::Contact,
};
use std::task::{Context, Poll};

/// What the host promised the caller.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Goal {
    /// Include ordinary progress.
    Change,
    /// Filter successful intermediate changes.
    FailureOrEnd,
}
/// One final answer per wait.
#[derive(Debug, PartialEq, Eq)]
pub enum Delivery {
    /// Current authorized facts or reason observation cannot continue.
    Facts(String),
    /// Absolute user deadline.
    Deadline,
    /// Only the observation was cancelled.
    Cancelled,
    /// Origin or access no longer available.
    Unavailable(Error),
    /// The host cannot extend a technical timeout internally.
    HostLimit,
}
/// A single cancellable wait. The caller supplies monotonic time and owns safe points.
pub struct Wait {
    id: Subscription,
    goal: Goal,
    until: u64,
    renew: u64,
    remaining: u32,
    finished: bool,
}
impl Wait {
    /// The initial snapshot has already been acknowledged on this subscription.
    pub fn new(id: Subscription, goal: Goal, until: u64, renew: u64, budget: u32) -> Self {
        Self {
            id,
            goal,
            until,
            renew,
            remaining: budget,
            finished: false,
        }
    }
    /// Complete or renew a technical wait, without extending the user's deadline.
    /// Invoke on update, on either timer, and at the next host safe point.
    pub fn poll(&mut self, hub: &mut Actions, g: Grant, cx: &Context<'_>, now: u64, safe: bool) -> Poll<Delivery> {
        if self.finished {
            return Poll::Pending;
        }
        if now >= self.until {
            return self.finish(hub, Delivery::Deadline);
        }
        let pending = hub.poll(self.id, g, cx);
        match pending {
            Poll::Ready(Err(e)) => return self.finish(hub, Delivery::Unavailable(e)),
            Poll::Ready(Ok(update)) => {
                let r = update.state;
                let counts = r.counts();
                let show = self.goal == Goal::Change
                    || update.skipped
                    || r.ended()
                    || r.contact() != Contact::Online
                    || counts.is_none_or(|x| x.failed || x.total.is_none());
                if show && !safe {
                    return Poll::Pending;
                }
                let answer = show.then(|| {
                    let mut s = remote(r, now);
                    if update.skipped {
                        s.push_str(" · mudanças intermediárias indisponíveis")
                    }
                    s
                });
                let receipt = update.receipt;
                if let Err(e) = hub.ack(receipt, g) {
                    return self.finish(hub, Delivery::Unavailable(e));
                }
                if let Some(text) = answer {
                    return self.finish(hub, Delivery::Facts(text));
                }
                // No callback can interleave consumption and arming on the owner loop.
                let _ = hub.poll(self.id, g, cx);
            }
            Poll::Pending => {}
        }
        if now >= self.renew {
            if self.remaining == 0 || !hub.renewable(self.id) {
                return self.finish(hub, Delivery::HostLimit);
            }
            self.remaining -= 1;
            self.renew = now.saturating_add(30_000).min(self.until);
        }
        Poll::Pending
    }
    /// Next host timer. The host also wakes the reader on transport notifications.
    pub fn deadline(&self) -> u64 {
        self.renew.min(self.until)
    }
    /// End this wait and release its subscription.
    pub fn cancel(&mut self, hub: &mut Actions) -> Poll<Delivery> {
        if self.finished {
            return Poll::Pending;
        }
        self.finish(hub, Delivery::Cancelled)
    }
    fn finish(&mut self, hub: &mut Actions, d: Delivery) -> Poll<Delivery> {
        self.finished = true;
        hub.leave(self.id);
        Poll::Ready(d)
    }
}
