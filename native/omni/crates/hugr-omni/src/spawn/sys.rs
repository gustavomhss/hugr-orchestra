//! Native file checks for launch preparation. W03.

use std::io;
use std::path::Path;

/// Read only the directory bit when Win32 can answer directly. Never reuse a prior result.
pub(super) fn is_dir(path: &Path) -> io::Result<bool> {
    #[cfg(windows)]
    if let Some(dir) = directory_bit(path) {
        return Ok(dir);
    }
    std::fs::metadata(path).map(|meta| meta.is_dir())
}

/// Keep nonstandard path syntax, reparse traversal and error reporting on the std metadata path.
#[cfg(windows)]
fn directory_bit(path: &Path) -> Option<bool> {
    use windows_sys::Win32::Storage::FileSystem::{
        FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT, GetFileAttributesW, INVALID_FILE_ATTRIBUTES,
    };

    let bytes = path.as_os_str().as_encoded_bytes();
    let [drive, b':', b'\\', tail @ ..] = bytes else {
        return None;
    };
    if !drive.is_ascii_alphabetic() || bytes.len() >= 248 || !tail.split(|&b| b == b'\\').all(plain_name) {
        return None;
    }
    let mut wide = [0u16; 248];
    for (unit, &byte) in wide.iter_mut().zip(bytes) {
        *unit = u16::from(byte);
    }
    // SAFETY: the checked path is ASCII with no NUL, shorter than the zero-filled UTF-16 buffer.
    // GetFileAttributesW only reads the buffer during the call.
    let flags = unsafe { GetFileAttributesW(wide.as_ptr()) };
    if flags == INVALID_FILE_ATTRIBUTES || flags & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return None;
    }
    Some(flags & FILE_ATTRIBUTE_DIRECTORY != 0)
}

#[cfg(windows)]
fn plain_name(name: &[u8]) -> bool {
    if name.is_empty() || matches!(name.last(), Some(b'.' | b' ')) {
        return false;
    }
    if !name.iter().all(|c| c.is_ascii_alphanumeric() || b" ._-()".contains(c)) {
        return false;
    }
    // DOS device names also work with an extension or spaces before the first dot.
    let stem = name.split(|&b| b == b'.').next().unwrap_or_default().trim_ascii_end();
    if stem.len() == 4 && (stem[..3].eq_ignore_ascii_case(b"COM") || stem[..3].eq_ignore_ascii_case(b"LPT")) {
        return false;
    }
    ![b"CON", b"PRN", b"AUX", b"NUL"]
        .iter()
        .any(|n| stem.eq_ignore_ascii_case(*n))
}

/// Whether the effective user may execute `path`, by the kernel's own rule: the owner needs the owner's execute
/// bit even when others have one; root needs any. `Ok(false)` is a refusal (`EACCES`); other errors come back as
/// they are.
///
/// Never `AT_EACCESS`: musl implements it, when the real and effective ids differ, by forking a helper process
/// (`src/unistd/faccessat.c`), and the host never forks (ADR-0005 §9). With equal ids (every normal host) the
/// plain `faccessat(X_OK, 0)` is the same check, and no libc forks for it. A setuid/setgid host skips the
/// host-side check: a regular file with any execute bit is accepted, and `execve` in the supervisor decides.
#[cfg(unix)]
pub(super) fn can_execute(path: &Path) -> io::Result<bool> {
    use std::ffi::CString;
    use std::os::unix::ffi::OsStrExt;
    use std::os::unix::fs::PermissionsExt;

    if !same_ids() {
        let meta = std::fs::metadata(path)?;
        return Ok(meta.is_file() && meta.permissions().mode() & 0o111 != 0);
    }
    // Validation rejects NUL in every string a path is built from, so this fails only if that rule breaks.
    let path = CString::new(path.as_os_str().as_bytes()).map_err(|_| io::Error::from(io::ErrorKind::InvalidInput))?;
    // SAFETY: `path` is a valid NUL-terminated C string that lives across the call, and `faccessat` only reads it.
    // `AT_FDCWD` never matters: resolution makes every candidate absolute.
    let status = unsafe { libc::faccessat(libc::AT_FDCWD, path.as_ptr(), libc::X_OK, 0) };
    if status == 0 {
        return Ok(true);
    }
    let err = io::Error::last_os_error();
    if err.kind() == io::ErrorKind::PermissionDenied {
        Ok(false)
    } else {
        Err(err)
    }
}

/// The real and effective user and group ids are equal (not a setuid/setgid host).
#[cfg(unix)]
fn same_ids() -> bool {
    // SAFETY: these four calls take no arguments, always succeed and touch no memory of ours.
    unsafe { libc::getuid() == libc::geteuid() && libc::getgid() == libc::getegid() }
}

#[cfg(all(test, windows))]
mod tests {
    use super::plain_name;

    #[test]
    fn only_ordinary_names_use_the_directory_bit() {
        for name in ["Program Files (x86)", "app-1.exe", "_work", ".config"] {
            assert!(plain_name(name.as_bytes()), "{name}");
        }
        for name in [
            "", ".", "..", "a.", "a ", "a/b", "a:b", "a\0b", "Nul.exe", "prn .txt", "LPT2", "á",
        ] {
            assert!(!plain_name(name.as_bytes()), "{name}");
        }
    }
}
