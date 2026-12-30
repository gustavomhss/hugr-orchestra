//! Private activation receipts, published before the root helper becomes the user's program.

use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::os::unix::fs::{MetadataExt, OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::model::{ApiError, Identity};

pub(crate) const LIMIT: usize = 256;
const RECEIPT_LIMIT: u64 = 8192;
pub(crate) const PREFIX: &str = "hugr-fabric-session-";

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Receipt {
    pub v: u8,
    pub id: String,
    pub unit: String,
    pub invocation_id: String,
    pub root: Identity,
    pub cgroup: String,
}

pub(crate) struct Entry {
    pub receipt: Receipt,
    path: PathBuf,
    inode: (u64, u64),
}

pub(crate) fn valid_id(id: &str) -> bool {
    id.len() == 32
        && id
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

pub(crate) fn unit(id: &str) -> String {
    format!("{PREFIX}{id}.service")
}

pub(crate) fn candidate(group: &str) -> Option<&str> {
    group.split('/').find(|part| part.starts_with(PREFIX))
}

pub(crate) fn contains(group: &str, member: &str) -> bool {
    member == group || member.strip_prefix(group).is_some_and(|tail| tail.starts_with('/'))
}

fn failure(error: impl std::fmt::Display) -> ApiError {
    ApiError::new("SESSION_STATE", format!("Cannot verify private session state: {error}"))
}

pub(crate) fn ensure(state: &Path) -> Result<(), ApiError> {
    crate::sys::linux::session::private_creation(|| {
        crate::paths::directory(state).map_err(failure)?;
        crate::paths::directory(&state.join("sessions")).map_err(failure)?;
        Ok(())
    })
}

fn existing_directory(state: &Path) -> Result<Option<File>, ApiError> {
    match fs::symlink_metadata(state) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(failure(error)),
        Ok(_) => (),
    }
    // These paths exist: directory() verifies them without repairing existing permissions.
    crate::paths::directory(state).map_err(failure)?;
    let directory = state.join("sessions");
    match fs::symlink_metadata(&directory) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(failure(error)),
        Ok(_) => crate::paths::directory(&directory).map(Some).map_err(failure),
    }
}

pub(crate) fn check_existing(state: &Path) -> Result<(), ApiError> {
    existing_directory(state).map(|_| ())
}

fn read(path: PathBuf, id: &str) -> Result<Entry, ApiError> {
    let mut file = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_CLOEXEC)
        .open(&path)
        .map_err(failure)?;
    let metadata = file.metadata().map_err(failure)?;
    if !metadata.is_file()
        || metadata.uid() != crate::sys::unix::uid()
        || metadata.mode() & 0o7777 != 0o600
        || metadata.nlink() != 1
        || metadata.len() > RECEIPT_LIMIT
    {
        return Err(failure(
            "receipt must be a private, bounded regular file with mode 0600",
        ));
    }
    let mut bytes = Vec::new();
    Read::by_ref(&mut file)
        .take(RECEIPT_LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(failure)?;
    if bytes.len() > RECEIPT_LIMIT as usize {
        return Err(failure("receipt exceeded its size limit"));
    }
    let receipt: Receipt = serde_json::from_slice(&bytes).map_err(|_| failure("invalid receipt format"))?;
    if receipt.v != 1
        || receipt.id != id
        || !valid_id(id)
        || receipt.unit != unit(id)
        || !valid_id(&receipt.invocation_id)
        || receipt.root.pid <= 1
        || receipt.root.birth.is_empty()
        || receipt.root.birth.len() > 128
        || !crate::sys::linux::session::valid_group(&receipt.cgroup)
        || !receipt.cgroup.ends_with(&format!("/{}", receipt.unit))
    {
        return Err(failure("invalid receipt identity"));
    }
    Ok(Entry {
        receipt,
        path,
        inode: (metadata.dev(), metadata.ino()),
    })
}

pub(crate) fn entries(state: &Path) -> Result<Vec<Entry>, ApiError> {
    let Some(_directory) = existing_directory(state)? else {
        return Ok(Vec::new());
    };
    let mut result = Vec::new();
    for item in fs::read_dir(state.join("sessions")).map_err(failure)? {
        let item = item.map_err(failure)?;
        let name = item.file_name();
        let Some(name) = name.to_str() else {
            return Err(failure("non-UTF8 receipt filename"));
        };
        let Some(id) = name.strip_suffix(".json") else { continue };
        if result.len() == LIMIT {
            return Err(failure("more than 256 session receipts; reconciliation is required"));
        }
        match read(item.path(), id) {
            Ok(entry) => result.push(entry),
            Err(_)
                if fs::symlink_metadata(item.path())
                    .is_err_and(|error| error.kind() == std::io::ErrorKind::NotFound) =>
            {
                continue;
            }
            Err(error) => return Err(error),
        }
    }
    Ok(result)
}

pub(crate) fn one(state: &Path, id: &str) -> Result<Entry, ApiError> {
    if !valid_id(id) {
        return Err(ApiError::new(
            "BAD_REQUEST",
            "Session id must be 32 lowercase hex digits.",
        ));
    }
    existing_directory(state)?.ok_or_else(|| ApiError::new("SESSION_GONE", "No session receipts exist."))?;
    read(state.join("sessions").join(format!("{id}.json")), id)
}

pub(crate) fn publish(state: &Path, receipt: &Receipt) -> Result<(), ApiError> {
    ensure(state)?;
    let directory = state.join("sessions");
    let temporary = directory.join(format!("{}.pending", receipt.id));
    let target = directory.join(format!("{}.json", receipt.id));
    let bytes = serde_json::to_vec(receipt).map_err(failure)?;
    if bytes.len() > RECEIPT_LIMIT as usize {
        return Err(failure("receipt is too large"));
    }
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .custom_flags(libc::O_NOFOLLOW | libc::O_CLOEXEC)
        .open(&temporary)
        .map_err(failure)?;
    // Only this newly-created descriptor is chmod'd; even a caller umask of 0777 is supported.
    file.set_permissions(fs::Permissions::from_mode(0o600))
        .map_err(failure)?;
    let result = (|| {
        file.write_all(&bytes).and_then(|_| file.sync_all()).map_err(failure)?;
        crate::sys::linux::session::publish_new(&temporary, &target).map_err(failure)?;
        crate::paths::directory(&directory)
            .and_then(|directory| directory.sync_all())
            .map_err(failure)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

impl Entry {
    pub(crate) fn remove(self) -> Result<(), ApiError> {
        let metadata = match fs::symlink_metadata(&self.path) {
            Ok(metadata) => metadata,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(error) => return Err(failure(error)),
        };
        if (metadata.dev(), metadata.ino()) != self.inode
            || !metadata.is_file()
            || metadata.uid() != crate::sys::unix::uid()
            || metadata.mode() & 0o7777 != 0o600
            || metadata.nlink() != 1
        {
            return Err(failure("receipt changed during reconciliation"));
        }
        fs::remove_file(self.path).map_err(failure)
    }
}

#[cfg(test)]
mod tests;
