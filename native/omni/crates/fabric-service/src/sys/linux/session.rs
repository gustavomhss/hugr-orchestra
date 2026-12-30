//! Linux-only session identity and single-threaded launcher filesystem boundaries.

use std::ffi::CString;
use std::fs;
use std::io;
use std::os::fd::{AsRawFd, BorrowedFd};
use std::os::unix::ffi::OsStrExt;
use std::path::Path;

pub(crate) fn cgroup(pid: u32) -> io::Result<String> {
    let text = fs::read_to_string(format!("/proc/{pid}/cgroup"))?;
    if text.len() > 64 * 1024 {
        return Err(io::Error::other("cgroup membership exceeds its bound"));
    }
    let mut groups = text.lines().filter_map(|line| line.strip_prefix("0::"));
    let group = groups
        .next()
        .ok_or_else(|| io::Error::other("cgroup v2 membership is unavailable"))?;
    if groups.next().is_some() || !valid_group(group) {
        return Err(io::Error::other("invalid cgroup v2 membership"));
    }
    Ok(group.into())
}

pub(crate) fn valid_group(group: &str) -> bool {
    group.starts_with('/')
        && group.len() <= 4096
        && !group.chars().any(char::is_control)
        && !group.split('/').any(|part| matches!(part, "." | ".."))
}

pub(crate) fn group_empty(group: &str) -> io::Result<bool> {
    if !valid_group(group) || group == "/" {
        return Err(io::Error::other("invalid owned cgroup"));
    }
    let path = Path::new("/sys/fs/cgroup")
        .join(group.trim_start_matches('/'))
        .join("cgroup.events");
    let text = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(true),
        Err(error) => return Err(error),
    };
    match text.lines().find_map(|line| line.strip_prefix("populated ")) {
        Some("0") => Ok(true),
        Some("1") => Ok(false),
        _ => Err(io::Error::other("cgroup population is unavailable")),
    }
}

pub(crate) fn umask() -> io::Result<u32> {
    let status = fs::read_to_string("/proc/self/status")?;
    let value = status
        .lines()
        .find_map(|line| line.strip_prefix("Umask:"))
        .ok_or_else(|| io::Error::other("the caller umask is unavailable"))?;
    u32::from_str_radix(value.trim(), 8)
        .ok()
        .filter(|mask| *mask <= 0o777)
        .ok_or_else(|| io::Error::other("invalid caller umask"))
}

/// Only used by the standalone, single-threaded launcher/root helper after manager readers join.
/// The observer never changes process-global umask.
pub(crate) fn private_creation<T>(operation: impl FnOnce() -> T) -> T {
    struct Restore(libc::mode_t);
    impl Drop for Restore {
        fn drop(&mut self) {
            // SAFETY: this single-threaded executable restores its own previously captured umask.
            unsafe { libc::umask(self.0) };
        }
    }
    // SAFETY: callers are single-threaded standalone launchers, never the SDK or observer worker.
    let _restore = Restore(unsafe { libc::umask(0o077) });
    operation()
}

pub(crate) fn publish_new(source: &Path, destination: &Path) -> io::Result<()> {
    let source = CString::new(source.as_os_str().as_bytes()).map_err(io::Error::other)?;
    let destination = CString::new(destination.as_os_str().as_bytes()).map_err(io::Error::other)?;
    // SAFETY: both C strings live through the syscall. NOREPLACE prevents replacing any receipt.
    let result = unsafe {
        libc::syscall(
            libc::SYS_renameat2,
            libc::AT_FDCWD,
            source.as_ptr(),
            libc::AT_FDCWD,
            destination.as_ptr(),
            libc::RENAME_NOREPLACE,
        )
    };
    if result == 0 {
        Ok(())
    } else {
        Err(io::Error::last_os_error())
    }
}

pub(crate) fn nonblocking(fd: BorrowedFd<'_>) -> io::Result<()> {
    // SAFETY: the borrowed descriptor remains live; fcntl only reads/updates its status flags.
    let flags = unsafe { libc::fcntl(fd.as_raw_fd(), libc::F_GETFL) };
    if flags < 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: preserves all existing flags and changes only nonblocking I/O on our owned pipe.
    if unsafe { libc::fcntl(fd.as_raw_fd(), libc::F_SETFL, flags | libc::O_NONBLOCK) } < 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}
