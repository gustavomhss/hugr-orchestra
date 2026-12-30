//! Pinned, same-mount relocation of protected blobs.

use super::super::{UNUSED_SYSCALL_ARG, child, error, identity, mount, stat};
use super::{LIMIT, directories, optional_moved_directory, read_at, same_location, valid_digest};
use std::ffi::CString;
use std::io;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};

type MoveContext = (
    OwnedFd,
    OwnedFd,
    Option<OwnedFd>,
    (u64, u64),
    String,
    String,
    Option<String>,
);

// The sibling is created only beneath the already pinned, root-owned worktree.
fn moved_directory(worktree: &OwnedFd, dev: (u64, u64)) -> io::Result<OwnedFd> {
    let name = c".orchestra-artifacts-moved";
    // SAFETY: the parent is pinned and the name is a fixed component.
    if unsafe { libc::mkdirat(worktree.as_raw_fd(), name.as_ptr(), 0o700) } != 0 {
        let error = io::Error::last_os_error();
        if error.raw_os_error() != Some(libc::EEXIST) {
            return Err(error);
        }
    } else {
        // SAFETY: the newly created directory entry belongs to this live parent descriptor.
        let synced = unsafe { libc::fsync(worktree.as_raw_fd()) } == 0;
        if !synced {
            return Err(io::Error::last_os_error());
        }
    }
    child(worktree, ".orchestra-artifacts-moved", dev)
}

fn move_context(root_path: &str, component: &str, expected: &str, hash: &str, create: bool) -> io::Result<MoveContext> {
    if !valid_digest(hash) {
        return Err(error("invalid blob input"));
    }
    let (root, _, dev, worktree) = directories(root_path, component)?;
    if identity(&worktree, dev)? != expected {
        return Err(error("worktree identity changed"));
    }
    let artifacts = child(&worktree, ".orchestra-artifacts", dev)?;
    // SAFETY: locking a pinned directory serializes with publication across processes.
    if unsafe { libc::flock(artifacts.as_raw_fd(), libc::LOCK_EX) } != 0 {
        return Err(io::Error::last_os_error());
    }
    let moved = if create {
        Some(moved_directory(&worktree, dev)?)
    } else {
        optional_moved_directory(&worktree, dev)?
    };
    let root_id = identity(&root, dev)?;
    let artifacts_id = identity(&artifacts, dev)?;
    let moved_id = moved.as_ref().map(|directory| identity(directory, dev)).transpose()?;
    Ok((root, artifacts, moved, dev, root_id, artifacts_id, moved_id))
}

fn move_location(
    root_path: &str,
    component: &str,
    expected: &str,
    dev: (u64, u64),
    root_id: &str,
    artifacts_id: &str,
    moved_id: Option<&str>,
) -> bool {
    if !same_location(root_path, component, dev, root_id, expected, artifacts_id) {
        return false;
    }
    (|| -> io::Result<bool> {
        let (_, _, current_dev, worktree) = directories(root_path, component)?;
        if current_dev != dev || identity(&worktree, dev)? != expected {
            return Ok(false);
        }
        let current = optional_moved_directory(&worktree, dev)?;
        Ok(current
            .as_ref()
            .map(|directory| identity(directory, dev))
            .transpose()?
            .as_deref()
            == moved_id)
    })()
    .unwrap_or(false)
}

fn blob_identity(parent: &OwnedFd, dev: (u64, u64), hash: &str) -> io::Result<Option<String>> {
    let name = CString::new(hash).map_err(|_| error("invalid digest"))?;
    // SAFETY: pinned parent and validated component; refuse symlinks and special-file blocking.
    let fd = unsafe {
        libc::openat(
            parent.as_raw_fd(),
            name.as_ptr(),
            libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_NONBLOCK | libc::O_CLOEXEC,
        )
    };
    if fd < 0 {
        let error = io::Error::last_os_error();
        return if error.kind() == io::ErrorKind::NotFound {
            Ok(None)
        } else {
            Err(error)
        };
    }
    // SAFETY: openat returned a newly owned descriptor.
    let file = unsafe { OwnedFd::from_raw_fd(fd) };
    let stat = stat(&file, true, Some(dev.0))?;
    if mount(&file)? != dev.1
        || stat.st_mode & libc::S_IFMT != libc::S_IFREG
        || stat.st_mode & 0o777 != 0o400
        || stat.st_nlink != 1
        || stat.st_size < 0
        || stat.st_size as usize > LIMIT
    {
        return Err(error("invalid blob file"));
    }
    Ok(Some(format!("{}:{}", stat.st_dev, stat.st_ino)))
}

/// Read the inode identity of a protected blob at the selected location, if present.
pub fn move_inspect(
    root: &str,
    component: &str,
    expected: &str,
    hash: &str,
    moved: bool,
) -> io::Result<Option<String>> {
    let (_root, artifacts, destination, dev, root_id, artifacts_id, moved_id) =
        move_context(root, component, expected, hash, false)?;
    let result = if moved {
        match destination.as_ref() {
            Some(directory) => blob_identity(directory, dev, hash)?,
            None => None,
        }
    } else {
        blob_identity(&artifacts, dev, hash)?
    };
    if !move_location(
        root,
        component,
        expected,
        dev,
        &root_id,
        &artifacts_id,
        moved_id.as_deref(),
    ) {
        return Err(error("protected location changed"));
    }
    Ok(result)
}

/// Read the exact-size protected blob at its moved location.
pub fn move_read(root: &str, component: &str, expected: &str, hash: &str, bytes: usize) -> io::Result<Vec<u8>> {
    if bytes > LIMIT {
        return Err(error("invalid blob input"));
    }
    let (_root, _artifacts, moved, dev, root_id, artifacts_id, moved_id) =
        move_context(root, component, expected, hash, false)?;
    let data = read_at(
        moved.as_ref().ok_or_else(|| error("moved blob absent"))?,
        dev,
        hash,
        bytes,
    )?;
    if !move_location(
        root,
        component,
        expected,
        dev,
        &root_id,
        &artifacts_id,
        moved_id.as_deref(),
    ) {
        return Err(error("protected location changed"));
    }
    Ok(data)
}

/// Relocate the exact protected inode to an empty destination and sync both directories.
pub fn move_rename(
    root: &str,
    component: &str,
    expected: &str,
    hash: &str,
    identity: &str,
    restore: bool,
) -> &'static str {
    let Ok((_root, artifacts, moved, dev, root_id, artifacts_id, moved_id)) =
        move_context(root, component, expected, hash, !restore)
    else {
        return "refused";
    };
    let Some(moved) = moved else {
        return "refused";
    };
    let (source, destination) = if restore {
        (&moved, &artifacts)
    } else {
        (&artifacts, &moved)
    };
    if blob_identity(source, dev, hash).ok().flatten().as_deref() != Some(identity)
        || !matches!(blob_identity(destination, dev, hash), Ok(None))
        || !move_location(
            root,
            component,
            expected,
            dev,
            &root_id,
            &artifacts_id,
            moved_id.as_deref(),
        )
    {
        return "refused";
    }
    let Ok(name) = CString::new(hash) else {
        return "refused";
    };
    // SAFETY: both directories are pinned on the same mount, and the fixed digest cannot escape either.
    let result = unsafe {
        libc::syscall(
            libc::SYS_renameat2,
            source.as_raw_fd(),
            name.as_ptr(),
            destination.as_raw_fd(),
            name.as_ptr(),
            libc::RENAME_NOREPLACE,
            UNUSED_SYSCALL_ARG,
        )
    };
    if result != 0 {
        return "refused";
    }
    // SAFETY: both live directory descriptors name the parents of the renamed entry.
    let synced = unsafe { libc::fsync(source.as_raw_fd()) == 0 && libc::fsync(destination.as_raw_fd()) == 0 };
    if !synced
        || !move_location(
            root,
            component,
            expected,
            dev,
            &root_id,
            &artifacts_id,
            moved_id.as_deref(),
        )
        || blob_identity(destination, dev, hash).ok().flatten().as_deref() != Some(identity)
    {
        // The rename succeeded, so a durability or identity failure is ambiguous to the caller.
        return "unknown";
    }
    "accepted"
}
