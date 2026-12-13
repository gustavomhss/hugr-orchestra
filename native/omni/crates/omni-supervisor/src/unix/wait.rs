//! Polls the supervisor's channel, child events and deferred control receipts.
use std::os::fd::AsRawFd;
use std::time::Instant;

use super::{Ready, Sup, pollfd, watch};

impl Sup {
    /// One `poll`: what became ready. It does not block while complete requests wait in the buffer.
    pub(super) fn wait(&self) -> Ready {
        let alive = self.exit_by.is_none();
        let more = alive && !self.backlogged() && self.chan.has_frame();
        let mut fds = vec![pollfd(self.sigchld.as_raw_fd(), libc::POLLIN)];
        if alive {
            let mut events = if self.backlogged() { 0 } else { libc::POLLIN };
            if self.chan.wants_write() {
                events |= libc::POLLOUT;
            }
            fds.push(pollfd(self.chan.raw(), events));
            fds.push(pollfd(self.watch.event_fd().unwrap_or(-1), libc::POLLIN));
        }
        let execs = self.trees.exec_fds();
        fds.extend(execs.iter().map(|&(_, fd)| pollfd(fd, libc::POLLIN)));
        #[cfg(target_os = "linux")]
        let (stop_start, stop_deadline) = self.pending_stop.watch(&mut fds);
        #[cfg(target_os = "linux")]
        let stop_end = fds.len();
        #[cfg(target_os = "macos")]
        let stop_deadline = None;
        #[cfg(target_os = "macos")]
        if let Some(fd) = self.trees.scanner.as_ref().and_then(|s| s.wake_fd()) {
            fds.push(pollfd(fd, libc::POLLIN));
        }
        let now = Instant::now();
        #[cfg(target_os = "linux")]
        let isolated = self
            .isolation
            .as_ref()
            .and_then(|isolation| isolation.bootstraps.watch(&mut fds));
        #[cfg(target_os = "macos")]
        let isolated = None;
        let mut wake = [
            self.trees.next_wake(),
            self.exit_by,
            self.observation.next_wake(now),
            isolated,
            stop_deadline,
        ]
        .into_iter()
        .flatten()
        .min();
        if alive && !self.watch.evented() {
            wake = Some(wake.map_or(now + watch::PARENT_POLL, |w| w.min(now + watch::PARENT_POLL)));
        }
        let timeout = match (more, wake) {
            (true, _) => 0,
            (false, None) => -1,
            // Rounded up: a wait shorter than 1 ms must not become a busy loop of zero timeouts.
            (false, Some(w)) => {
                i32::try_from(w.saturating_duration_since(now).as_micros().div_ceil(1000)).unwrap_or(i32::MAX)
            }
        };
        let nfds = libc::nfds_t::try_from(fds.len()).unwrap_or(0);
        // SAFETY: `fds` is a live array of `nfds` pollfd entries; negative fds are ignored by poll.
        let n = unsafe { libc::poll(fds.as_mut_ptr(), nfds, timeout) };
        // On Darwin the signal handler often interrupts poll just after writing its byte.
        // A nonblocking drain and waitid(WNOWAIT) are safe even on an unrelated interrupt.
        // Never treat EINTR as evidence of exit or consume revents from a failed poll.
        #[cfg(target_os = "macos")]
        let interrupted = n < 0 && super::sys::errno() == libc::EINTR;
        let hit = |i: usize| n > 0 && fds.get(i).is_some_and(|p| p.revents != 0);
        let base = if alive { 3 } else { 1 };
        Ready {
            #[cfg(target_os = "linux")]
            stop_events: fds[stop_start..stop_end]
                .iter()
                .map(|fd| if n < 0 { libc::POLLERR } else { fd.revents })
                .collect(),
            #[cfg(target_os = "linux")]
            sigchld: hit(0),
            #[cfg(target_os = "macos")]
            sigchld: hit(0) || interrupted,
            chan: alive && hit(1),
            host: alive && hit(2),
            execs: execs
                .iter()
                .enumerate()
                .filter(|&(i, _)| hit(base + i))
                .map(|(_, &(id, _))| id)
                .collect(),
        }
    }
}
