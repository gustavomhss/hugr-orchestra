//! Program resolution against the child's final PATH (+ PATHEXT on Windows) (C-SPAWN-01, C-SPAWN-03). W03.

use std::cell::LazyCell;
use std::ffi::{OsStr, OsString};
use std::io;
use std::path::{Path, PathBuf};

use super::path::{self, Kind};
use super::{HOST, Os, env};
use crate::error::Error;

/// PATHEXT when the child's environment has none (or an empty one): the extensions that start without a shell.
const DEFAULT_PATHEXT: &str = ".COM;.EXE;.BAT;.CMD";

/// What an existing path holds, as far as starting a program goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Entry {
    Dir,
    /// `executable`: the effective user may execute it (always `true` on Windows, where the extension decides).
    File {
        executable: bool,
    },
}

/// Absolute path of the program to execute. Never executes anything.
pub(super) fn program(program: &OsStr, env: &[(OsString, OsString)], cwd: &Path) -> Result<PathBuf, Error> {
    find(program, env, cwd, HOST, probe)
}

/// The rule behind `program`, with the OS rules and the file system (`probe`) as inputs. `cwd` is absolute.
///
/// A `program` with a separator is one path, made absolute against `cwd` (a Windows drive-relative one is
/// refused). A bare name is looked up in the directories of the child's PATH, in order; a relative directory
/// resolves against `cwd`; an empty or drive-relative one is skipped (no implicit current directory). On Windows a
/// name is tried as written only if it has an extension, then with each PATHEXT extension, so `npm` finds
/// `npm.cmd` and never the extensionless script beside it.
///
/// Like `execvp`: a candidate that is missing (or under a non-directory) is passed over; one that exists but
/// cannot run, or cannot be accessed, is skipped and is the `NotExecutable` answer when nothing runs; any other
/// file-system error ends the lookup with `Io`.
pub(super) fn find(
    program: &OsStr,
    env: &[(OsString, OsString)],
    cwd: &Path,
    os: Os,
    probe: impl Fn(&Path) -> io::Result<Entry>,
) -> Result<PathBuf, Error> {
    let exts = LazyCell::new(|| extensions(env, os));
    let mut skipped = None;
    let mut runnable = |candidate: &Path| -> Result<bool, Error> {
        let refusal: fn(&OsStr, &Path) -> Error = match probe(candidate) {
            Err(err) if matches!(err.kind(), io::ErrorKind::NotFound | io::ErrorKind::NotADirectory) => {
                return Ok(false);
            }
            Err(err) if err.kind() == io::ErrorKind::PermissionDenied => Error::access_denied,
            Err(err) => return Err(Error::lookup_failed(program, candidate, &err)),
            Ok(Entry::Dir) => Error::is_directory,
            Ok(Entry::File { executable }) => match os {
                Os::Unix if executable => return Ok(true),
                Os::Unix => Error::no_execute_permission,
                Os::Windows if startable(candidate) => return Ok(true),
                Os::Windows => Error::not_startable,
            },
        };
        skipped.get_or_insert_with(|| (candidate.to_path_buf(), refusal));
        Ok(false)
    };

    // Move a successful base straight into the launch spec. Only allocate suffixes after a miss.
    let mut search = |base: &mut PathBuf| -> Result<bool, Error> {
        if (os == Os::Unix || path::extension(base.as_os_str()).is_some()) && runnable(base)? {
            return Ok(true);
        }
        for ext in exts.iter() {
            let mut name = base.as_os_str().to_os_string();
            name.push(ext);
            let candidate = PathBuf::from(name);
            if runnable(&candidate)? {
                *base = candidate;
                return Ok(true);
            }
        }
        Ok(false)
    };

    let kind = path::kind(program, os);
    if kind != Kind::Relative || path::has_separator(program, os) {
        let mut base = path::join(cwd, program, os).ok_or_else(|| Error::drive_relative_command(program))?;
        if search(&mut base)? {
            return Ok(base);
        }
        return Err(match skipped {
            Some((candidate, refusal)) => refusal(program, &candidate),
            None => Error::no_such_program(program, &base, &exts),
        });
    }

    let path = env::get(env, "PATH", os).ok_or_else(|| Error::no_path(program, None))?;
    let mut empty = true;
    for mut base in path::split_path(path, os)
        .iter()
        .filter_map(|dir| path::join(cwd, dir.as_os_str(), os))
        .filter_map(|dir| path::join(&dir, program, os))
    {
        empty = false;
        if search(&mut base)? {
            return Ok(base);
        }
    }
    Err(match skipped {
        Some((candidate, refusal)) => refusal(program, &candidate),
        None if empty => Error::no_path(program, Some(path)),
        None => Error::not_on_path(program, path, &exts),
    })
}

/// What the file system says about `path` (symlinks followed).
fn probe(path: &Path) -> io::Result<Entry> {
    if super::sys::is_dir(path)? {
        return Ok(Entry::Dir);
    }
    Ok(Entry::File {
        executable: executable(path)?,
    })
}

/// The kernel's effective-access rule, not the mode bits: an owner without `u+x` cannot run a `0645` file.
#[cfg(unix)]
fn executable(path: &Path) -> io::Result<bool> {
    super::sys::can_execute(path)
}

#[cfg(windows)]
fn executable(_: &Path) -> io::Result<bool> {
    Ok(true)
}

/// Windows: the child's PATHEXT, lower-cased (as files are usually named). Elsewhere: none.
fn extensions(env: &[(OsString, OsString)], os: Os) -> Vec<String> {
    if os == Os::Unix {
        return Vec::new();
    }
    let parse = |list: &str| -> Vec<String> {
        list.split(';')
            .filter(|ext| !ext.is_empty())
            .map(str::to_ascii_lowercase)
            .collect()
    };
    let exts = env::get(env, "PATHEXT", os).map_or_else(Vec::new, |v| parse(&v.to_string_lossy()));
    if exts.is_empty() { parse(DEFAULT_PATHEXT) } else { exts }
}

/// Windows starts these without a shell (`.bat`/`.cmd` through `cmd.exe`, C-SPAWN-02); anything else is refused.
fn startable(path: &Path) -> bool {
    path::extension(path.as_os_str()).is_some_and(|ext| {
        [b"exe", b"com", b"bat", b"cmd"]
            .iter()
            .any(|s| ext.eq_ignore_ascii_case(*s))
    })
}
