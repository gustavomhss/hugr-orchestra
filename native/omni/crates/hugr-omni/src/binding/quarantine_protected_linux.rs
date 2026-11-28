//! Privileged, explicitly provisioned Linux quarantine boundary.

use std::collections::HashSet;
use std::ffi::{CStr, CString};
use std::io;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};

mod dispose;
pub use dispose::dispose_protected_batch;

fn error(message: &str) -> io::Error {
    io::Error::new(io::ErrorKind::PermissionDenied, message)
}
fn parts(path: &str) -> io::Result<Vec<&str>> {
    if !path.starts_with('/') || path == "/" || path.ends_with('/') {
        return Err(error("invalid absolute path"));
    }
    let parts: Vec<_> = path[1..].split('/').collect();
    if parts
        .iter()
        .any(|p| p.is_empty() || *p == "." || *p == ".." || p.as_bytes().contains(&0))
    {
        return Err(error("invalid path component"));
    }
    Ok(parts)
}
fn open(parent: i32, name: &str) -> io::Result<OwnedFd> {
    let name = CString::new(name).map_err(|_| error("invalid name"))?;
    // SAFETY: name is terminated and parent is a live directory fd or AT_FDCWD.
    let fd = unsafe {
        libc::openat(
            parent,
            name.as_ptr(),
            libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC,
        )
    };
    if fd < 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: openat returned a newly owned descriptor.
    Ok(unsafe { OwnedFd::from_raw_fd(fd) })
}
fn stat(fd: &OwnedFd, owner_only: bool, dev: Option<u64>) -> io::Result<libc::stat> {
    // SAFETY: zero is a valid initial state for the output structure.
    let mut s: libc::stat = unsafe { std::mem::zeroed() };
    // SAFETY: the fd is live and s points to writable storage.
    if unsafe { libc::fstat(fd.as_raw_fd(), &mut s) } != 0 {
        return Err(io::Error::last_os_error());
    }
    if s.st_uid != 0 || s.st_mode & if owner_only { 0o077 } else { 0o022 } != 0 || dev.is_some_and(|d| d != s.st_dev) {
        return Err(error("unprotected directory"));
    }
    Ok(s)
}
const STATX_MNT_ID: libc::c_uint = 0x0000_1000;
// musl's variadic syscall wrapper reads six machine words even for a five-argument syscall.
const UNUSED_SYSCALL_ARG: libc::c_long = 0;

// Linux UAPI (include/uapi/linux/stat.h). The kernel writes the full 256-byte statx
// record. Only the result mask and mount ID are read, including on musl.
#[repr(C, align(8))]
struct StatxMount {
    mask: u32,
    _before_mount_id: [u8; 140],
    mount_id: u64,
    _after_mount_id: [u8; 104],
}

const _: () = {
    assert!(std::mem::size_of::<StatxMount>() == 0x100);
    assert!(std::mem::offset_of!(StatxMount, mask) == 0);
    assert!(std::mem::offset_of!(StatxMount, mount_id) == 0x90);
};

fn mount(fd: &OwnedFd) -> io::Result<u64> {
    // SAFETY: all fields accept a zero bit pattern.
    let mut value: StatxMount = unsafe { std::mem::zeroed() };
    // SAFETY: the descriptor is live, the empty path is NUL-terminated, and value is writable.
    if unsafe {
        libc::syscall(
            libc::SYS_statx,
            libc::c_long::from(fd.as_raw_fd()),
            c"".as_ptr() as libc::c_long,
            libc::c_long::from(libc::AT_EMPTY_PATH | libc::AT_SYMLINK_NOFOLLOW),
            STATX_MNT_ID as libc::c_long,
            (&raw mut value) as libc::c_long,
            UNUSED_SYSCALL_ARG,
        )
    } != 0
        || value.mask & STATX_MNT_ID == 0
    {
        return Err(error("mount identity unavailable"));
    }
    Ok(value.mount_id)
}
fn root(path: &str) -> io::Result<(OwnedFd, (u64, u64))> {
    // SAFETY: geteuid has no preconditions.
    if unsafe { libc::geteuid() } != 0 {
        return Err(error("requires privileged sidecar"));
    }
    let components = parts(path)?;
    let mut fd = open(libc::AT_FDCWD, "/")?;
    stat(&fd, false, None)?;
    for (i, component) in components.iter().enumerate() {
        fd = open(fd.as_raw_fd(), component)?;
        stat(&fd, i + 1 == components.len(), None)?;
    }
    let dev = stat(&fd, true, None)?.st_dev;
    // SAFETY: zero is a valid initial state for the output structure.
    let mut fs: libc::statfs = unsafe { std::mem::zeroed() };
    // SAFETY: fd is live and fs points to writable storage.
    if unsafe { libc::fstatfs(fd.as_raw_fd(), &mut fs) } != 0 {
        return Err(io::Error::last_os_error());
    }
    // Only local filesystems with kernel-controlled rename and identity semantics are admitted.
    if ![0xEF53, 0x58465342, 0x9123683E, 0x01021994].contains(&(fs.f_type as u64)) {
        return Err(error("unsupported filesystem"));
    }
    let mount_id = mount(&fd)?;
    Ok((fd, (dev, mount_id)))
}
fn child(parent: &OwnedFd, name: &str, dev: (u64, u64)) -> io::Result<OwnedFd> {
    let fd = open(parent.as_raw_fd(), name)?;
    stat(&fd, true, Some(dev.0))?;
    if mount(&fd)? != dev.1 {
        return Err(error("mount boundary"));
    }
    Ok(fd)
}
fn target<'a>(root_path: &str, path: &'a str) -> io::Result<Vec<&'a str>> {
    parts(root_path)?;
    let suffix = path
        .strip_prefix(root_path)
        .and_then(|s| s.strip_prefix('/'))
        .ok_or_else(|| error("path outside root"))?;
    let components: Vec<_> = suffix.split('/').collect();
    if components
        .iter()
        .any(|p| p.is_empty() || *p == "." || *p == ".." || p.as_bytes().contains(&0))
    {
        return Err(error("invalid target"));
    }
    match components.as_slice() {
        ["worktrees", _, ".turbo" | "node_modules"] => Ok(components),
        ["quarantine", name]
            if name.len() == 66
                && name.starts_with("q-")
                && name.as_bytes()[2..]
                    .iter()
                    .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(c)) =>
        {
            Ok(components)
        }
        _ => Err(error("invalid target shape")),
    }
}
fn parent(root: &OwnedFd, dev: (u64, u64), components: &[&str]) -> io::Result<OwnedFd> {
    let dir = child(root, components[0], dev)?;
    if components.len() == 3 {
        return child(&dir, components[1], dev);
    }
    Ok(dir)
}
fn identity(fd: &OwnedFd, dev: (u64, u64)) -> io::Result<String> {
    let s = stat(fd, true, Some(dev.0))?;
    if mount(fd)? != dev.1 {
        return Err(error("mount boundary"));
    }
    Ok(format!("{}:{}", s.st_dev, s.st_ino))
}
/// Check whether the configured protected root is available to this privileged process.
pub fn available(path: &str) -> io::Result<bool> {
    let (fd, dev) = root(path)?;
    child(&fd, "worktrees", dev)?;
    child(&fd, "quarantine", dev)?;
    Ok(true)
}
/// Inspect a protected source or destination, returning None only for a protected absence.
pub fn inspect(root_path: &str, path: &str) -> io::Result<Option<String>> {
    let components = target(root_path, path)?;
    let (root, dev) = root(root_path)?;
    let parent = parent(&root, dev, &components)?;
    match open(parent.as_raw_fd(), components[components.len() - 1]) {
        Ok(fd) => Ok(Some(identity(&fd, dev)?)),
        Err(e) if e.raw_os_error() == Some(libc::ENOENT) => Ok(None),
        Err(e) => Err(e),
    }
}

/// Examine a bounded quarantine batch without modifying or reserving any object.
/// A successful observation is not an authorization or a guarantee for a later operation.
pub fn preflight_empty(root_path: &str, items: &[(&str, &str)]) -> bool {
    preflight(root_path, items).is_ok()
}

fn preflight(root_path: &str, items: &[(&str, &str)]) -> io::Result<()> {
    if items.is_empty() || items.len() > 16 {
        return Err(error("invalid batch size"));
    }
    let (root, dev) = root(root_path)?;
    let quarantine = child(&root, "quarantine", dev)?;
    let mut paths = HashSet::new();
    let mut identities = HashSet::new();
    let mut count = 0usize;
    for (path, expected) in items {
        let components = target(root_path, path)?;
        if components.len() != 2 || components[0] != "quarantine" ||
            !paths.insert(*path) || !identities.insert(*expected) {
            return Err(error("invalid batch member"));
        }
        let fd = open(quarantine.as_raw_fd(), components[1])?;
        if identity(&fd, dev)? != *expected {
            return Err(error("identity mismatch"));
        }
        inspect_tree(&fd, dev, 0, &mut count)?;
        let reread = open(quarantine.as_raw_fd(), components[1])?;
        if identity(&reread, dev)? != *expected {
            return Err(error("batch member changed"));
        }
    }
    Ok(())
}

fn inspect_tree(directory: &OwnedFd, dev: (u64, u64), depth: usize, count: &mut usize) -> io::Result<()> {
    if depth > 64 {
        return Err(error("tree depth limit"));
    }
    let before = stat(directory, false, Some(dev.0))?;
    if mount(directory)? != dev.1 {
        return Err(error("mount boundary"));
    }
    // SAFETY: dup creates an independently owned descriptor for fdopendir.
    let duplicate = unsafe { libc::dup(directory.as_raw_fd()) };
    if duplicate < 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: duplicate is an open directory descriptor; fdopendir takes ownership on success.
    let stream = unsafe { libc::fdopendir(duplicate) };
    if stream.is_null() {
        // SAFETY: fdopendir did not take ownership after failure.
        unsafe { libc::close(duplicate) };
        return Err(io::Error::last_os_error());
    }
    let result = (|| {
        loop {
            // SAFETY: errno is thread-local and stream remains open until closed below.
            unsafe { *libc::__errno_location() = 0 };
            // SAFETY: stream is a live DIR pointer; entry remains valid until the next call.
            let entry = unsafe { libc::readdir(stream) };
            if entry.is_null() {
                // SAFETY: errno is thread-local.
                let errno = unsafe { *libc::__errno_location() };
                if errno != 0 { return Err(io::Error::from_raw_os_error(errno)); }
                break;
            }
            // SAFETY: readdir guarantees a NUL-terminated d_name.
            let name = unsafe { CStr::from_ptr((*entry).d_name.as_ptr()) };
            if name.to_bytes() == b"." || name.to_bytes() == b".." { continue; }
            *count += 1;
            if *count > 10_000 { return Err(error("tree entry limit")); }
            // O_PATH permits inspecting a symlink itself without following it.
            // SAFETY: directory and name are valid for the duration of openat.
            let raw = unsafe { libc::openat(directory.as_raw_fd(), name.as_ptr(), libc::O_PATH | libc::O_NOFOLLOW | libc::O_CLOEXEC) };
            if raw < 0 { return Err(io::Error::last_os_error()); }
            // SAFETY: openat returned a newly owned descriptor.
            let fd = unsafe { OwnedFd::from_raw_fd(raw) };
            // SAFETY: zero initializes the stat output structure.
            let mut entry_stat: libc::stat = unsafe { std::mem::zeroed() };
            // SAFETY: fd and output pointer are valid.
            if unsafe { libc::fstat(fd.as_raw_fd(), &mut entry_stat) } != 0 { return Err(io::Error::last_os_error()); }
            if entry_stat.st_uid != 0 || entry_stat.st_dev != dev.0 || mount(&fd)? != dev.1 {
                return Err(error("unprotected tree member"));
            }
            match entry_stat.st_mode & libc::S_IFMT {
                libc::S_IFDIR => {
                    // SAFETY: directory and name are valid; no symlink is followed.
                    let child = unsafe { libc::openat(directory.as_raw_fd(), name.as_ptr(), libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC) };
                    if child < 0 { return Err(io::Error::last_os_error()); }
                    // SAFETY: openat returned a newly owned descriptor.
                    let child = unsafe { OwnedFd::from_raw_fd(child) };
                    let actual = stat(&child, false, Some(dev.0))?;
                    if actual.st_ino != entry_stat.st_ino { return Err(error("tree member changed")); }
                    inspect_tree(&child, dev, depth + 1, count)?;
                }
                libc::S_IFREG if entry_stat.st_nlink == 1 => {}
                libc::S_IFLNK => {}
                _ => return Err(error("unsupported tree member")),
            }
            // SAFETY: directory and name are live and current points to writable storage.
            let mut current: libc::stat = unsafe { std::mem::zeroed() };
            // SAFETY: fstatat does not follow the entry and current is writable.
            if unsafe { libc::fstatat(directory.as_raw_fd(), name.as_ptr(), &mut current, libc::AT_SYMLINK_NOFOLLOW) } != 0 {
                return Err(io::Error::last_os_error());
            }
            if current.st_dev != entry_stat.st_dev || current.st_ino != entry_stat.st_ino ||
                current.st_mode != entry_stat.st_mode || current.st_uid != entry_stat.st_uid ||
                current.st_nlink != entry_stat.st_nlink || current.st_size != entry_stat.st_size ||
                current.st_mtime != entry_stat.st_mtime || current.st_mtime_nsec != entry_stat.st_mtime_nsec ||
                current.st_ctime != entry_stat.st_ctime || current.st_ctime_nsec != entry_stat.st_ctime_nsec {
                return Err(error("tree member changed"));
            }
        }
        Ok(())
    })();
    // SAFETY: stream is live and closed exactly once, also closing its descriptor.
    let closed = unsafe { libc::closedir(stream) };
    result?;
    if closed != 0 { return Err(io::Error::last_os_error()); }
    let after = stat(directory, false, Some(dev.0))?;
    if before.st_ino != after.st_ino || before.st_mtime != after.st_mtime || before.st_mtime_nsec != after.st_mtime_nsec ||
        before.st_ctime != after.st_ctime || before.st_ctime_nsec != after.st_ctime_nsec {
        return Err(error("tree changed"));
    }
    Ok(())
}
/// Move the pinned source to an unused protected destination, failing closed on uncertainty.
pub fn rename(root_path: &str, source: &str, destination: &str, expected: &str) -> &'static str {
    move_pinned(root_path, source, destination, expected, false)
}
/// Restore a pinned quarantine entry to its unused original location.
pub fn restore(root_path: &str, quarantine: &str, original: &str, expected: &str) -> &'static str {
    move_pinned(root_path, quarantine, original, expected, true)
}
fn move_pinned(root_path: &str, source: &str, destination: &str, expected: &str, restore: bool) -> &'static str {
    match prepare(root_path, source, destination, expected, restore) {
        Ok(pin) => {
            // SAFETY: both directory descriptors and NUL-terminated names remain live throughout the syscall.
            let rc = unsafe {
                libc::syscall(
                    libc::SYS_renameat2,
                    libc::c_long::from(pin.source_parent.as_raw_fd()),
                    pin.source_name.as_ptr() as libc::c_long,
                    libc::c_long::from(pin.destination_parent.as_raw_fd()),
                    pin.destination_name.as_ptr() as libc::c_long,
                    libc::RENAME_NOREPLACE as libc::c_long,
                    UNUSED_SYSCALL_ARG,
                )
            };
            if rc != 0 {
                return match io::Error::last_os_error().raw_os_error() {
                    Some(
                        libc::EEXIST
                        | libc::ENOENT
                        | libc::EXDEV
                        | libc::EINVAL
                        | libc::EACCES
                        | libc::EPERM
                        | libc::ENOTEMPTY
                        | libc::ENOSYS
                        | libc::EROFS,
                    ) => "refused",
                    _ => "unknown",
                };
            }
            // SAFETY: both descriptors refer to pinned, open parent directories.
            let source_synced = unsafe { libc::fsync(pin.source_parent.as_raw_fd()) } == 0;
            // SAFETY: the destination parent descriptor remains open after rename.
            let destination_synced = unsafe { libc::fsync(pin.destination_parent.as_raw_fd()) } == 0;
            if !source_synced || !destination_synced {
                return "unknown";
            }
            let verified = open(
                pin.destination_parent.as_raw_fd(),
                pin.destination_name.to_str().unwrap_or(""),
            )
            .and_then(|fd| Ok(identity(&fd, pin.dev)? == identity(&pin.source_fd, pin.dev)?));
            if matches!(verified, Ok(true)) {
                "accepted"
            } else {
                "unknown"
            }
        }
        Err(_) => "refused",
    }
}
struct RenamePin {
    source_parent: OwnedFd,
    source_name: CString,
    destination_parent: OwnedFd,
    destination_name: CString,
    source_fd: OwnedFd,
    dev: (u64, u64),
}
fn prepare(root_path: &str, source: &str, destination: &str, expected: &str, restore: bool) -> io::Result<RenamePin> {
    let src = target(root_path, source)?;
    let dst = target(root_path, destination)?;
    if (restore && (src.len() != 2 || dst.len() != 3)) || (!restore && (src.len() != 3 || dst.len() != 2)) {
        return Err(error("invalid rename shape"));
    }
    let (root, dev) = root(root_path)?;
    let sp = parent(&root, dev, &src)?;
    let dp = parent(&root, dev, &dst)?;
    let source_name = src[src.len() - 1];
    let destination_name = dst[dst.len() - 1];
    let fd = open(sp.as_raw_fd(), source_name)?;
    if identity(&fd, dev)? != expected {
        return Err(error("identity mismatch"));
    }
    Ok(RenamePin {
        source_parent: sp,
        source_name: CString::new(source_name).map_err(|_| error("invalid name"))?,
        destination_parent: dp,
        destination_name: CString::new(destination_name).map_err(|_| error("invalid name"))?,
        source_fd: fd,
        dev,
    })
}
