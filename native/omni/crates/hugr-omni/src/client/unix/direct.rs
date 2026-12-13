//! macOS pipe spawn only. The caller borrowing the idle reader is already waiting synchronously.
//! Let the socket wake it directly, without a kqueue task forwarding readiness through a condvar.

use std::collections::VecDeque;
use std::io;
use std::os::fd::{AsFd, AsRawFd, OwnedFd};
use std::time::{Duration, Instant};

use super::{Chan, recv_with_retry};

impl Chan {
    /// One bounded opportunity to take a reply. None hands the read back to Tokio with the
    /// caller's original deadline. No protocol decisions are made here, even on a short read.
    pub(in crate::client) fn recv_spawn(
        &self,
        buf: &mut [u8],
        fds: &mut VecDeque<OwnedFd>,
        start: Instant,
        bound: Duration,
    ) -> io::Result<Option<usize>> {
        // Round down. Leave the last fraction of a millisecond to the normal timed wait.
        let left = bound.saturating_sub(start.elapsed()).as_millis().min(4);
        if left == 0 {
            return Ok(None);
        }
        let sock = self.sock.as_fd();
        let mut event = libc::pollfd {
            fd: sock.as_raw_fd(),
            events: libc::POLLIN,
            revents: 0,
        };
        // SAFETY: event is one writable pollfd. The socket stays open for the entire borrow.
        let ready = unsafe { libc::poll(&raw mut event, 1, left as libc::c_int) };
        if ready <= 0 || start.elapsed() >= bound {
            return Ok(None);
        }
        // The socket is nonblocking. A queued kqueue notification can be stale after recvmsg:
        // the async reader always re-arms via try_io, which clears readiness on WouldBlock.
        // Only yield on a transient error before descriptor adoption. A CLOEXEC error is fatal.
        match recv_with_retry(sock, buf, fds, false) {
            Err(e) if fds.is_empty() => match e.kind() {
                io::ErrorKind::WouldBlock | io::ErrorKind::Interrupted => Ok(None),
                _ => Err(e),
            },
            result => result.map(Some),
        }
    }
}

#[cfg(test)]
mod tests {
    use std::future::poll_fn;
    use std::io::Write;
    use std::os::unix::net::UnixStream;

    use tokio::runtime::Builder;

    use super::*;
    use crate::client::unix::{pipe, send};

    const BOUND: Duration = Duration::from_secs(5);

    #[test]
    fn expired_budget_leaves_data_and_rights_for_the_next_owner() -> io::Result<()> {
        let rt = Builder::new_current_thread().enable_io().build()?;
        let _context = rt.enter();
        let (host, peer) = UnixStream::pair()?;
        let chan = Chan::new(host, None)?;
        let (reader, _writer) = pipe()?;
        assert_eq!(send(peer.as_fd(), b"x", &[reader])?, 1);
        let mut buf = [0; 8];
        let mut fds = VecDeque::new();
        let start = Instant::now();
        assert_eq!(chan.recv_spawn(&mut buf, &mut fds, start, Duration::ZERO)?, None);
        assert!(fds.is_empty());
        assert_eq!(chan.recv_spawn(&mut buf, &mut fds, start, BOUND)?, Some(1));
        assert_eq!(buf[0], b'x');
        assert_eq!(fds.len(), 1);
        let Some(received) = fds.pop_front() else {
            return Err(io::Error::other("missing descriptor"));
        };
        // SAFETY: received owns the descriptor throughout this read-only flags query.
        let flags = unsafe { libc::fcntl(received.as_raw_fd(), libc::F_GETFD) };
        assert!(flags >= 0 && flags & libc::FD_CLOEXEC != 0);
        drop(peer);
        assert_eq!(chan.recv_spawn(&mut buf, &mut fds, start, BOUND)?, Some(0));
        Ok(())
    }

    #[test]
    fn async_reader_takes_over_after_a_direct_read_with_cached_readiness() -> io::Result<()> {
        let rt = Builder::new_current_thread().enable_all().build()?;
        let (host, mut peer) = UnixStream::pair()?;
        let chan = {
            let _context = rt.enter();
            Chan::new(host, None)?
        };
        peer.write_all(b"a")?;
        let readable = poll_fn(|cx| chan.poll_read(cx));
        let ready = rt.block_on(async { tokio::time::timeout(BOUND, readable).await });
        ready.map_err(io::Error::other)??;
        let mut buf = [0; 8];
        let mut fds = VecDeque::new();
        assert_eq!(chan.recv_spawn(&mut buf, &mut fds, Instant::now(), BOUND)?, Some(1));
        assert_eq!(buf[0], b'a');
        let stale = chan.try_recv(&mut buf, &mut fds);
        assert!(matches!(stale, Err(e) if e.kind() == io::ErrorKind::WouldBlock));
        peer.write_all(b"b")?;
        let received = rt.block_on(async {
            tokio::time::timeout(BOUND, async {
                loop {
                    poll_fn(|cx| chan.poll_read(cx)).await?;
                    match chan.try_recv(&mut buf, &mut fds) {
                        Err(e) if e.kind() == io::ErrorKind::WouldBlock => continue,
                        other => return other,
                    }
                }
            })
            .await
        });
        let n = received.map_err(io::Error::other)??;
        assert_eq!(&buf[..n], b"b");
        Ok(())
    }
}
