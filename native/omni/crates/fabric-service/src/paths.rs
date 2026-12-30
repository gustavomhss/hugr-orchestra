//! Private Unix state and singleton lock. Never replace an unverified socket path.

use std::fs::{self, DirBuilder, File, OpenOptions};
use std::io;
use std::os::unix::fs::{DirBuilderExt, FileTypeExt, MetadataExt, OpenOptionsExt, PermissionsExt};
use std::os::unix::net::UnixListener;
use std::path::{Component, Path, PathBuf};

use crate::sys::unix;

pub(crate) struct Endpoint {
    pub listener: UnixListener,
    pub socket: PathBuf,
    _lock: File,
    _directory: File,
    directory_identity: (u64, u64),
    socket_identity: (u64, u64),
}

fn identity(metadata: &fs::Metadata) -> (u64, u64) {
    (metadata.dev(), metadata.ino())
}

fn private(metadata: &fs::Metadata, mode: u32) -> io::Result<()> {
    if metadata.uid() != unix::uid() || metadata.mode() & 0o7777 != mode {
        return Err(io::Error::other(format!(
            "state must be owned by this user with mode {mode:04o}"
        )));
    }
    Ok(())
}

pub(crate) fn directory(path: &Path) -> io::Result<File> {
    if !path.is_absolute()
        || path
            .components()
            .any(|part| !matches!(part, Component::RootDir | Component::Normal(_)))
    {
        return Err(io::Error::other(
            "--state-dir must be an absolute path without . or .. components",
        ));
    }
    let mut walked = PathBuf::new();
    for part in path.components() {
        walked.push(part.as_os_str());
        if let Err(error) = fs::symlink_metadata(&walked) {
            if error.kind() != io::ErrorKind::NotFound {
                return Err(error);
            }
            DirBuilder::new().mode(0o700).create(&walked)?;
        }
        let metadata = fs::symlink_metadata(&walked)?;
        if !metadata.is_dir() || metadata.file_type().is_symlink() {
            return Err(io::Error::other(
                "state path components must be real directories, not symlinks",
            ));
        }
        // Other users must not be able to replace a path component. A root-owned sticky /tmp is allowed.
        let trusted_owner = metadata.uid() == unix::uid() || metadata.uid() == 0;
        let shared_write = metadata.mode() & 0o022 != 0;
        let sticky_root = metadata.uid() == 0 && metadata.mode() & 0o1000 != 0;
        if !trusted_owner || (shared_write && !sticky_root) {
            return Err(io::Error::other("state path has an untrusted or replaceable ancestor"));
        }
    }
    let metadata = fs::symlink_metadata(path)?;
    private(&metadata, 0o700)?;
    let file = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC)
        .open(path)?;
    if identity(&file.metadata()?) != identity(&metadata) {
        return Err(io::Error::other("state directory changed while opening it"));
    }
    Ok(file)
}

fn lock(path: &Path) -> io::Result<File> {
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .mode(0o600)
        .custom_flags(libc::O_NOFOLLOW | libc::O_CLOEXEC)
        .open(path)?;
    let metadata = file.metadata()?;
    if !metadata.is_file() || metadata.nlink() != 1 {
        return Err(io::Error::other("service lock is not a private regular file"));
    }
    private(&metadata, 0o600)?;
    unix::lock(&file).map_err(|error| {
        io::Error::other(format!(
            "service lock is unavailable (another service may be running): {error}"
        ))
    })?;
    if identity(&fs::symlink_metadata(path)?) != identity(&metadata) {
        return Err(io::Error::other("service lock changed while opening it"));
    }
    Ok(file)
}

fn remove_stale(path: &Path) -> io::Result<()> {
    let before = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error),
    };
    if !before.file_type().is_socket() {
        return Err(io::Error::other("refusing to replace a non-socket service path"));
    }
    private(&before, 0o600)?;
    if unix::socket_is_live(path)? {
        return Err(io::Error::other(
            "a live or pending listener already occupies the service socket",
        ));
    }
    let after = fs::symlink_metadata(path)?;
    private(&after, 0o600)?;
    if !after.file_type().is_socket() || identity(&before) != identity(&after) {
        return Err(io::Error::other("service socket changed while checking staleness"));
    }
    fs::remove_file(path)
}

pub(crate) fn bind(state: &Path) -> io::Result<Endpoint> {
    let directory = directory(state)?;
    let directory_identity = identity(&directory.metadata()?);
    let lock = lock(&state.join("service.lock"))?;
    let socket = state.join("service.sock");
    remove_stale(&socket)?;
    if identity(&fs::symlink_metadata(state)?) != directory_identity {
        return Err(io::Error::other("state directory changed before binding"));
    }
    let listener = UnixListener::bind(&socket)?;
    fs::set_permissions(&socket, fs::Permissions::from_mode(0o600))?;
    let metadata = fs::symlink_metadata(&socket)?;
    private(&metadata, 0o600)?;
    if !metadata.file_type().is_socket() || identity(&fs::symlink_metadata(state)?) != directory_identity {
        return Err(io::Error::other("service path changed during binding"));
    }
    Ok(Endpoint {
        listener,
        socket,
        _lock: lock,
        _directory: directory,
        directory_identity,
        socket_identity: identity(&metadata),
    })
}

impl Drop for Endpoint {
    fn drop(&mut self) {
        // Never unlink an endpoint that was substituted after this instance bound it.
        let Some(parent) = self.socket.parent() else { return };
        let directory = fs::symlink_metadata(parent);
        let socket = fs::symlink_metadata(&self.socket);
        if let (Ok(directory), Ok(socket)) = (directory, socket)
            && identity(&directory) == self.directory_identity
            && identity(&socket) == self.socket_identity
        {
            let _ = fs::remove_file(&self.socket);
        }
    }
}

#[cfg(test)]
mod tests;
