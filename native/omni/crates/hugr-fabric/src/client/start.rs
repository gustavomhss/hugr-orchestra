//! Starting things: the supervisor generation (lazily, and again after a death), its binary, and one
//! tree (the `Spawn` request with its pipes).

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

use fabric_proto::{FailCode, Msg, Slot};

use super::channel::{Answer, Gen, Want};
use super::{HostStdio, Pipe, Spawned, Tree, lock, millis, sys};
use crate::error::{Error, ErrorCode};
use crate::spawn::{Mode, Spec};
use crate::types::Stdin;

#[cfg(unix)]
pub(super) const EXE: &str = "hugr-fabric-supervisor";
#[cfg(windows)]
pub(super) const EXE: &str = "hugr-fabric-supervisor.exe";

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

/// One `Spawn` round trip on `sup`: creates the pipes, hands the child's ends over, and returns the
/// host's ends with the tree (rolled back if the host cannot take its terminal ends).
pub(super) fn spawn_on(sup: &Arc<Gen>, spec: Spec) -> Result<Spawned, Error> {
    spawn_tracking(sup, spec, None)
}

pub(super) fn spawn_tracking(
    sup: &Arc<Gen>,
    spec: Spec,
    failure: Option<&mut super::SpawnFailure>,
) -> Result<Spawned, Error> {
    spawn_linked(sup, spec, failure, super::Link::default())
}

pub(super) fn spawn_linked(
    sup: &Arc<Gen>,
    spec: Spec,
    mut failure: Option<&mut super::SpawnFailure>,
    link: super::Link,
) -> Result<Spawned, Error> {
    use super::SpawnFailure;
    sup.home()?;
    let pty = match spec.mode {
        Mode::Pty(size) => Some((size.cols, size.rows)),
        Mode::Pipe => None,
    };
    let piped = pty.is_none() && (spec.stdin == Stdin::Pipe || link.input.is_some());
    let merged = pty.is_none() && spec.merge_stderr;
    let (host, handles, fds) = match pty {
        Some(_) => ([None, None, None], [0; 3], Vec::new()),
        None => {
            let created = pipes(piped, merged, link);
            let (host, child) = created.map_err(|e| Error::host_ends("cannot create the child's pipes", &e))?;
            let given = sup.chan().hand_over(child);
            let (handles, fds) = given.map_err(|e| Error::host_ends("cannot pass the pipes to the supervisor", &e))?;
            (host, handles, fds)
        }
    };
    let program = spec.program;
    let frame = |req| {
        // Transfer the prepared OS strings as raw Unix bytes or Windows WTF-8.
        Msg::Spawn(fabric_proto::Spawn {
            req,
            program: program.as_os_str().as_encoded_bytes().to_vec(),
            argv: spec.argv.into_iter().map(OsString::into_encoded_bytes).collect(),
            env: spec
                .env
                .into_iter()
                .map(|(name, value)| (name.into_encoded_bytes(), value.into_encoded_bytes()))
                .collect(),
            cwd: spec.cwd.into_os_string().into_encoded_bytes(),
            pty,
            stdin: if piped { Slot::Pipe } else { Slot::Null },
            stderr: if merged { Slot::Merge } else { Slot::Pipe },
            grace_ms: millis(spec.grace),
            handles,
            verbatim: spec.verbatim.map(OsString::into_encoded_bytes),
        })
    };
    if let Some(track) = failure.as_deref_mut() {
        *track = SpawnFailure::Unknown;
    }
    let answer = sup
        .call(Want::Spawn { pty: pty.is_some() }, 0, frame, fds)
        .inspect_err(|_| {
            // An error with the generation alive means nothing was sent (too big, admission): take the ends back.
            if sup.alive() {
                sup.chan().reclaim(handles);
                if let Some(track) = failure.as_deref_mut() {
                    *track = SpawnFailure::NotSent;
                }
            }
        });
    let (id, pid, ends, life) = match answer? {
        Answer::Spawned { id, pid, ends, life } => (id, pid, ends, life),
        Answer::Failed { code, errno, msg } => {
            if let Some(track) = failure {
                *track = SpawnFailure::Rejected;
            }
            return Err(failed(code, errno, &msg, &program.to_string_lossy()));
        }
        _ => {
            return Err(Error::supervisor_refused(
                "Spawn",
                &program.to_string_lossy(),
                "it sent an unexpected reply",
            ));
        }
    };
    if failure.is_some() {
        life.send_modify(|state| state.managed = true);
    }
    let tree = Tree::new(sup.clone(), id, life, cfg!(unix) && pty.is_some());
    let stdio = match (ends, host) {
        (Some(ends), _) => sup.chan().pty(ends),
        (None, [stdin, Some(stdout), stderr]) => Ok(HostStdio::Pipes { stdin, stdout, stderr }),
        (None, _) => Err(std::io::Error::other("the supervisor sent no terminal ends")),
    };
    match stdio {
        Ok(stdio) => Ok(Spawned { tree, pid, stdio }),
        Err(e) => {
            // A managed caller must retain the registration until a receipt or explicit channel loss.
            if let Some(track) = failure {
                *track = SpawnFailure::Assembly(Box::new(tree));
            } else {
                tree.stop_detached(Duration::ZERO);
            }
            Err(Error::host_ends(
                "cannot take the terminal ends of the started program",
                &e,
            ))
        }
    }
}

/// The host's and the child's ends, in stdin, stdout, stderr order (stdout is always a pipe).
type Ends3 = [Option<Pipe>; 3];

fn pipes(piped: bool, merged: bool, link: super::Link) -> std::io::Result<(Ends3, Ends3)> {
    let (in_host, in_child) = match link.input {
        Some(input) => (None, Some(input)),
        None if piped => sys::pipe().map(|(r, w)| (Some(w), Some(r)))?,
        None => (None, None),
    };
    // When stdout goes directly to the next stage, only the diagnostic has a host reader.
    // The managed pump labels that single host channel Stderr.
    if let Some(output) = link.output {
        let (err_host, err_child) = sys::pipe()?;
        return Ok((
            [in_host, Some(err_host), None],
            [in_child, Some(output), Some(err_child)],
        ));
    }
    let (out_r, out_w) = sys::pipe()?;
    let (err_host, err_child) = match merged {
        true => (None, None),
        false => sys::pipe().map(|(r, w)| (Some(r), Some(w)))?,
    };
    Ok(([in_host, Some(out_r), err_host], [in_child, Some(out_w), err_child]))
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
        std::env::var_os("HUGR_FABRIC_SUPERVISOR"),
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
