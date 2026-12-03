//! Linux identity checks and individual signals. Never signal by numeric PID.

use std::fs;
use std::io;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};

use crate::model::{ApiError, Identity, Signal, SignalResult};

pub(crate) mod session;

#[derive(Debug)]
pub(crate) struct NativeProcess {
    pub pid: u32,
    pub parent: Option<u32>,
    pub name: String,
    pub start: u64,
    pub uids: [u32; 4],
    state: char,
}

impl NativeProcess {
    pub(crate) fn identity(&self, boot: &str) -> Identity {
        Identity {
            pid: self.pid,
            birth: format!("{boot}:{}", self.start),
        }
    }

    pub(crate) fn owned(&self) -> bool {
        self.uids.iter().all(|uid| *uid == super::unix::uid())
    }
}

pub(crate) fn boot_id() -> io::Result<String> {
    let value = fs::read_to_string("/proc/sys/kernel/random/boot_id")?;
    let value = value.trim();
    if value.len() != 36 || !value.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        return Err(io::Error::other("invalid kernel boot ID"));
    }
    Ok(value.into())
}

fn stat(pid: u32) -> io::Result<NativeProcess> {
    let bytes = fs::read(format!("/proc/{pid}/stat"))?;
    parse_stat(&String::from_utf8_lossy(&bytes), pid)
}

fn parse_stat(input: &str, expected_pid: u32) -> io::Result<NativeProcess> {
    let bad = || io::Error::other("invalid native process stat");
    let (prefix, tail) = input.split_once('(').ok_or_else(bad)?;
    if prefix.trim().parse::<u32>().ok() != Some(expected_pid) {
        return Err(bad());
    }
    let (name, fields) = tail.rsplit_once(')').ok_or_else(bad)?;
    let fields: Vec<_> = fields.split_ascii_whitespace().collect();
    let parent = fields.get(1).and_then(|v| v.parse::<u32>().ok()).ok_or_else(bad)?;
    Ok(NativeProcess {
        pid: expected_pid,
        parent: (parent != 0).then_some(parent),
        name: name.chars().take(128).collect(),
        state: fields.first().and_then(|v| v.chars().next()).ok_or_else(bad)?,
        start: fields.get(19).and_then(|v| v.parse().ok()).ok_or_else(bad)?,
        uids: [u32::MAX; 4],
    })
}

fn uids(pid: u32) -> io::Result<[u32; 4]> {
    let text = fs::read_to_string(format!("/proc/{pid}/status"))?;
    let line = text
        .lines()
        .find_map(|line| line.strip_prefix("Uid:"))
        .ok_or_else(|| io::Error::other("native UID is unavailable"))?;
    let fields: Vec<_> = line.split_ascii_whitespace().collect();
    let mut result = [u32::MAX; 4];
    if fields.len() != result.len() {
        return Err(io::Error::other("invalid native UID record"));
    }
    for (slot, field) in result.iter_mut().zip(fields) {
        *slot = field.parse().map_err(|_| io::Error::other("invalid native UID"))?;
    }
    Ok(result)
}

pub(crate) fn inspect(pid: u32) -> io::Result<Option<NativeProcess>> {
    let read = || {
        let before = stat(pid)?;
        let owner = uids(pid)?;
        let mut after = stat(pid)?;
        if before.start != after.start {
            return Err(io::Error::other("process changed while inspecting its identity"));
        }
        if matches!(after.state, 'Z' | 'X' | 'x') {
            return Ok(None);
        }
        after.uids = owner;
        Ok(Some(after))
    };
    match read() {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        result => result,
    }
}

fn open_pidfd(pid: u32) -> io::Result<OwnedFd> {
    let pid = i32::try_from(pid).map_err(|_| io::Error::other("PID exceeds native range"))?;
    // SAFETY: pidfd_open takes a numeric PID and flags; a successful result owns a new descriptor.
    let fd = unsafe { libc::syscall(libc::SYS_pidfd_open, pid, 0) };
    if fd < 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: the successful syscall returned this descriptor, which has not been adopted elsewhere.
    Ok(unsafe { OwnedFd::from_raw_fd(fd as i32) })
}

fn live(fd: &OwnedFd) -> io::Result<bool> {
    let mut event = libc::pollfd {
        fd: fd.as_raw_fd(),
        events: libc::POLLIN,
        revents: 0,
    };
    // SAFETY: event is one initialized pollfd, and the zero timeout cannot block.
    let count = unsafe { libc::poll(&raw mut event, 1, 0) };
    if count < 0 {
        return Err(io::Error::last_os_error());
    }
    if event.revents & (libc::POLLERR | libc::POLLNVAL) != 0 {
        return Err(io::Error::other("process descriptor cannot be inspected"));
    }
    Ok(event.revents & (libc::POLLIN | libc::POLLHUP) == 0)
}

fn send(fd: &OwnedFd, signal: i32) -> io::Result<()> {
    // SAFETY: fd remains owned for this call; no siginfo is supplied and flags are zero.
    let result = unsafe {
        libc::syscall(
            libc::SYS_pidfd_send_signal,
            fd.as_raw_fd(),
            signal,
            std::ptr::null::<libc::siginfo_t>(),
            0,
        )
    };
    if result < 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

pub(crate) fn available() -> bool {
    open_pidfd(std::process::id()).is_ok_and(|fd| send(&fd, 0).is_ok())
}

fn failure(error: io::Error) -> ApiError {
    let code = match error.raw_os_error() {
        Some(libc::ESRCH) => "GONE",
        Some(libc::EPERM | libc::EACCES) => "FORBIDDEN",
        Some(libc::ENOSYS) => "UNSUPPORTED",
        _ => "IO",
    };
    ApiError::new(code, format!("Could not signal the observed process: {error}"))
}

pub(crate) fn signal(identity: Identity, signal: Signal, boot: &str) -> Result<SignalResult, ApiError> {
    if identity.pid <= 1 || identity.pid == std::process::id() {
        return Err(ApiError::new(
            "FORBIDDEN",
            "The service and PID 1 cannot be signalled through this API.",
        ));
    }
    let fd = open_pidfd(identity.pid).map_err(failure)?;
    if !live(&fd).map_err(failure)? {
        return Err(ApiError::new("GONE", "The observed process has exited."));
    }
    let native = inspect(identity.pid)
        .map_err(failure)?
        .ok_or_else(|| ApiError::new("GONE", "The observed process has exited."))?;
    if !native.owned() {
        return Err(ApiError::new(
            "FORBIDDEN",
            "The process credentials do not belong exclusively to this user.",
        ));
    }
    if native.identity(boot) != identity {
        return Err(ApiError::new(
            "STALE_IDENTITY",
            "The process identity changed; list processes again.",
        ));
    }
    if !live(&fd).map_err(failure)? {
        return Err(ApiError::new("GONE", "The observed process exited during validation."));
    }
    let number = match signal {
        Signal::Term => libc::SIGTERM,
        Signal::Kill => libc::SIGKILL,
    };
    send(&fd, number).map_err(failure)?;
    Ok(SignalResult {
        outcome: "signal-sent",
        scope: "individual",
        identity,
        signal,
    })
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

    use super::*;

    #[test]
    fn native_stat_preserves_parentheses_in_names_and_rejects_wrong_pid() {
        let mut fields = ["0"; 20];
        fields[0] = "S";
        fields[1] = "7";
        fields[19] = "9001";
        let input = format!("42 (has ) and ( chars) {}", fields.join(" "));
        let parsed = parse_stat(&input, 42).unwrap();
        assert_eq!(parsed.start, 9001);
        assert_eq!(parsed.name, "has ) and ( chars");
        assert_eq!(parsed.parent, Some(7));
        assert!(parse_stat(&input, 43).is_err());
        assert!(parse_stat("42 (short) S 7", 42).is_err());
    }

    struct Child(std::process::Child);

    impl Drop for Child {
        fn drop(&mut self) {
            let _ = self.0.kill();
            let _ = self.0.wait();
        }
    }

    #[test]
    fn stale_identity_is_refused_and_exact_signal_leaves_the_sentinel_alive() {
        assert!(available(), "the Linux service lane must provide pidfd support");
        let mut child = Child(std::process::Command::new("/bin/sleep").arg("30").spawn().unwrap());
        let mut sentinel = Child(std::process::Command::new("/bin/sleep").arg("30").spawn().unwrap());
        let boot = boot_id().unwrap();
        let native = inspect(child.0.id()).unwrap().unwrap();
        let exact = native.identity(&boot);
        let stale = Identity {
            pid: exact.pid,
            birth: format!("{boot}:{}", native.start + 1),
        };
        assert_eq!(signal(stale, Signal::Kill, &boot).unwrap_err().code, "STALE_IDENTITY");
        assert!(child.0.try_wait().unwrap().is_none());
        assert!(sentinel.0.try_wait().unwrap().is_none());
        let response = signal(exact, Signal::Kill, &boot).unwrap();
        assert_eq!(response.outcome, "signal-sent");
        assert_eq!(response.scope, "individual");
        assert!(!child.0.wait().unwrap().success());
        assert!(sentinel.0.try_wait().unwrap().is_none());
    }
}
