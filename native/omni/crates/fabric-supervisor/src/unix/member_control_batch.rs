//! Asynchronous outcomes for a single-supervisor admitted stop batch.

use std::os::fd::{AsRawFd, OwnedFd};
use std::time::{Duration, Instant};

use fabric_proto::{Msg, SelectiveStopOutcome};

use super::member_control::{BatchTarget, admit_batch};

pub(super) struct PendingBatch {
    req: u64,
    ids: Vec<u64>,
    pins: Vec<OwnedFd>,
    outcomes: Vec<Option<SelectiveStopOutcome>>,
    deadline: Instant,
}

impl super::Sup {
    pub(super) fn control_stop_batch(&mut self, req: u64, targets: Vec<BatchTarget>) {
        let admitted = self
            .executable_policy
            .as_ref()
            .and_then(|_| admit_batch(&self.trees, &self.pending_stop, &self.watch, &targets));
        let Some(pins) = admitted else {
            self.out.push(Msg::ControlStopBatchResults {
                req,
                outcomes: Vec::new(),
            });
            return;
        };
        let outcomes = pins
            .iter()
            .map(|pin| {
                // SAFETY: every fd pins an admitted identity in this supervisor's protected singleton leaf.
                let sent = unsafe {
                    libc::syscall(
                        libc::SYS_pidfd_send_signal,
                        pin.as_raw_fd(),
                        libc::SIGKILL,
                        std::ptr::null::<libc::siginfo_t>(),
                        0,
                    )
                } == 0;
                if sent {
                    None
                } else {
                    Some(SelectiveStopOutcome::Unknown)
                }
            })
            .collect();
        self.pending_stop.batches.push(PendingBatch {
            req,
            ids: targets.iter().map(|target| target.tree).collect(),
            pins,
            outcomes,
            deadline: Instant::now() + Duration::from_secs(2),
        });
    }
}

impl PendingBatch {
    pub(super) fn len(&self) -> usize {
        self.pins.len()
    }

    pub(super) fn contains(&self, id: u64) -> bool {
        self.ids.contains(&id)
    }

    pub(super) fn watch(&self, fds: &mut Vec<libc::pollfd>) {
        fds.extend(
            self.pins
                .iter()
                .zip(&self.outcomes)
                .map(|(fd, outcome)| super::pollfd(if outcome.is_some() { -1 } else { fd.as_raw_fd() }, libc::POLLIN)),
        );
    }

    pub(super) fn deadline(&self) -> Instant {
        self.deadline
    }

    pub(super) fn advance(&mut self, now: Instant, events: &[i16]) -> Option<Msg> {
        for (index, outcome) in self.outcomes.iter_mut().enumerate() {
            if outcome.is_some() {
                continue;
            }
            let event = events.get(index).copied().unwrap_or(libc::POLLERR);
            *outcome = if event & !(libc::POLLIN | libc::POLLHUP) != 0 {
                Some(SelectiveStopOutcome::Unknown)
            } else if event & libc::POLLIN != 0 {
                Some(SelectiveStopOutcome::Exited)
            } else if event != 0 || now >= self.deadline {
                Some(SelectiveStopOutcome::Unknown)
            } else {
                None
            };
        }
        let outcomes = self.outcomes.iter().copied().collect::<Option<Vec<_>>>()?;
        Some(Msg::ControlStopBatchResults {
            req: self.req,
            outcomes,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::PendingBatch;
    use fabric_proto::{Msg, SelectiveStopOutcome};
    use std::os::unix::net::UnixStream;
    use std::time::{Duration, Instant};

    #[test]
    fn batch_receipt_waits_for_every_member_and_preserves_order() -> std::io::Result<()> {
        let now = Instant::now();
        let mut batch = PendingBatch {
            req: 17,
            ids: vec![1, 2],
            pins: vec![UnixStream::pair()?.0.into(), UnixStream::pair()?.0.into()],
            outcomes: vec![None, None],
            deadline: now + Duration::from_secs(2),
        };
        assert!(batch.advance(now, &[libc::POLLIN, 0]).is_none());
        let mut fds = Vec::new();
        batch.watch(&mut fds);
        assert_eq!(fds[0].fd, -1);
        assert!(fds[1].fd >= 0);
        let result = batch.advance(now, &[0, libc::POLLERR]);
        assert!(
            matches!(result, Some(Msg::ControlStopBatchResults { req: 17, outcomes }) if outcomes == vec![SelectiveStopOutcome::Exited, SelectiveStopOutcome::Unknown])
        );
        Ok(())
    }
}
