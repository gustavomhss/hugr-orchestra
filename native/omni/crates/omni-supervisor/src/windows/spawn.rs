//! Creating a root inside its own Job: `CreateProcessW` with one attribute list holding
//! `PROC_THREAD_ATTRIBUTE_JOB_LIST` (containment from the first instruction) and either `HANDLE_LIST`
//! (pipe root: it inherits exactly its stdio) or `PSEUDOCONSOLE` (terminal root: it inherits nothing).
//! Every handle the host transferred is closed on every path; a failure leaves nothing running.

use std::ffi::OsString;
use std::io;
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::os::windows::io::{FromRawHandle, HandleOrInvalid, OwnedHandle, RawHandle};
use std::path::{Path, PathBuf};
use std::time::Instant;

use omni_proto::{FailCode, Slot, Spawn};
use windows_sys::Win32::Foundation::{
    ERROR_ACCESS_DENIED, ERROR_BAD_EXE_FORMAT, ERROR_DIRECTORY, ERROR_EXE_MACHINE_TYPE_MISMATCH, ERROR_FILE_NOT_FOUND,
    ERROR_PATH_NOT_FOUND, GENERIC_READ, HANDLE,
};
use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, FILE_SHARE_READ, FILE_SHARE_WRITE, FILE_TYPE_PIPE, GetFileType, OPEN_EXISTING,
};
use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;

use super::create::create;
use super::{cmdline, job};
use crate::pty_windows::{self, ConPty, ConPtyEnds};

mod env;

use env::EnvMemo;

/// One unassigned Job and one fresh, non-inheritable NUL handle prepared after a reply.
#[derive(Default)]
pub(super) struct LaunchState {
    env: EnvMemo,
    spare_job: Option<OwnedHandle>,
    spare_null: Option<OwnedHandle>,
    refill_null: bool,
}

impl LaunchState {
    /// Prepare the next launch after the writer can send `Spawned`. Take each spare exactly once.
    /// If preparation failed, the next request opens the resource in its original place.
    pub(super) fn replenish(&mut self) {
        if self.spare_job.is_none() {
            self.spare_job = job::create().ok();
        }
        if std::mem::take(&mut self.refill_null) {
            self.spare_null = open_nul().ok();
        }
    }

    fn null_input(&mut self) -> io::Result<OwnedHandle> {
        let handle = self.spare_null.take().map_or_else(open_nul, Ok)?;
        self.refill_null = true;
        Ok(handle)
    }
}

/// A started root; dropping it before it is recorded ends it (KILL_ON_JOB_CLOSE).
pub(super) struct Root {
    pub pid: u32,
    pub process: OwnedHandle,
    pub job: OwnedHandle,
    pub pty: Option<(ConPty, ConPtyEnds)>,
}

/// Why nothing was started.
pub(super) struct Failure {
    pub code: FailCode,
    pub errno: i32,
    pub msg: String,
}

fn invalid(msg: impl Into<String>) -> Failure {
    Failure {
        code: FailCode::Invalid,
        errno: 0,
        msg: msg.into(),
    }
}

fn os_failure(what: &str, e: &io::Error) -> Failure {
    let code = match e.raw_os_error().and_then(|c| u32::try_from(c).ok()) {
        Some(ERROR_FILE_NOT_FOUND | ERROR_PATH_NOT_FOUND) => FailCode::NotFound,
        Some(ERROR_ACCESS_DENIED | ERROR_BAD_EXE_FORMAT | ERROR_EXE_MACHINE_TYPE_MISMATCH) => FailCode::NotExecutable,
        Some(ERROR_DIRECTORY) => FailCode::BadCwd,
        _ => FailCode::Io,
    };
    Failure {
        code,
        errno: e.raw_os_error().unwrap_or(0),
        msg: format!("{what}: {e}"),
    }
}

fn text(bytes: &[u8], what: &str) -> Result<Vec<u16>, Failure> {
    cmdline::wide(bytes).ok_or_else(|| bad_text(what))
}

fn bad_text(what: &str) -> Failure {
    invalid(format!("{what} is not valid WTF-8 or contains NUL"))
}

/// Starts `s`. `channel` is the host pipe, which a transferred handle may never be. `watch` sees the Job
/// before any process exists in it.
pub(super) fn spawn(
    s: &mut Spawn,
    channel: RawHandle,
    launch: &mut LaunchState,
    watch: impl FnOnce(&OwnedHandle) -> io::Result<()>,
) -> Result<Root, Failure> {
    let stdio = take_pipes(s, channel)?
        .map(|pipes| pipes.with_input(launch))
        .transpose()?;
    crate::phase::mark("stdio_done", s.req, 0);
    let program = text(&s.program, "program")?;
    let argv = s
        .argv
        .iter()
        .map(|a| text(a, "argument"))
        .collect::<Result<Vec<_>, _>>()?;
    let Some((argv0, args)) = argv.split_first() else {
        return Err(invalid("argv is empty"));
    };
    let program_path = PathBuf::from(OsString::from_wide(&program));
    if !program_path.is_absolute() {
        return Err(invalid(format!(
            "program {} is not an absolute path",
            program_path.display()
        )));
    }
    crate::phase::mark("sup_cwd", s.req, 0);
    let cwd = text(&s.cwd, "cwd")?;
    let cwd_path = PathBuf::from(OsString::from_wide(&cwd));
    match std::fs::metadata(&cwd_path) {
        Ok(m) if m.is_dir() => {}
        Ok(_) => {
            return Err(os_failure(
                &cwd_path.display().to_string(),
                &io::Error::from_raw_os_error(ERROR_DIRECTORY as i32),
            ));
        }
        Err(e) => {
            return Err(Failure {
                code: FailCode::BadCwd,
                ..os_failure(&cwd_path.display().to_string(), &e)
            });
        }
    }
    crate::phase::mark("sup_resolve", s.req, 0);
    let verbatim = match &s.verbatim {
        Some(tail) => Some(text(tail, "the verbatim command line")?),
        None => None,
    };
    let batch = is_batch(&program_path).map_err(|e| os_failure("program path", &e))?;
    // A verbatim line (amendment WP8b) goes to the named program as it is: never with arguments to quote, and never
    // to a batch file, which would need a `cmd.exe` the caller did not name.
    if verbatim.is_some() && batch {
        return Err(invalid(
            "a verbatim command line cannot start a batch file; name cmd.exe as the program",
        ));
    }
    if verbatim.is_some() && !args.is_empty() {
        return Err(invalid("a verbatim command line takes argv[0] alone"));
    }
    // A batch file never reaches CreateProcessW by name (it would start cmd.exe with our unescaped line):
    // it runs as `cmd.exe /c` with std's batch quoting, or is refused.
    let (app, line) = if batch {
        if !program_path.is_file() {
            let e = io::Error::from_raw_os_error(ERROR_FILE_NOT_FOUND as i32);
            return Err(os_failure(&program_path.display().to_string(), &e));
        }
        // cmd.exe cannot open a verbatim path: std's plain spelling, or a refusal.
        (
            cmd_exe().map_err(|e| os_failure("system directory", &e))?,
            cmdline::user_path(&program).and_then(|script| cmdline::bat(&script, args)),
        )
    } else {
        let line = match &verbatim {
            Some(tail) => cmdline::verbatim(argv0, tail),
            None => cmdline::exe(argv0, args),
        };
        (program, line)
    };
    let mut line = line.map_err(invalid)?;
    line.push(0);
    crate::phase::mark("sup_env", s.req, 0);
    let env = launch.env.get(&mut s.env)?;
    crate::phase::mark("job", s.req, 0);
    let job = launch
        .spare_job
        .take()
        .map_or_else(job::create, Ok)
        .map_err(|e| os_failure("job", &e))?;
    watch(&job).map_err(|e| os_failure("job completion port", &e))?;
    // A terminal root: the ConPTY path is laid out step by step in `pty_windows`; `create` below is its step 5.
    let pty = match s.pty {
        Some((cols, rows)) => Some(pty_windows::create(cols, rows).map_err(|e| match e.kind() {
            io::ErrorKind::InvalidInput => invalid(e.to_string()),
            _ => os_failure("terminal", &e),
        })?),
        None => None,
    };
    let pc = pty.as_ref().map(|(p, _)| p.handle());
    crate::phase::mark("attributes", s.req, 0);
    match create(&app, &mut line, env, &cwd, &job, stdio.as_ref(), pc) {
        Ok((pid, process)) => Ok(Root { pid, process, job, pty }),
        Err(e) => {
            if let Some((p, _)) = pty {
                p.close(Instant::now());
            }
            Err(os_failure("CreateProcessW", &e))
        }
    }
}

/// The child's standard handles: stdin (a pipe or `NUL` for reading), stdout, stderr (`None` = stdout).
pub(super) struct Stdio {
    pub stdin: OwnedHandle,
    pub stdout: OwnedHandle,
    pub stderr: Option<OwnedHandle>,
}

struct Pipes {
    stdin: Option<OwnedHandle>,
    stdout: OwnedHandle,
    stderr: Option<OwnedHandle>,
}

impl Pipes {
    fn with_input(self, launch: &mut LaunchState) -> Result<Stdio, Failure> {
        let stdin = match self.stdin {
            Some(pipe) => pipe,
            None => launch.null_input().map_err(|e| os_failure("NUL", &e))?,
        };
        Ok(Stdio {
            stdin,
            stdout: self.stdout,
            stderr: self.stderr,
        })
    }
}

/// Closes whatever `s` transferred, for a spawn refused before it starts.
pub(super) fn discard(s: &Spawn, channel: RawHandle) {
    drop(take_pipes(s, channel));
}

/// Takes ownership of each distinct transferred pipe exactly once (the host gave it to this process for this
/// spawn), then checks the slots. A repeated value, or a missing or extra handle, is refused, and every handle
/// taken is closed on that path. A value that is not a pipe, or is the channel, is not ours to close.
fn take_pipes(s: &Spawn, channel: RawHandle) -> Result<Option<Pipes>, Failure> {
    let mut i = 0;
    let [stdin, stdout, stderr] = s.handles.map(|v| {
        let first = !s.handles.iter().take(i).any(|&o| o == v);
        i += 1;
        let h = v as usize as RawHandle;
        // SAFETY: GetFileType only reads the handle's type; an invalid value gives FILE_TYPE_UNKNOWN.
        let pipe = v != 0 && first && h != channel && unsafe { GetFileType(h as HANDLE) } == FILE_TYPE_PIPE;
        // SAFETY: a pipe handle the host duplicated into this process for this spawn; owned from here on.
        pipe.then(|| unsafe { OwnedHandle::from_raw_handle(h) })
    });
    let given = s.handles.map(|v| v != 0);
    let unusable =
        given.iter().filter(|&&g| g).count() != [&stdin, &stdout, &stderr].iter().filter(|h| h.is_some()).count();
    let wanted = match s.pty {
        Some(_) => [false; 3],
        None => [s.stdin == Slot::Pipe, true, s.stderr == Slot::Pipe],
    };
    if unusable || given != wanted {
        return Err(invalid(format!("handles {:?} do not match the stdio slots", s.handles)));
    }
    let (Some(stdout), None) = (stdout, s.pty) else {
        return Ok(None);
    };
    Ok(Some(Pipes { stdin, stdout, stderr }))
}

/// The null device opened for reading: the child reads end of input at once (never a NULL handle).
fn open_nul() -> io::Result<OwnedHandle> {
    let name = [u16::from(b'N'), u16::from(b'U'), u16::from(b'L'), 0];
    // SAFETY: a NUL-terminated name, null attributes (not inheritable); checked for INVALID_HANDLE_VALUE.
    let h = unsafe {
        CreateFileW(
            name.as_ptr(),
            GENERIC_READ,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            std::ptr::null::<SECURITY_ATTRIBUTES>(),
            OPEN_EXISTING,
            0,
            std::ptr::null_mut(),
        )
    };
    // SAFETY: `h` is INVALID_HANDLE_VALUE or a fresh handle owned by nobody else.
    OwnedHandle::try_from(unsafe { HandleOrInvalid::from_raw_handle(h) }).map_err(|_| io::Error::last_os_error())
}

/// std's test: `.bat`/`.cmd`, case-insensitive, on the path as Windows will open it (`GetFullPathNameW`
/// drops trailing dots and spaces, so `x.bat.` is a batch file); verbatim paths are taken as written.
fn is_batch(program: &Path) -> io::Result<bool> {
    let full: Vec<u16> = std::path::absolute(program)?.as_os_str().encode_wide().collect();
    Ok(matches!(
        full.len().checked_sub(4).and_then(|i| full.get(i..)),
        Some([46, 98 | 66, 97 | 65, 116 | 84] | [46, 99 | 67, 109 | 77, 100 | 68])
    ))
}

/// `<system directory>\cmd.exe`, never resolved through PATH or ComSpec (as std).
fn cmd_exe() -> io::Result<Vec<u16>> {
    let mut buf = vec![0u16; 260];
    loop {
        let cap = u32::try_from(buf.len()).map_err(io::Error::other)?;
        // SAFETY: `buf` is writable for `cap` units.
        let n = unsafe { GetSystemDirectoryW(buf.as_mut_ptr(), cap) } as usize;
        if n == 0 {
            return Err(io::Error::last_os_error());
        }
        if n < buf.len() {
            buf.truncate(n);
            buf.extend("\\cmd.exe".encode_utf16().chain([0]));
            return Ok(buf);
        }
        buf.resize(n, 0);
    }
}
