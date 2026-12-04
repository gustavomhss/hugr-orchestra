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
    env_memo: &mut EnvMemo,
    watch: impl FnOnce(&OwnedHandle) -> io::Result<()>,
) -> Result<Root, Failure> {
    let stdio = take_stdio(s, channel)?;
    crate::win_pid_trace::mark("sup_stdio_done", s.req, 0);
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
    let cwd = text(&s.cwd, "cwd")?;
    let cwd_path = PathBuf::from(OsString::from_wide(&cwd));
    crate::win_pid_trace::mark("sup_cwd_begin", s.req, 0);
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
    crate::win_pid_trace::mark("sup_cwd_end", s.req, 0);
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
    crate::win_pid_trace::mark("sup_env_begin", s.req, 0);
    let env = env_memo.get(&mut s.env)?;
    crate::win_pid_trace::mark("sup_job_begin", s.req, 0);
    let job = job::create().map_err(|e| os_failure("job", &e))?;
    watch(&job).map_err(|e| os_failure("job completion port", &e))?;
    crate::win_pid_trace::mark("sup_job_end", s.req, 0);
    // A terminal root: the ConPTY path is laid out step by step in `pty_windows`; `create` below is its step 5.
    let pty = match s.pty {
        Some((cols, rows)) => Some(pty_windows::create(cols, rows).map_err(|e| match e.kind() {
            io::ErrorKind::InvalidInput => invalid(e.to_string()),
            _ => os_failure("terminal", &e),
        })?),
        None => None,
    };
    let pc = pty.as_ref().map(|(p, _)| p.handle());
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

/// Closes whatever `s` transferred, for a spawn refused before it starts.
pub(super) fn discard(s: &Spawn, channel: RawHandle) {
    drop(take_stdio(s, channel));
}

/// Takes ownership of each distinct transferred pipe exactly once (the host gave it to this process for this
/// spawn), then checks the slots. A repeated value, or a missing or extra handle, is refused, and every handle
/// taken is closed on that path. A value that is not a pipe, or is the channel, is not ours to close.
fn take_stdio(s: &Spawn, channel: RawHandle) -> Result<Option<Stdio>, Failure> {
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
    let stdin = match stdin {
        Some(pipe) => pipe,
        None => open_nul().map_err(|e| os_failure("NUL", &e))?,
    };
    Ok(Some(Stdio { stdin, stdout, stderr }))
}

/// The null device opened for reading: the child reads end of input at once (never a NULL handle).
fn open_nul() -> io::Result<OwnedHandle> {
    let name: Vec<u16> = "NUL".encode_utf16().chain([0]).collect();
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

/// The supervisor's last validated environment, whose key is bounded by the incoming frame limit.
#[derive(Default)]
pub(super) struct EnvMemo {
    pairs: Vec<(Vec<u8>, Vec<u8>)>,
    block: Vec<u16>,
}

impl EnvMemo {
    fn get(&mut self, pairs: &mut Vec<(Vec<u8>, Vec<u8>)>) -> Result<&[u16], Failure> {
        // Every valid block includes its terminators, even for an empty environment.
        if self.block.is_empty() || self.pairs.as_slice() != pairs.as_slice() {
            self.clear();
            self.block = env_block(pairs)?;
            self.pairs = std::mem::take(pairs);
        }
        Ok(&self.block)
    }

    pub(super) fn clear(&mut self) {
        *self = Self::default();
    }
}

/// `KEY=VALUE\0...\0`, sorted by name ignoring ASCII case (the order Windows documents for the block).
fn env_block(env: &[(Vec<u8>, Vec<u8>)]) -> Result<Vec<u16>, Failure> {
    struct Entry {
        start: usize,
        name_end: usize,
        end: usize,
    }

    // UTF-16 uses no more code units than the input uses bytes, plus '=' and NUL for each record.
    let capacity = env.iter().fold(2usize, |size, (name, value)| {
        size.saturating_add(name.len()).saturating_add(value.len()).saturating_add(2)
    });
    let mut block = Vec::with_capacity(capacity);
    let mut entries = Vec::with_capacity(env.len());
    for (name, value) in env {
        let start = block.len();
        cmdline::append_wide(name, &mut block).ok_or_else(|| bad_text("environment name"))?;
        let name_end = block.len();
        let key = &block[start..name_end];
        // A leading `=` is legal (the hidden per-drive `=C:` variables); one anywhere else is not.
        if key.is_empty() || key.iter().skip(1).any(|&c| c == u16::from(b'=')) {
            return Err(invalid(format!(
                "environment name {:?} is empty or contains `=`",
                String::from_utf16_lossy(key)
            )));
        }
        block.push(u16::from(b'='));
        cmdline::append_wide(value, &mut block).ok_or_else(|| bad_text("environment value"))?;
        block.push(0);
        entries.push(Entry {
            start,
            name_end,
            end: block.len(),
        });
    }
    let upper = |c: &u16| if (97..=122).contains(c) { c - 32 } else { *c };
    let order = |a: &Entry, b: &Entry| {
        block[a.start..a.name_end].iter().map(upper).cmp(block[b.start..b.name_end].iter().map(upper))
    };
    if !entries.is_sorted_by(|a, b| !order(a, b).is_gt()) {
        // Equal folded names retain their original order, including duplicate records.
        entries.sort_by(order);
        let mut sorted = Vec::with_capacity(block.len() + 1);
        for entry in entries {
            sorted.extend_from_slice(&block[entry.start..entry.end]);
        }
        block = sorted;
    }
    if block.is_empty() {
        block.push(0);
    }
    block.push(0);
    Ok(block)
}

#[cfg(test)]
mod env_tests {
    use super::{EnvMemo, FailCode, env_block};

    fn entry(name: &str, value: &[u8]) -> (Vec<u8>, Vec<u8>) {
        (name.as_bytes().to_vec(), value.to_vec())
    }

    #[test]
    fn env_block_keeps_utf16_order_case_duplicates_and_wtf8() {
        let ordered = [
            entry("=C:", b"C:\\dir"),
            entry("Path", b"C:\\first"),
            entry("paTH", b"C:\\last"),
            entry("z", &[0xED, 0xA0, 0x80]),
            entry("Ä", "β".as_bytes()),
            entry("ä", b""),
            entry("\u{10000}", b"supplementary"),
            entry("\u{e000}", b"private"),
        ];
        let unsorted = [7, 1, 6, 0, 3, 2, 5, 4].map(|i| ordered[i].clone());
        let expected: Vec<u16> = "=C:=C:\\dir\0Path=C:\\first\0paTH=C:\\last\0z="
            .encode_utf16()
            .chain([0xD800])
            .chain("\0Ä=β\0ä=\0\u{10000}=supplementary\0\u{e000}=private\0\0".encode_utf16())
            .collect();
        assert_eq!(env_block(&ordered).ok().as_deref(), Some(expected.as_slice()));
        assert_eq!(env_block(&unsorted).ok().as_deref(), Some(expected.as_slice()));
        assert_eq!(env_block(&[]).ok().as_deref(), Some([0u16, 0].as_slice()));
    }

    #[test]
    fn env_memo_matches_only_identical_ordered_bytes() {
        let original = vec![entry("Path", b"first"), entry("paTH", b"second")];
        let mut memo = EnvMemo::default();
        let mut first = original.clone();
        let expected = env_block(&original).ok().unwrap();
        assert_eq!(memo.get(&mut first).ok(), Some(expected.as_slice()));
        assert!(first.is_empty());

        let mut identical = original.clone();
        assert_eq!(memo.get(&mut identical).ok(), Some(expected.as_slice()));
        assert_eq!(identical, original);

        let mut changed_value = original.clone();
        changed_value[0].1 = "β".as_bytes().to_vec();
        let mut changed_name = original.clone();
        changed_name[0].0[0] = b'p';
        let mut reversed = original.clone();
        reversed.reverse();
        let shorter = original[..1].to_vec();
        let mut longer = original.clone();
        longer.push(entry("x", &[0xED, 0xA0, 0x80]));
        for candidate in [changed_value, changed_name, reversed, shorter, longer, Vec::new()] {
            let mut prime = original.clone();
            assert_eq!(memo.get(&mut prime).ok(), Some(expected.as_slice()));
            let candidate_block = env_block(&candidate).ok().unwrap();
            let mut candidate = candidate;
            assert_eq!(memo.get(&mut candidate).ok(), Some(candidate_block.as_slice()));
            assert!(candidate.is_empty());
        }
    }

    #[test]
    fn env_memo_discards_prior_environment_on_invalid_input_and_clear() {
        let original = vec![entry("a", b"before")];
        let mut memo = EnvMemo::default();
        assert!(memo.get(&mut original.clone()).is_ok());
        let mut malformed = vec![entry("z", &[0xC0, 0x80]), entry("a=bad", b"x")];
        let failure = memo.get(&mut malformed).err().unwrap();
        assert_eq!(failure.code, FailCode::Invalid);
        assert_eq!(failure.msg, "environment value is not valid WTF-8 or contains NUL");
        assert!(memo.pairs.is_empty());
        assert!(memo.block.is_empty());

        let mut original = original;
        assert!(memo.get(&mut original).is_ok());
        assert!(original.is_empty());
        memo.clear();
        assert!(memo.pairs.is_empty());
        assert!(memo.block.is_empty());
        assert_eq!(memo.get(&mut Vec::new()).ok(), Some([0u16, 0].as_slice()));
    }

    #[test]
    fn env_block_validates_in_input_order_before_sorting() {
        let malformed_first = [entry("z", &[0xC0, 0x80]), entry("a=bad", b"x")];
        let failure = env_block(&malformed_first).err().unwrap();
        assert_eq!(failure.code, FailCode::Invalid);
        assert_eq!(failure.msg, "environment value is not valid WTF-8 or contains NUL");

        let nul_first = [entry("z\0", b"x"), entry("a", &[0x80])];
        let failure = env_block(&nul_first).err().unwrap();
        assert_eq!(failure.code, FailCode::Invalid);
        assert_eq!(failure.msg, "environment name is not valid WTF-8 or contains NUL");
    }
}
