//! Private, bounded read-only acquisition for Orchestra's captured Git history.

use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::time::Instant;

#[cfg(windows)]
use super::quarantine_windows::history::{Directory, stamp};
use crate::CancellationToken;
#[cfg(unix)]
mod unix;
#[cfg(unix)]
use unix::{Directory, stamp};

const FILES: usize = 16_384;
const BYTES: u64 = 256 * 1024 * 1024;
const METADATA: u64 = 1024 * 1024;

pub(super) type Result<T> = std::result::Result<T, Error>;

#[derive(Clone, Copy)]
pub(super) enum Error {
    Repository,
    Layout,
    GitDirectory,
    ObjectDirectory,
    ObjectFile,
    Limit,
    Overlay,
    Include,
    Metadata,
    Encoding,
    Changed,
    Deadline,
}

impl Error {
    fn reason(self) -> &'static str {
        match self {
            Self::Repository => "repository-unavailable",
            Self::Layout => "object-layout-refused",
            Self::GitDirectory => "git-directory-refused",
            Self::ObjectDirectory => "object-directory-refused",
            Self::ObjectFile => "object-file-refused",
            Self::Limit => "object-store-limit",
            Self::Overlay => "graph-overlay-refused",
            Self::Include => "config-include-refused",
            Self::Metadata => "metadata-refused",
            Self::Encoding => "unsupported-encoding",
            Self::Changed => "object-changed",
            Self::Deadline => "deadline",
        }
    }
}

#[derive(PartialEq, Eq)]
pub(super) enum Kind {
    Missing,
    Directory,
    File,
    Other,
}

/// Projects only the authorized repository's Git objects into a host-owned scratch directory.
/// Returns a fixed refusal reason, or no value after the projection is completely staged.
pub fn project(
    repository: &Path,
    destination: &Path,
    sha256: bool,
    deadline: Instant,
    cancel: &CancellationToken,
) -> Option<&'static str> {
    Budget {
        deadline,
        cancel,
        files: 0,
        bytes: 0,
    }
    .project(repository, destination, sha256)
    .err()
    .map(Error::reason)
}

struct Budget<'a> {
    deadline: Instant,
    cancel: &'a CancellationToken,
    files: usize,
    bytes: u64,
}

impl Budget<'_> {
    fn active(&self) -> Result<()> {
        if Instant::now() >= self.deadline || self.cancel.is_cancelled() {
            return Err(Error::Deadline);
        }
        Ok(())
    }

    fn project(&mut self, repository: &Path, destination: &Path, sha256: bool) -> Result<()> {
        self.active()?;
        // All Git metadata and object leaves below the caller's resolved workspace use pinned parents.
        let root = Directory::at(repository).map_err(|_| Error::GitDirectory)?;
        let location = match root.kind(".git").map_err(|_| Error::GitDirectory)? {
            Kind::Directory => None,
            Kind::File => {
                let marker = self.metadata(&root, ".git")?;
                let name = marker
                    .trim_end_matches(['\r', '\n'])
                    .strip_prefix("gitdir: ")
                    .ok_or(Error::GitDirectory)?;
                if name.is_empty() || name.contains(['\r', '\n']) {
                    return Err(Error::GitDirectory);
                }
                Some(resolve(repository, name)?)
            }
            _ => return Err(Error::GitDirectory),
        };
        let admin = match &location {
            Some(path) => Directory::at(path),
            None => root.directory(".git"),
        }
        .map_err(|_| Error::GitDirectory)?;
        let common = if admin.kind("commondir").map_err(|_| Error::Metadata)? == Kind::Missing {
            None
        } else {
            let marker = self.metadata(&admin, "commondir")?;
            let admin_path = location.unwrap_or_else(|| repository.join(".git"));
            Some(Directory::at(&resolve(&admin_path, marker.trim())?).map_err(|_| Error::GitDirectory)?)
        };
        let common_dir = common.as_ref().unwrap_or(&admin);
        let objects = common_dir.directory("objects").map_err(|_| Error::ObjectDirectory)?;
        self.validate_graph(common_dir, Some(&objects))?;
        if common.is_some() {
            self.validate_graph(&admin, None)?;
        }

        self.active()?;
        fs::create_dir_all(destination.join("objects/pack")).map_err(|_| Error::Repository)?;
        fs::create_dir(destination.join("refs")).map_err(|_| Error::Repository)?;
        self.write_new(&destination.join("HEAD"), b"ref: refs/heads/history\n")?;
        self.write_new(
            &destination.join("config"),
            if sha256 {
                b"[core]\nrepositoryformatversion = 1\nbare = true\n[extensions]\nobjectFormat = sha256\n"
            } else {
                b"[core]\nrepositoryformatversion = 0\nbare = true\n"
            },
        )?;

        let folders = self.names(&objects, 258)?;
        let mut buffer = vec![0; 64 * 1024];
        let width = if sha256 { 62 } else { 38 };
        for folder in folders {
            self.active()?;
            if folder == "info" {
                continue;
            }
            let pack = folder == "pack";
            if !pack && !hex(&folder, 2) {
                return Err(Error::Layout);
            }
            let directory = objects.directory(&folder).map_err(|_| Error::ObjectDirectory)?;
            let output = destination.join("objects").join(&folder);
            fs::create_dir_all(&output).map_err(|_| Error::Repository)?;
            for name in self.names(&directory, FILES - self.files)? {
                self.files += 1;
                if pack {
                    let (object, extension) = name
                        .strip_prefix("pack-")
                        .and_then(|name| name.split_once('.'))
                        .ok_or(Error::ObjectFile)?;
                    if extension == "keep" && !object.is_empty() && hex(object, object.len()) {
                        continue;
                    }
                    if !(hex(object, 40) || hex(object, 64)) || !matches!(extension, "pack" | "idx" | "rev" | "bitmap")
                    {
                        return Err(Error::ObjectFile);
                    }
                } else if !hex(&name, width) {
                    return Err(Error::ObjectFile);
                }
                self.copy_object(&directory, &name, &output, &mut buffer)?;
            }
        }
        self.active()
    }

    fn validate_graph(&self, admin: &Directory, objects: Option<&Directory>) -> Result<()> {
        for overlay in ["shallow", "config.worktree"] {
            self.require_absent(admin, overlay)?;
        }
        if let Some(info) = self.optional_directory(admin, "info")? {
            self.require_absent(&info, "grafts")?;
        }
        if let Some(info) = match objects {
            Some(objects) => self.optional_directory(objects, "info")?,
            None => match self.optional_directory(admin, "objects")? {
                Some(objects) => self.optional_directory(&objects, "info")?,
                None => None,
            },
        } {
            self.require_absent(&info, "alternates")?;
            self.require_absent(&info, "http-alternates")?;
        }
        if admin.kind("config").map_err(|_| Error::Metadata)? != Kind::Missing {
            let config = self.metadata(admin, "config")?;
            if config.lines().any(|line| {
                line.trim_start().strip_prefix('[').is_some_and(|section| {
                    let name = section
                        .trim_start()
                        .split(|ch: char| !(ch.is_ascii_alphanumeric() || ch == '_'))
                        .next();
                    name.is_some_and(|name| {
                        name.eq_ignore_ascii_case("include") || name.eq_ignore_ascii_case("includeif")
                    })
                })
            }) {
                return Err(Error::Include);
            }
        }
        Ok(())
    }

    fn optional_directory(&self, parent: &Directory, name: &str) -> Result<Option<Directory>> {
        self.active()?;
        match parent.directory(name) {
            Ok(directory) => Ok(Some(directory)),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(_) => Err(Error::Overlay),
        }
    }

    fn require_absent(&self, parent: &Directory, name: &str) -> Result<()> {
        self.active()?;
        if parent.kind(name).map_err(|_| Error::Overlay)? != Kind::Missing {
            return Err(Error::Overlay);
        }
        Ok(())
    }

    fn metadata(&self, parent: &Directory, name: &str) -> Result<String> {
        self.active()?;
        let mut file = parent.file(name).map_err(|_| Error::Metadata)?;
        let before = stamp(&file).map_err(|_| Error::Metadata)?;
        if before.0 > METADATA {
            return Err(Error::Metadata);
        }
        let mut bytes = vec![0; before.0 as usize];
        file.read_exact(&mut bytes).map_err(|_| Error::Metadata)?;
        if stamp(&file).map_err(|_| Error::Metadata)? != before {
            return Err(Error::Metadata);
        }
        self.active()?;
        String::from_utf8(bytes).map_err(|_| Error::Encoding)
    }

    fn names(&self, directory: &Directory, limit: usize) -> Result<Vec<String>> {
        let mut names = Vec::new();
        directory.each(|name| {
            self.active()?;
            if names.len() == limit {
                return Err(Error::Limit);
            }
            // Git object layouts only need short ASCII names. Bound retained memory independently of the filesystem.
            if name.len() > 255 || !name.is_ascii() {
                return Err(Error::Layout);
            }
            names.push(name.to_owned());
            Ok(())
        })?;
        Ok(names)
    }

    fn copy_object(&mut self, directory: &Directory, name: &str, output: &Path, buffer: &mut [u8]) -> Result<()> {
        self.active()?;
        let mut source = directory.file(name).map_err(|_| Error::ObjectFile)?;
        let before = stamp(&source).map_err(|_| Error::ObjectFile)?;
        if before.0 > BYTES - self.bytes {
            return Err(Error::Limit);
        }
        self.bytes += before.0;
        let mut target = File::create_new(output.join(name)).map_err(|_| Error::Repository)?;
        let mut remaining = before.0;
        while remaining > 0 {
            self.active()?;
            let maximum = remaining.min(buffer.len() as u64) as usize;
            let count = source.read(&mut buffer[..maximum]).map_err(|_| Error::Changed)?;
            if count == 0 {
                return Err(Error::Changed);
            }
            target.write_all(&buffer[..count]).map_err(|_| Error::Repository)?;
            remaining -= count as u64;
        }
        if stamp(&source).map_err(|_| Error::Changed)? != before {
            return Err(Error::Changed);
        }
        let mut permissions = target.metadata().map_err(|_| Error::Repository)?.permissions();
        permissions.set_readonly(true);
        target.set_permissions(permissions).map_err(|_| Error::Repository)?;
        self.active()
    }

    fn write_new(&self, path: &Path, bytes: &[u8]) -> Result<()> {
        self.active()?;
        File::create_new(path)
            .and_then(|mut file| file.write_all(bytes))
            .map_err(|_| Error::Repository)
    }
}

fn hex(name: &str, width: usize) -> bool {
    name.len() == width
        && name
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

fn resolve(base: &Path, name: &str) -> Result<PathBuf> {
    if name.is_empty() || name.contains('\0') {
        return Err(Error::GitDirectory);
    }
    let joined = base.join(name);
    let mut resolved = PathBuf::new();
    for part in joined.components() {
        if part == Component::ParentDir {
            if !resolved.pop() {
                return Err(Error::GitDirectory);
            }
        } else {
            resolved.push(part);
        }
    }
    if !resolved.is_absolute() {
        return Err(Error::GitDirectory);
    }
    Ok(resolved)
}
