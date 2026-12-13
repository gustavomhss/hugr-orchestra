//! Starting things: the supervisor generation (lazily, and again after a death), its binary, and one
//! tree (the `Spawn` request with its pipes).

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

use omni_proto::FailCode;

use super::channel::Gen;
use super::{lock, sys};
use crate::error::{Error, ErrorCode};

mod connect;
pub(crate) use connect::attach;
pub(super) use connect::spawn_on;
#[cfg(windows)]
pub(super) use connect::spawn_recycling;
#[cfg(test)]
pub(super) use connect::spawn_with;

#[cfg(unix)]
pub(super) const EXE: &str = "hugr-omni-supervisor";
#[cfg(windows)]
pub(super) const EXE: &str = "hugr-omni-supervisor.exe";

/// Holds the current generation and runs at most one start at a time (R2). Callers that arrive while a
/// start is running wait for it (at most `wait`) and share its outcome, success or failure; a later
/// caller after a failure starts a fresh attempt.
pub(super) struct Registry {
    wait: Duration,
    st: Mutex<Reg>,
}

struct Reg {
    num: u64,
    live: Option<Arc<Gen>>,
    starting: Option<Arc<Attempt>>,
}

/// One start in progress; `done` is its outcome (a failure as its message).
#[derive(Default)]
struct Attempt {
    done: Mutex<Option<Result<Arc<Gen>, String>>>,
    cv: Condvar,
}

impl Registry {
    pub(super) const fn new(wait: Duration) -> Registry {
        let reg = Reg {
            num: 0,
            live: None,
            starting: None,
        };
        Registry {
            wait,
            st: Mutex::new(reg),
        }
    }

    /// Whether a supervisor was ever started (or is starting) in this process.
    pub(super) fn started(&self) -> bool {
        lock(&self.st).num > 0
    }

    /// A package hint is accepted only before the first start, serialized against `get` choosing that start.
    pub(super) fn package_default(&self, path: PathBuf) -> Result<(), Error> {
        let reg = lock(&self.st);
        package_default_in(&PACKAGE_DEFAULT, path, reg.num > 0)
    }

    /// The live generation, or a new one from `open(number)`. `open` runs without the lock held.
    pub(super) fn get(&self, open: impl FnOnce(u64) -> Result<Arc<Gen>, Error>) -> Result<Arc<Gen>, Error> {
        let (num, attempt) = {
            let mut reg = lock(&self.st);
            if let Some(sup) = reg.live.as_ref().filter(|g| g.alive()) {
                return Ok(sup.clone());
            }
            if let Some(running) = &reg.starting {
                let running = running.clone();
                drop(reg);
                return running.join(self.wait);
            }
            reg.num += 1;
            let attempt = Arc::new(Attempt::default());
            reg.starting = Some(attempt.clone());
            (reg.num, attempt)
        };
        let outcome = open(num);
        {
            let mut reg = lock(&self.st);
            reg.starting = None;
            if let Ok(sup) = &outcome {
                reg.live = Some(sup.clone());
            }
        }
        *lock(&attempt.done) = Some(outcome.as_ref().map(Arc::clone).map_err(ToString::to_string));
        attempt.cv.notify_all();
        outcome
    }
}

impl Attempt {
    fn join(&self, wait: Duration) -> Result<Arc<Gen>, Error> {
        let done = lock(&self.done);
        let (done, _) = self
            .cv
            .wait_timeout_while(done, wait, |d| d.is_none())
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        match done.as_ref() {
            Some(Ok(sup)) => Ok(sup.clone()),
            Some(Err(first)) => Err(Error::supervisor_start_shared(first)),
            None => Err(Error::supervisor_start_timed_out(wait)),
        }
    }
}

/// The error for a `SpawnFailed` reply about `program`.
pub(super) fn failed(code: FailCode, errno: i32, msg: &str, program: &str) -> Error {
    let code = match code {
        FailCode::NotFound => ErrorCode::NotFound,
        FailCode::NotExecutable => ErrorCode::NotExecutable,
        FailCode::BadCwd => ErrorCode::InvalidCwd,
        FailCode::Invalid => ErrorCode::InvalidArgument,
        FailCode::Io => ErrorCode::Io,
    };
    Error::spawn_refused(code, program, msg, errno)
}

/// The supervisor a binding configured (`binding::supervisor`, WP-H): it wins over every other place.
static CONFIGURED: Mutex<Option<PathBuf>> = Mutex::new(None);
/// The first installed-package hint. It never overwrites explicit configuration or the environment.
static PACKAGE_DEFAULT: Mutex<Option<PathBuf>> = Mutex::new(None);

/// `Registry::package_default` on a test's slot. A later environment cannot change the initial package choice.
pub(super) fn package_default_in(slot: &Mutex<Option<PathBuf>>, path: PathBuf, started: bool) -> Result<(), Error> {
    if path.as_os_str().is_empty() {
        return Err(Error::supervisor_path_empty());
    }
    let mut set = lock(slot);
    if !started && set.is_none() {
        *set = Some(path);
    }
    Ok(())
}

/// Sets the configured supervisor. Refused once a supervisor was started with another one.
pub(super) fn configure(path: PathBuf, started: bool) -> Result<(), Error> {
    configure_in(&CONFIGURED, path, started)
}

/// `configure` on `slot` (a test's own, never the process's).
pub(super) fn configure_in(slot: &Mutex<Option<PathBuf>>, path: PathBuf, started: bool) -> Result<(), Error> {
    if path.as_os_str().is_empty() {
        return Err(Error::supervisor_path_empty());
    }
    let mut set = lock(slot);
    if set.as_ref() == Some(&path) {
        return Ok(());
    }
    if started {
        return Err(Error::supervisor_configured_late(&path));
    }
    *set = Some(path);
    Ok(())
}

/// Explicit configuration, the C environment, the installed package hint, then the trusted module (H2) and the
/// current executable's original and canonical directories (H3).
pub(super) fn locate() -> Result<PathBuf, Error> {
    if let Some(path) = preferred(
        lock(&CONFIGURED).clone(),
        std::env::var_os("HUGR_OMNI_SUPERVISOR"),
        lock(&PACKAGE_DEFAULT).clone(),
    ) {
        return Ok(path);
    }
    let module = sys::module_dir().filter(|dir| trusted(dir));
    let [raw, real] = exe_dirs(std::env::current_exe().ok());
    pick(None, &[module, raw, real])
}

pub(super) fn preferred(
    configured: Option<PathBuf>,
    env: Option<OsString>,
    package: Option<PathBuf>,
) -> Option<PathBuf> {
    configured
        .or_else(|| env.filter(|value| !value.is_empty()).map(PathBuf::from))
        .or(package)
}

/// The directory of `exe`, and the directory of its canonical path when that differs (a symlink, H3).
pub(super) fn exe_dirs(exe: Option<PathBuf>) -> [Option<PathBuf>; 2] {
    let dir = |p: &Path| p.parent().map(Path::to_path_buf);
    let Some(exe) = exe else {
        return [None, None];
    };
    let raw = dir(&exe);
    let real = std::fs::canonicalize(&exe)
        .ok()
        .and_then(|p| dir(&p))
        .filter(|d| Some(d) != raw.as_ref());
    [raw, real]
}

/// H2: a module directory anybody else could write to (an addon extracted to a shared `/tmp`) must not supply the
/// supervisor. Trusted: the directory, and the supervisor in it if present, belong to this user or to root and are
/// writable by neither group nor others. Root counts as an owner because a system-wide install (`sudo npm i -g`) is
/// owned by root, and only root could plant a binary there.
#[cfg(unix)]
pub(super) fn trusted(dir: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    // SAFETY: geteuid has no preconditions and cannot fail.
    let me = unsafe { libc::geteuid() };
    let safe = |p: &Path| match std::fs::metadata(p) {
        Ok(m) => (m.uid() == me || m.uid() == 0) && m.mode() & 0o022 == 0,
        Err(e) => e.kind() == std::io::ErrorKind::NotFound && p != dir,
    };
    safe(dir) && safe(&dir.join(EXE))
}

/// H2 on Windows: do not infer a supervisor from an arbitrary native module directory without an ACL check.
/// The binding supplies a low-priority hint for its installed platform package's supervisor. Configured paths, the
/// environment and executable directories remain available; an extracted addon alone grants no sibling trust.
#[cfg(windows)]
pub(super) fn trusted(_dir: &Path) -> bool {
    false
}

pub(super) fn pick(env: Option<OsString>, dirs: &[Option<PathBuf>]) -> Result<PathBuf, Error> {
    if let Some(path) = env.filter(|p| !p.is_empty()) {
        return Ok(PathBuf::from(path));
    }
    let tried: Vec<PathBuf> = dirs.iter().flatten().map(|d| d.join(EXE)).collect();
    match tried.iter().find(|p| p.is_file()) {
        Some(found) => Ok(found.clone()),
        None => Err(Error::supervisor_not_found(&tried)),
    }
}
