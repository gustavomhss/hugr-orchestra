//! Authenticates and pins the accepted systemd socket peer.

use std::os::fd::OwnedFd;

use super::isolated::Isolation;
use super::watch::HostWatch;

pub(super) fn host_watch(args: &crate::Args, isolation: Option<&Isolation>) -> std::io::Result<HostWatch> {
    let Some(uid) = args.isolated_peer_uid else {
        return Ok(HostWatch::arm(
            i32::try_from(args.host_pid).map_err(std::io::Error::other)?,
        ));
    };
    let (peer, fd) = authenticate(uid)?;
    let isolation = isolation.ok_or_else(|| std::io::Error::other("missing isolation provisioning"))?;
    if !isolation.distinct_from(peer.uid, peer.gid)? {
        return Err(std::io::Error::other("isolation identity overlaps desktop peer"));
    }
    HostWatch::remote(peer, fd)
}

fn authenticate(uid: u32) -> std::io::Result<(libc::ucred, OwnedFd)> {
    // SAFETY: geteuid takes no arguments.
    if unsafe { libc::geteuid() } != 0 {
        return Err(std::io::Error::other("isolated supervisor must be root"));
    }
    authenticate_socket(0, uid)
}

fn authenticate_socket(socket: libc::c_int, uid: u32) -> std::io::Result<(libc::ucred, OwnedFd)> {
    use std::os::fd::FromRawFd;
    // SAFETY: getsockopt uses a valid fd and writable credential storage.
    unsafe {
        let mut peer: libc::ucred = std::mem::zeroed();
        let mut len = std::mem::size_of::<libc::ucred>() as libc::socklen_t;
        if libc::getsockopt(
            socket,
            libc::SOL_SOCKET,
            libc::SO_PEERCRED,
            (&raw mut peer).cast(),
            &raw mut len,
        ) != 0
        {
            return Err(std::io::Error::last_os_error());
        }
        if len as usize != std::mem::size_of::<libc::ucred>() || peer.uid != uid || peer.uid == 0 || peer.pid <= 0 {
            return Err(std::io::Error::other("unauthorized isolated peer"));
        }
        // Linux SO_PEERPIDFD returns a pidfd pinned to the socket peer (no PID reuse race).
        let mut fd: libc::c_int = -1;
        let mut size = std::mem::size_of::<libc::c_int>() as libc::socklen_t;
        if libc::getsockopt(socket, libc::SOL_SOCKET, 77, (&raw mut fd).cast(), &raw mut size) != 0 {
            return Err(std::io::Error::last_os_error());
        }
        if size as usize != std::mem::size_of::<libc::c_int>() || fd < 0 {
            return Err(std::io::Error::other("invalid peer pidfd"));
        }
        Ok((peer, OwnedFd::from_raw_fd(fd)))
    }
}

/// SO_PEERGROUPS is the peer credential snapshot captured by the kernel at connect time.
pub(super) fn excludes_group(gid: u32) -> std::io::Result<bool> {
    let mut groups = vec![0 as libc::gid_t; 65536];
    let mut len = (groups.len() * std::mem::size_of::<libc::gid_t>()) as libc::socklen_t;
    // SAFETY: groups is writable for len bytes; SO_PEERGROUPS only fills that buffer.
    if unsafe { libc::getsockopt(0, libc::SOL_SOCKET, 59, groups.as_mut_ptr().cast(), &raw mut len) } != 0 {
        return Err(std::io::Error::last_os_error());
    }
    let bytes = len as usize;
    if bytes > groups.len() * std::mem::size_of::<libc::gid_t>()
        || !bytes.is_multiple_of(std::mem::size_of::<libc::gid_t>())
    {
        return Err(std::io::Error::other("invalid peer groups"));
    }
    groups.truncate(bytes / std::mem::size_of::<libc::gid_t>());
    Ok(!groups.contains(&gid))
}

#[cfg(test)]
mod tests {
    use super::HostWatch;
    use super::authenticate_socket;
    use std::os::fd::AsRawFd;
    use std::os::unix::net::UnixStream;

    #[test]
    fn credential_snapshot_and_pidfd_are_retained_together() {
        // SAFETY: geteuid takes no arguments.
        let uid = unsafe { libc::geteuid() };
        if uid == 0 {
            return;
        }
        let (socket, _peer) = UnixStream::pair().unwrap();
        let (identity, fd) = authenticate_socket(socket.as_raw_fd(), uid).unwrap();
        let watch = HostWatch::remote(identity, fd).unwrap();
        let retained = watch.live_peer().unwrap();
        assert_eq!(retained.uid, uid);
        // SAFETY: getpid takes no arguments.
        assert_eq!(retained.pid, unsafe { libc::getpid() });
        assert!(authenticate_socket(socket.as_raw_fd(), uid.wrapping_add(1)).is_err());
        assert!(!watch.gone(false));
        assert!(watch.gone(true));
    }
}
