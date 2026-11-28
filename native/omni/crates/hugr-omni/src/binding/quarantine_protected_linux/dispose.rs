//! Bounded, descriptor-relative disposal within the protected custody boundary.
use super::{child, error, identity, mount, open, root, stat, target};
use std::collections::HashSet;
use std::ffi::{CStr, CString};
use std::io;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};

const MAX_ENTRIES: usize = 10_000;
const MAX_DEPTH: usize = 64;

struct Node {
    name: CString,
    stat: libc::stat,
    children: Option<Vec<Node>>,
}

/// Dispose only an exact, broker-authorized quarantine batch on the protected mount.
/// The broker must first reserve its immutable ledger batch and prove no live claimants.
/// Refused guarantees no mutation; Unknown requires durable fencing of the whole batch.
pub fn dispose_protected_batch(root_path: &str, items: &[(&str, &str)]) -> &'static str {
    let mut attempted = false;
    match dispose(root_path, items, &mut attempted) {
        Ok(()) => "accepted",
        Err(_) if attempted => "unknown",
        Err(_) => "refused",
    }
}

/// Inspect a bounded batch without modifying or reserving any object.
pub fn preflight_empty(root_path: &str, items: &[(&str, &str)]) -> bool {
    prepare(root_path, items).is_ok()
}

struct PreparedBatch {
    quarantine: OwnedFd,
    dev: (u64, u64),
    nodes: Vec<Node>,
}

fn prepare(root_path: &str, items: &[(&str, &str)]) -> io::Result<PreparedBatch> {
    if items.is_empty() || items.len() > 16 {
        return Err(error("invalid batch size"));
    }
    let (root, dev) = root(root_path)?;
    let quarantine = child(&root, "quarantine", dev)?;
    let mut paths = HashSet::new();
    let mut identities = HashSet::new();
    let mut entries = 0;
    let mut batch = Vec::with_capacity(items.len());
    for (path, expected) in items {
        let components = target(root_path, path)?;
        if components.len() != 2
            || components[0] != "quarantine"
            || !paths.insert(*path)
            || !identities.insert(*expected)
        {
            return Err(error("invalid batch member"));
        }
        let fd = open(quarantine.as_raw_fd(), components[1])?;
        if identity(&fd, dev)? != *expected {
            return Err(error("identity mismatch"));
        }
        let snapshot = metadata(&fd, dev)?;
        let name = CString::new(components[1]).map_err(|_| error("invalid name"))?;
        let children = inventory(&fd, dev, 0, &mut entries)?;
        let node = Node {
            name,
            stat: snapshot,
            children: Some(children),
        };
        verify(&quarantine, &node, dev, true)?;
        batch.push(node);
    }
    // All members are rechecked after the complete inventory, before the first unlink.
    for node in &batch {
        verify(&quarantine, node, dev, true)?;
    }
    Ok(PreparedBatch {
        quarantine,
        dev,
        nodes: batch,
    })
}

fn dispose(root_path: &str, items: &[(&str, &str)], attempted: &mut bool) -> io::Result<()> {
    let PreparedBatch {
        quarantine,
        dev,
        nodes: batch,
    } = prepare(root_path, items)?;
    for node in &batch {
        remove(&quarantine, node, dev, attempted)?;
    }
    for node in &batch {
        // SAFETY: parent fd and NUL-terminated member name remain live.
        let fd = unsafe {
            libc::openat(
                quarantine.as_raw_fd(),
                node.name.as_ptr(),
                libc::O_PATH | libc::O_NOFOLLOW | libc::O_CLOEXEC,
            )
        };
        if fd >= 0 {
            // SAFETY: fd is newly owned.
            unsafe { libc::close(fd) };
            return Err(error("member still present"));
        }
        if io::Error::last_os_error().raw_os_error() != Some(libc::ENOENT) {
            return Err(error("absence unavailable"));
        }
    }
    Ok(())
}

fn metadata(fd: &OwnedFd, dev: (u64, u64)) -> io::Result<libc::stat> {
    // SAFETY: zero initializes the output structure.
    let mut result: libc::stat = unsafe { std::mem::zeroed() };
    // SAFETY: fd and output structure are live.
    if unsafe { libc::fstat(fd.as_raw_fd(), &mut result) } != 0 {
        return Err(io::Error::last_os_error());
    }
    if result.st_uid != 0 || result.st_dev != dev.0 || mount(fd)? != dev.1 {
        return Err(error("unprotected tree member"));
    }
    match result.st_mode & libc::S_IFMT {
        libc::S_IFDIR if result.st_mode & 0o022 == 0 => {}
        libc::S_IFREG if result.st_nlink == 1 => {}
        libc::S_IFLNK => {}
        _ => return Err(error("unsupported tree member")),
    }
    Ok(result)
}

fn same(a: &libc::stat, b: &libc::stat, full: bool) -> bool {
    a.st_dev == b.st_dev
        && a.st_ino == b.st_ino
        && a.st_mode == b.st_mode
        && a.st_uid == b.st_uid
        && a.st_gid == b.st_gid
        && (!full
            || (a.st_nlink == b.st_nlink
                && a.st_size == b.st_size
                && a.st_mtime == b.st_mtime
                && a.st_mtime_nsec == b.st_mtime_nsec
                && a.st_ctime == b.st_ctime
                && a.st_ctime_nsec == b.st_ctime_nsec))
}

fn pin(parent: &OwnedFd, name: &CStr, directory: bool) -> io::Result<OwnedFd> {
    let flags = if directory {
        libc::O_RDONLY | libc::O_DIRECTORY
    } else {
        libc::O_PATH
    };
    // SAFETY: parent and name remain live; O_NOFOLLOW prevents symlink traversal.
    let fd = unsafe {
        libc::openat(
            parent.as_raw_fd(),
            name.as_ptr(),
            flags | libc::O_NOFOLLOW | libc::O_CLOEXEC,
        )
    };
    if fd < 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: openat returned a newly owned fd.
    Ok(unsafe { OwnedFd::from_raw_fd(fd) })
}

fn verify(parent: &OwnedFd, node: &Node, dev: (u64, u64), full: bool) -> io::Result<OwnedFd> {
    let fd = pin(parent, &node.name, node.children.is_some())?;
    let current = metadata(&fd, dev)?;
    if !same(&node.stat, &current, full) {
        return Err(error("tree member changed"));
    }
    Ok(fd)
}

fn inventory(directory: &OwnedFd, dev: (u64, u64), depth: usize, entries: &mut usize) -> io::Result<Vec<Node>> {
    if depth > MAX_DEPTH {
        return Err(error("tree depth limit"));
    }
    let before = stat(directory, false, Some(dev.0))?;
    // Open a fresh file description so enumeration cannot advance another descriptor's offset.
    let scan = pin(directory, c".", true)?;
    // SAFETY: duplicate is transferred to fdopendir on success.
    let duplicate = unsafe { libc::dup(scan.as_raw_fd()) };
    if duplicate < 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: duplicate is a directory descriptor.
    let stream = unsafe { libc::fdopendir(duplicate) };
    if stream.is_null() {
        // SAFETY: fdopendir did not take ownership on failure.
        unsafe { libc::close(duplicate) };
        return Err(io::Error::last_os_error());
    }
    let result = (|| {
        let mut nodes = Vec::new();
        loop {
            // SAFETY: errno is thread-local and stream remains live.
            unsafe { *libc::__errno_location() = 0 };
            // SAFETY: stream is live; the result is valid until the next call.
            let entry = unsafe { libc::readdir(stream) };
            if entry.is_null() {
                // SAFETY: errno is thread-local.
                let errno = unsafe { *libc::__errno_location() };
                if errno != 0 {
                    return Err(io::Error::from_raw_os_error(errno));
                }
                break;
            }
            // SAFETY: readdir supplies a NUL-terminated name.
            let name = unsafe { CStr::from_ptr((*entry).d_name.as_ptr()) };
            if name.to_bytes() == b"." || name.to_bytes() == b".." {
                continue;
            }
            *entries += 1;
            if *entries > MAX_ENTRIES {
                return Err(error("tree entry limit"));
            }
            let name = name.to_owned();
            let fd = pin(directory, &name, false)?;
            let snapshot = metadata(&fd, dev)?;
            let children = if snapshot.st_mode & libc::S_IFMT == libc::S_IFDIR {
                let child = pin(directory, &name, true)?;
                if !same(&snapshot, &metadata(&child, dev)?, true) {
                    return Err(error("tree member changed"));
                }
                Some(inventory(&child, dev, depth + 1, entries)?)
            } else {
                None
            };
            let node = Node {
                name,
                stat: snapshot,
                children,
            };
            verify(directory, &node, dev, true)?;
            nodes.push(node);
        }
        Ok(nodes)
    })();
    // SAFETY: stream is live and is closed exactly once.
    let closed = unsafe { libc::closedir(stream) };
    let nodes = result?;
    if closed != 0 {
        return Err(io::Error::last_os_error());
    }
    if !same(&before, &stat(directory, false, Some(dev.0))?, true) {
        return Err(error("tree changed"));
    }
    Ok(nodes)
}

fn remove(parent: &OwnedFd, node: &Node, dev: (u64, u64), attempted: &mut bool) -> io::Result<()> {
    let fd = verify(parent, node, dev, true)?;
    if let Some(children) = &node.children {
        for entry in children {
            remove(&fd, entry, dev, attempted)?;
        }
        // Directory timestamps and link counts change when its children are removed.
        verify(parent, node, dev, false)?;
    }
    // Once a syscall is attempted, errors are conservatively ambiguous to the caller.
    *attempted = true;
    // SAFETY: parent is pinned and the exact byte name is NUL terminated; no links are followed.
    if unsafe {
        libc::unlinkat(
            parent.as_raw_fd(),
            node.name.as_ptr(),
            if node.children.is_some() { libc::AT_REMOVEDIR } else { 0 },
        )
    } != 0
    {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: parent remains a live directory descriptor.
    if unsafe { libc::fsync(parent.as_raw_fd()) } != 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}
