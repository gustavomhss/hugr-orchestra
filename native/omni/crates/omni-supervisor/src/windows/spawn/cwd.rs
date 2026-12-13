//! Revalidate the working directory on every request, even when the host already checked it.

use std::ffi::OsString;
use std::io;
use std::os::windows::ffi::OsStringExt;
use std::path::PathBuf;

use omni_proto::FailCode;
use windows_sys::Win32::Foundation::ERROR_DIRECTORY;
use windows_sys::Win32::Storage::FileSystem::{
    FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT, GetFileAttributesW, INVALID_FILE_ATTRIBUTES,
};

use super::{Failure, bad_text, cmdline, os_failure};

pub(super) fn checked(bytes: &[u8]) -> Result<Vec<u16>, Failure> {
    let mut wide = Vec::with_capacity(bytes.len() + 1);
    cmdline::append_wide(bytes, &mut wide).ok_or_else(|| bad_text("cwd"))?;
    if plain_path(bytes) {
        wide.push(0);
        // SAFETY: the validated UTF-16 path is NUL-terminated and remains live through the call.
        let flags = unsafe { GetFileAttributesW(wide.as_ptr()) };
        wide.pop();
        if ordinary_directory(flags) {
            return Ok(wide);
        }
    }

    // Follow links and preserve std's typed errors for every failed or ambiguous lookup.
    let path = PathBuf::from(OsString::from_wide(&wide));
    match std::fs::metadata(&path) {
        Ok(m) if m.is_dir() => Ok(wide),
        Ok(_) => Err(os_failure(
            &path.display().to_string(),
            &io::Error::from_raw_os_error(ERROR_DIRECTORY as i32),
        )),
        Err(e) => Err(Failure {
            code: FailCode::BadCwd,
            ..os_failure(&path.display().to_string(), &e)
        }),
    }
}

fn ordinary_directory(flags: u32) -> bool {
    let mask = FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT;
    flags != INVALID_FILE_ATTRIBUTES && flags & mask == FILE_ATTRIBUTE_DIRECTORY
}

// Same narrow drive-path grammar as the host. The supervisor cannot depend on the host crate.
fn plain_path(bytes: &[u8]) -> bool {
    let [drive, b':', b'\\', tail @ ..] = bytes else {
        return false;
    };
    drive.is_ascii_alphabetic() && bytes.len() < 248 && tail.split(|&b| b == b'\\').all(plain_name)
}

fn plain_name(name: &[u8]) -> bool {
    if name.is_empty() || matches!(name.last(), Some(b'.' | b' ')) {
        return false;
    }
    if !name.iter().all(|c| c.is_ascii_alphanumeric() || b" ._-()".contains(c)) {
        return false;
    }
    let stem = name.split(|&b| b == b'.').next().unwrap_or_default().trim_ascii_end();
    if stem.len() == 4 && (stem[..3].eq_ignore_ascii_case(b"COM") || stem[..3].eq_ignore_ascii_case(b"LPT")) {
        return false;
    }
    ![b"CON", b"PRN", b"AUX", b"NUL"]
        .iter()
        .any(|n| stem.eq_ignore_ascii_case(*n))
}

#[cfg(test)]
mod tests {
    use std::os::windows::ffi::OsStrExt;

    use super::*;

    #[test]
    fn only_short_plain_drive_directories_take_the_attributes_path() {
        assert!(plain_path(br"C:\work\src (2)\omni-1.0"));
        for path in [
            r"\\?\C:\work",
            r"\\host\share",
            r"C:work",
            r"C:\a\\b",
            r"C:\a\..\b",
            r"C:\a.",
            r"C:\a ",
            r"C:\CON.txt",
            r"C:\aux .tmp",
            r"C:\LPT1",
            r"C:\a:b",
            r"C:\ü",
            "C:\\work\0",
        ] {
            assert!(!plain_path(path.as_bytes()), "{path:?}");
        }
        assert!(!plain_path(format!("C:\\{}", "x".repeat(245)).as_bytes()));
        assert!(ordinary_directory(FILE_ATTRIBUTE_DIRECTORY));
        assert!(!ordinary_directory(
            FILE_ATTRIBUTE_REPARSE_POINT | FILE_ATTRIBUTE_DIRECTORY
        ));
        assert!(!ordinary_directory(INVALID_FILE_ATTRIBUTES));
        assert!(!ordinary_directory(0));
    }

    #[test]
    fn cwd_is_rechecked_and_the_return_value_has_no_terminator() {
        let executable = std::env::current_exe().unwrap();
        let parent = executable.parent().unwrap().as_os_str();
        let expected: Vec<u16> = parent.encode_wide().collect();
        assert_eq!(checked(parent.as_encoded_bytes()).ok(), Some(expected));
        let failure = checked(executable.as_os_str().as_encoded_bytes()).err().unwrap();
        assert_eq!(failure.code, FailCode::BadCwd);
        assert_eq!(failure.errno, ERROR_DIRECTORY as i32);
        assert_eq!(checked(b"C:\\a\0b").err().unwrap().code, FailCode::Invalid);
    }
}
