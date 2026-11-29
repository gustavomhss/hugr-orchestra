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
use std::path::PathBuf;

const LIMIT: usize = 16 * 1024 * 1024;
const STORE_LIMIT: u64 = 256 * 1024 * 1024;
const STORE_ENTRIES: usize = 4096;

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
    // flock on the pinned directory serializes publishers across processes without adding a
    // persistent lock file to the object namespace.
    // SAFETY: artifacts is a live directory descriptor; flock only changes its advisory lock.
    if unsafe { libc::flock(artifacts.as_raw_fd(), libc::LOCK_EX) } != 0 {
        return Err(io::Error::last_os_error());
    }
    let moved = optional_moved_directory(&worktree, dev)?;
    let (original_bytes, original_entries) = census(&artifacts, dev)?;
    let (moved_bytes, moved_entries) = match moved { Some(moved) => census(&moved, dev)?, None => (0, 0) };
    let stored_bytes = original_bytes.checked_add(moved_bytes).ok_or_else(|| super::error("protected blob store size overflow"))?;
    let stored_entries = original_entries.checked_add(moved_entries).ok_or_else(|| super::error("protected blob store entry overflow"))?;
    if existing(&artifacts, dev, digest, data)? {
        // SAFETY: artifacts is the live directory descriptor whose entry was inspected above.
        if unsafe { libc::fsync(artifacts.as_raw_fd()) } != 0
            || !same_location(root_path, worktree_component, dev, &root_id, expected, &artifacts_id)
        {
            return Ok(Publication::Unknown);
        }
        return Ok(Publication::Existing);
    }
    if stored_entries >= STORE_ENTRIES
        || stored_bytes
            .checked_add(data.len() as u64)
            .is_none_or(|n| n > STORE_LIMIT)
    {
        return Err(super::error("protected blob store quota exceeded"));
    }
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

fn existing(parent: &OwnedFd, dev: (u64, u64), digest: &str, data: &[u8]) -> io::Result<bool> {
    match read_at(parent, dev, digest, data.len()) {
        Ok(existing) if existing == data => Ok(true),
        Ok(_) => Err(super::error("occupied blob differs")),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error),
    }
}

fn census(parent: &OwnedFd, dev: (u64, u64)) -> io::Result<(u64, usize)> {
    let path = PathBuf::from(format!("/proc/self/fd/{}", parent.as_raw_fd()));
    let mut bytes = 0u64;
    let mut entries = 0usize;
    for entry in std::fs::read_dir(path)? {
        let entry = entry?;
        let name = entry.file_name();
        let Some(name) = name.to_str() else {
            return Err(super::error("unsafe blob store entry"));
        };
        if !valid_digest(name) {
            return Err(super::error("unsafe blob store entry"));
        }
        entries += 1;
        if entries > STORE_ENTRIES {
            return Err(super::error("protected blob store entry limit exceeded"));
        }
        let file = read_metadata_at(parent, dev, name)?;
        bytes = bytes
            .checked_add(file)
            .ok_or_else(|| super::error("protected blob store size overflow"))?;
    }
    Ok((bytes, entries))
}

fn read_metadata_at(parent: &OwnedFd, dev: (u64, u64), digest: &str) -> io::Result<u64> {
    let name = CString::new(digest).map_err(|_| super::error("invalid digest"))?;
    // SAFETY: parent is pinned; O_NOFOLLOW rejects a symlink and O_NONBLOCK avoids special-file hangs.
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
    // SAFETY: openat returned a newly owned descriptor.
    let file = unsafe { OwnedFd::from_raw_fd(fd) };
    super::stat(&file, true, Some(dev.0))?;
    if super::mount(&file)? != dev.1 {
        return Err(super::error("mount boundary"));
    }
    let metadata = File::from(file).metadata()?;
    use std::os::unix::fs::MetadataExt;
    if !metadata.is_file()
        || metadata.uid() != 0
        || metadata.mode() & 0o777 != 0o400
        || metadata.nlink() != 1
        || metadata.len() > LIMIT as u64
    {
        return Err(super::error("invalid blob store entry"));
    }
    Ok(metadata.len())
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


// The sibling is created only beneath the already pinned, root-owned worktree.
fn moved_directory(worktree: &OwnedFd, dev: (u64, u64)) -> io::Result<OwnedFd> {
    let name = c".orchestra-artifacts-moved";
    // SAFETY: the parent is pinned and the name is a fixed component.
    if unsafe { libc::mkdirat(worktree.as_raw_fd(), name.as_ptr(), 0o700) } != 0 {
        let error = io::Error::last_os_error();
        if error.raw_os_error() != Some(libc::EEXIST) { return Err(error); }
    } else if unsafe { libc::fsync(worktree.as_raw_fd()) } != 0 {
        return Err(io::Error::last_os_error());
    }
    super::child(worktree, ".orchestra-artifacts-moved", dev)
}

fn optional_moved_directory(worktree: &OwnedFd, dev: (u64, u64)) -> io::Result<Option<OwnedFd>> {
    match super::child(worktree, ".orchestra-artifacts-moved", dev) {
        Ok(directory) => Ok(Some(directory)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn move_context(root_path: &str, component: &str, expected: &str, hash: &str, create: bool) -> io::Result<(OwnedFd, OwnedFd, Option<OwnedFd>, (u64, u64), String, String, Option<String>)> {
    if !valid_digest(hash) { return Err(super::error("invalid blob input")); }
    let (root, _, dev, worktree) = directories(root_path, component)?;
    if super::identity(&worktree, dev)? != expected { return Err(super::error("worktree identity changed")); }
    let artifacts = super::child(&worktree, ".orchestra-artifacts", dev)?;
    // SAFETY: locking a pinned directory serializes with publication across processes.
    if unsafe { libc::flock(artifacts.as_raw_fd(), libc::LOCK_EX) } != 0 { return Err(io::Error::last_os_error()); }
    let moved = if create { Some(moved_directory(&worktree, dev)?) } else { optional_moved_directory(&worktree, dev)? };
    let root_id = super::identity(&root, dev)?;
    let artifacts_id = super::identity(&artifacts, dev)?;
    let moved_id = moved.as_ref().map(|directory| super::identity(directory, dev)).transpose()?;
    Ok((root, artifacts, moved, dev, root_id, artifacts_id, moved_id))
}

fn move_location(root_path: &str, component: &str, expected: &str, dev: (u64, u64), root_id: &str, artifacts_id: &str, moved_id: Option<&str>) -> bool {
    if !same_location(root_path, component, dev, root_id, expected, artifacts_id) { return false; }
    (|| -> io::Result<bool> {
        let (_, _, current_dev, worktree) = directories(root_path, component)?;
        if current_dev != dev || super::identity(&worktree, dev)? != expected { return Ok(false); }
        let current = optional_moved_directory(&worktree, dev)?;
        Ok(current.as_ref().map(|directory| super::identity(directory, dev)).transpose()?.as_deref() == moved_id)
    })().unwrap_or(false)
}

fn blob_identity(parent: &OwnedFd, dev: (u64, u64), hash: &str) -> io::Result<Option<String>> {
    let name = CString::new(hash).map_err(|_| super::error("invalid digest"))?;
    // SAFETY: pinned parent and validated component; refuse symlinks and special-file blocking.
    let fd = unsafe { libc::openat(parent.as_raw_fd(), name.as_ptr(), libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_NONBLOCK | libc::O_CLOEXEC) };
    if fd < 0 {
        let error = io::Error::last_os_error();
        return if error.kind() == io::ErrorKind::NotFound { Ok(None) } else { Err(error) };
    }
    let file = unsafe { OwnedFd::from_raw_fd(fd) };
    let stat = super::stat(&file, true, Some(dev.0))?;
    if super::mount(&file)? != dev.1 || stat.st_mode & libc::S_IFMT != libc::S_IFREG || stat.st_mode & 0o777 != 0o400 || stat.st_nlink != 1 || stat.st_size < 0 || stat.st_size as usize > LIMIT {
        return Err(super::error("invalid blob file"));
    }
    Ok(Some(format!("{}:{}", stat.st_dev, stat.st_ino)))
}

pub fn move_inspect(root: &str, component: &str, expected: &str, hash: &str, moved: bool) -> io::Result<Option<String>> {
    let (_root, artifacts, destination, dev, root_id, artifacts_id, moved_id) = move_context(root, component, expected, hash, false)?;
    let result = if moved {
        match destination.as_ref() { Some(directory) => blob_identity(directory, dev, hash)?, None => None }
    } else { blob_identity(&artifacts, dev, hash)? };
    if !move_location(root, component, expected, dev, &root_id, &artifacts_id, moved_id.as_deref()) { return Err(super::error("protected location changed")); }
    Ok(result)
}

pub fn move_read(root: &str, component: &str, expected: &str, hash: &str, bytes: usize) -> io::Result<Vec<u8>> {
    if bytes > LIMIT { return Err(super::error("invalid blob input")); }
    let (_root, _artifacts, moved, dev, root_id, artifacts_id, moved_id) = move_context(root, component, expected, hash, false)?;
    let data = read_at(moved.as_ref().ok_or_else(|| super::error("moved blob absent"))?, dev, hash, bytes)?;
    if !move_location(root, component, expected, dev, &root_id, &artifacts_id, moved_id.as_deref()) { return Err(super::error("protected location changed")); }
    Ok(data)
}

pub fn move_rename(root: &str, component: &str, expected: &str, hash: &str, identity: &str, restore: bool) -> &'static str {
    let Ok((_root, artifacts, moved, dev, root_id, artifacts_id, moved_id)) = move_context(root, component, expected, hash, !restore) else { return "refused"; };
    let Some(moved) = moved else { return "refused"; };
    let (source, destination) = if restore { (&moved, &artifacts) } else { (&artifacts, &moved) };
    if blob_identity(source, dev, hash).ok().flatten().as_deref() != Some(identity)
        || !matches!(blob_identity(destination, dev, hash), Ok(None))
        || !move_location(root, component, expected, dev, &root_id, &artifacts_id, moved_id.as_deref()) { return "refused"; }
    let Ok(name) = CString::new(hash) else { return "refused"; };
    // SAFETY: both directories are pinned on the same mount, and the fixed digest cannot escape either.
    let result = unsafe { libc::syscall(libc::SYS_renameat2, source.as_raw_fd(), name.as_ptr(), destination.as_raw_fd(), name.as_ptr(), libc::RENAME_NOREPLACE, super::UNUSED_SYSCALL_ARG) };
    if result != 0 { return "refused"; }
    // After the rename, any failed durability or identity check is ambiguous to the caller.
    if unsafe { libc::fsync(source.as_raw_fd()) } != 0 || unsafe { libc::fsync(destination.as_raw_fd()) } != 0
        || !move_location(root, component, expected, dev, &root_id, &artifacts_id, moved_id.as_deref())
        || blob_identity(destination, dev, hash).ok().flatten().as_deref() != Some(identity) { return "unknown"; }
    "accepted"
}
