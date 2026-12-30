//! POSIX directory capability and incremental, descriptor-owned enumeration.

use std::ffi::{CStr, CString, OsStr};
use std::fs::File;
use std::io;
use std::os::fd::{AsRawFd, FromRawFd};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::MetadataExt;
use std::path::{Component, Path};

use super::{Error, Kind, Result};

pub(super) struct Directory(File);

impl Directory {
    pub(super) fn at(path: &Path) -> io::Result<Self> {
        if !path.is_absolute() {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        let mut current = Self(open(libc::AT_FDCWD, OsStr::new("/"), libc::O_DIRECTORY)?);
        for part in path.components() {
            match part {
                Component::RootDir => {}
                Component::Normal(name) => current = current.directory_os(name)?,
                _ => return Err(io::ErrorKind::InvalidInput.into()),
            }
        }
        Ok(current)
    }

    fn directory_os(&self, name: &OsStr) -> io::Result<Self> {
        Ok(Self(open(self.0.as_raw_fd(), name, libc::O_DIRECTORY)?))
    }

    pub(super) fn directory(&self, name: &str) -> io::Result<Self> {
        self.directory_os(OsStr::new(name))
    }

    pub(super) fn file(&self, name: &str) -> io::Result<File> {
        let file = open(self.0.as_raw_fd(), OsStr::new(name), libc::O_NONBLOCK)?;
        if !file.metadata()?.is_file() {
            return Err(io::ErrorKind::InvalidData.into());
        }
        Ok(file)
    }

    pub(super) fn kind(&self, name: &str) -> io::Result<Kind> {
        let name = CString::new(name).map_err(|_| io::ErrorKind::InvalidInput)?;
        let mut stat = std::mem::MaybeUninit::<libc::stat>::uninit();
        // SAFETY: The name is NUL terminated and stat points to writable storage of the required size.
        if unsafe {
            libc::fstatat(
                self.0.as_raw_fd(),
                name.as_ptr(),
                stat.as_mut_ptr(),
                libc::AT_SYMLINK_NOFOLLOW,
            )
        } != 0
        {
            let error = io::Error::last_os_error();
            if error.kind() == io::ErrorKind::NotFound {
                return Ok(Kind::Missing);
            }
            return Err(error);
        }
        // SAFETY: Successful fstatat initializes the complete result.
        let mode = unsafe { stat.assume_init() }.st_mode & libc::S_IFMT;
        Ok(match mode {
            libc::S_IFDIR => Kind::Directory,
            libc::S_IFREG => Kind::File,
            _ => Kind::Other,
        })
    }

    pub(super) fn each(&self, mut visit: impl FnMut(&str) -> Result<()>) -> Result<()> {
        // Open an independent directory stream from the pinned directory, with close-on-exec from creation.
        let cursor = self.directory(".").map_err(|_| Error::Repository)?;
        // SAFETY: The descriptor is a live directory; ownership transfers to DIR on success only.
        let stream = unsafe { libc::fdopendir(cursor.0.as_raw_fd()) };
        if stream.is_null() {
            return Err(Error::Repository);
        }
        std::mem::forget(cursor);
        let stream = DirStream(stream);
        loop {
            // SAFETY: This worker exclusively owns the cursor and libc's thread-local errno for the call.
            unsafe {
                let error = errno();
                *error = 0;
                let entry = libc::readdir(stream.0);
                if entry.is_null() {
                    return if *error == 0 { Ok(()) } else { Err(Error::Repository) };
                }
                let name = CStr::from_ptr((*entry).d_name.as_ptr())
                    .to_str()
                    .map_err(|_| Error::Layout)?;
                if name != "." && name != ".." {
                    visit(name)?;
                }
            }
        }
    }
}

struct DirStream(*mut libc::DIR);

impl Drop for DirStream {
    fn drop(&mut self) {
        // SAFETY: Exactly one owner releases the successful fdopendir result.
        unsafe { libc::closedir(self.0) };
    }
}

unsafe fn errno() -> *mut libc::c_int {
    #[cfg(target_os = "linux")]
    // SAFETY: libc returns the calling thread's errno slot.
    return unsafe { libc::__errno_location() };
    #[cfg(target_os = "macos")]
    // SAFETY: libc returns the calling thread's errno slot.
    return unsafe { libc::__error() };
}

fn open(parent: libc::c_int, name: &OsStr, flags: libc::c_int) -> io::Result<File> {
    let name = CString::new(name.as_bytes()).map_err(|_| io::ErrorKind::InvalidInput)?;
    // SAFETY: The descriptor is borrowed, the name is NUL terminated and no mode argument is required.
    let fd = unsafe {
        libc::openat(
            parent,
            name.as_ptr(),
            libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_CLOEXEC | flags,
        )
    };
    if fd < 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: A successful openat returned a new owned descriptor.
    Ok(unsafe { File::from_raw_fd(fd) })
}

pub(super) fn stamp(file: &File) -> io::Result<(u64, [i64; 4])> {
    let stat = file.metadata()?;
    Ok((
        stat.len(),
        [stat.mtime(), stat.mtime_nsec(), stat.ctime(), stat.ctime_nsec()],
    ))
}
