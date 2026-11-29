//! Blob I/O for root-owned worktrees provisioned by the trusted custody host.
//! The configured root and all ancestors must be root-owned and protected from untrusted writers.
//! This module grants no registration authority and is not exposed to model callers.
//! The trusted host must serialize administrative root, worktree and artifact-directory rotation
//! with each operation; reopening names detects rotation but is not an atomic name/inode lock.
//! The component is resolved from a persisted registration by the trusted host, not the caller.
use std::ffi::CString;
use std::fs::File;
use std::io::{self, Read, Write};
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};

const LIMIT: usize = 16 * 1024 * 1024;

/// The host must persist this identity with the approved registration before use.
pub fn worktree_identity(root_path: &str, worktree_component: &str) -> io::Result<String> {
    let (_, _, _, worktree) = directories(root_path, worktree_component)?;
    let stat = super::stat(&worktree, true, None)?;
    Ok(format!("{}:{}", stat.st_dev, stat.st_ino))
}

/// One atomic publication attempt. Unknown means the link may have succeeded without durable confirmation.
#[derive(Debug, PartialEq, Eq)]
pub enum Publication {
    /// A new immutable object was linked and its directory synced.
    Stored,
    /// The name already held the same regular file contents.
    Existing,
    /// The object may exist but durable publication was not established.
    Unknown,
}

/// Publish bytes under a digest name; the caller must validate SHA-256 and MIME independently.
pub fn publish(
    root_path: &str,
    worktree_component: &str,
    expected: &str,
    digest: &str,
    data: &[u8],
) -> io::Result<Publication> {
    if data.len() > LIMIT || !valid_digest(digest) {
        return Err(super::error("invalid blob input"));
    }
    let (root, _, dev, worktree) = directories(root_path, worktree_component)?;
    if super::identity(&worktree, dev)? != expected {
        return Err(super::error("worktree identity changed"));
    }
    let artifacts = super::child(&worktree, ".orchestra-artifacts", dev)?;
    let root_id = super::identity(&root, dev)?;
    let artifacts_id = super::identity(&artifacts, dev)?;
    // SAFETY: artifacts is a pinned protected directory; O_TMPFILE creates an unnamed regular file there.
    let fd = unsafe {
        libc::openat(
            artifacts.as_raw_fd(),
            c".".as_ptr(),
            libc::O_TMPFILE | libc::O_RDWR | libc::O_CLOEXEC,
            0o600,
        )
    };
    if fd < 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: openat returned a new owned file descriptor.
    let mut file = File::from(unsafe { OwnedFd::from_raw_fd(fd) });
    file.write_all(data)?;
    // SAFETY: the unnamed file descriptor remains owned and live.
    if unsafe { libc::fchmod(file.as_raw_fd(), 0o400) } != 0 {
        return Err(io::Error::last_os_error());
    }
    file.sync_all()?;
    if !same_location(root_path, worktree_component, dev, &root_id, expected, &artifacts_id) {
        return Err(super::error("protected location changed"));
    }
    let name = CString::new(digest).map_err(|_| super::error("invalid digest"))?;
    // SAFETY: the source is the still-open unnamed inode, the destination is a pinned directory and name is valid.
    let linked = unsafe {
        libc::linkat(
            file.as_raw_fd(),
            c"".as_ptr(),
            artifacts.as_raw_fd(),
            name.as_ptr(),
            libc::AT_EMPTY_PATH,
        )
    };
    if linked != 0 {
        let error = io::Error::last_os_error();
        if error.raw_os_error() != Some(libc::EEXIST) {
            return Ok(Publication::Unknown);
        }
        let existing = read_at(&artifacts, dev, digest, data.len())?;
        if existing != data {
            return Err(super::error("occupied blob differs"));
        }
        // SAFETY: artifacts is a live directory descriptor, including on a retry after an ambiguous link.
        if unsafe { libc::fsync(artifacts.as_raw_fd()) } != 0
            || !same_location(root_path, worktree_component, dev, &root_id, expected, &artifacts_id)
        {
            return Ok(Publication::Unknown);
        }
        return Ok(Publication::Existing);
    }
    // SAFETY: artifacts is a live directory descriptor.
    if unsafe { libc::fsync(artifacts.as_raw_fd()) } != 0
        || !same_location(root_path, worktree_component, dev, &root_id, expected, &artifacts_id)
    {
        return Ok(Publication::Unknown);
    }
    Ok(Publication::Stored)
}

/// Read only the exact-size protected regular file; the caller must verify the returned digest and MIME.
pub fn read(
    root_path: &str,
    worktree_component: &str,
    expected: &str,
    digest: &str,
    bytes: usize,
) -> io::Result<Vec<u8>> {
    if bytes > LIMIT || !valid_digest(digest) {
        return Err(super::error("invalid blob input"));
    }
    let (root, _, dev, worktree) = directories(root_path, worktree_component)?;
    if super::identity(&worktree, dev)? != expected {
        return Err(super::error("worktree identity changed"));
    }
    let artifacts = super::child(&worktree, ".orchestra-artifacts", dev)?;
    let root_id = super::identity(&root, dev)?;
    let artifacts_id = super::identity(&artifacts, dev)?;
    let data = read_at(&artifacts, dev, digest, bytes)?;
    if !same_location(root_path, worktree_component, dev, &root_id, expected, &artifacts_id) {
        return Err(super::error("protected location changed"));
    }
    Ok(data)
}

fn same_location(
    root_path: &str,
    worktree_component: &str,
    dev: (u64, u64),
    root_id: &str,
    expected: &str,
    artifacts_id: &str,
) -> bool {
    (|| -> io::Result<bool> {
        let (root, _, current_dev, worktree) = directories(root_path, worktree_component)?;
        if current_dev != dev || super::identity(&root, dev)? != root_id || super::identity(&worktree, dev)? != expected
        {
            return Ok(false);
        }
        let artifacts = super::child(&worktree, ".orchestra-artifacts", dev)?;
        Ok(super::identity(&artifacts, dev)? == artifacts_id)
    })()
    .unwrap_or(false)
}

fn valid_digest(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

fn directories(root_path: &str, worktree_component: &str) -> io::Result<(OwnedFd, OwnedFd, (u64, u64), OwnedFd)> {
    if !worktree_component
        .bytes()
        .next()
        .is_some_and(|byte| byte.is_ascii_alphanumeric())
        || worktree_component.len() > 64
        || !worktree_component
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_' || byte == b'.')
    {
        return Err(super::error("invalid worktree component"));
    }
    let (root, dev) = super::root(root_path)?;
    let worktrees = super::child(&root, "worktrees", dev)?;
    let worktree = super::child(&worktrees, worktree_component, dev)?;
    Ok((root, worktrees, dev, worktree))
}

fn read_at(parent: &OwnedFd, dev: (u64, u64), digest: &str, bytes: usize) -> io::Result<Vec<u8>> {
    let name = CString::new(digest).map_err(|_| super::error("invalid digest"))?;
    // SAFETY: parent is a pinned protected directory; O_NOFOLLOW refuses a symlink leaf.
    let fd = unsafe {
        libc::openat(
            parent.as_raw_fd(),
            name.as_ptr(),
            libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_NONBLOCK | libc::O_CLOEXEC,
        )
    };
    if fd < 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: openat returned a new descriptor owned by this file.
    let owned = unsafe { OwnedFd::from_raw_fd(fd) };
    super::stat(&owned, true, Some(dev.0))?;
    if super::mount(&owned)? != dev.1 {
        return Err(super::error("mount boundary"));
    }
    let mut file = File::from(owned);
    let before = file.metadata()?;
    use std::os::unix::fs::MetadataExt;
    if !before.is_file()
        || before.uid() != 0
        || before.mode() & 0o777 != 0o400
        || before.nlink() != 1
        || before.len() != bytes as u64
    {
        return Err(super::error("invalid blob file"));
    }
    let mut data = Vec::with_capacity(bytes);
    (&mut file).take((bytes + 1) as u64).read_to_end(&mut data)?;
    let after = file.metadata()?;
    if data.len() != bytes
        || before.dev() != after.dev()
        || before.ino() != after.ino()
        || before.size() != after.size()
        || before.mtime_nsec() != after.mtime_nsec()
        || before.mtime() != after.mtime()
        || before.ctime_nsec() != after.ctime_nsec()
        || before.ctime() != after.ctime()
    {
        return Err(super::error("blob changed while reading"));
    }
    Ok(data)
}
