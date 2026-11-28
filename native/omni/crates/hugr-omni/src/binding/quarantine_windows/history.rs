//! Read-only history acquisition on the same confined NT handle primitives as quarantine.

use std::ffi::c_void;
use std::fs::File;
use std::io;
use std::mem::ManuallyDrop;
use std::os::windows::io::{AsRawHandle, FromRawHandle};
use std::path::Path;
use std::ptr::null_mut;

use super::{Handle, IoStatus, Owned, acquire_root, open_optional, parents, parse, query};
use crate::binding::review_history::{Error, Kind, Result};

#[link(name = "ntdll")]
unsafe extern "system" {
    fn NtQueryDirectoryFile(
        directory: Handle,
        event: Handle,
        apc: *mut c_void,
        context: *mut c_void,
        status: *mut IoStatus,
        buffer: *mut c_void,
        size: u32,
        class: u32,
        single: u8,
        filter: *mut c_void,
        restart: u8,
    ) -> i32;
}

pub(in crate::binding) struct Directory {
    handle: Owned,
    // Keep the no-delete ancestry handles until the acquired root is finished.
    _ancestry: Vec<Owned>,
}

impl Directory {
    pub(in crate::binding) fn at(path: &Path) -> io::Result<Self> {
        let path = path.to_str().ok_or(io::ErrorKind::InvalidInput)?;
        let (drive, parts) = parse(path.strip_prefix(r"\\?\").unwrap_or(path)).map_err(native_error)?;
        let volume = acquire_root(&drive, 0).map_err(native_error)?;
        let mut ancestry = parents(&volume, &parts, 0).map_err(native_error)?;
        let handle = ancestry.pop().ok_or(io::ErrorKind::InvalidInput)?;
        ancestry.insert(0, volume);
        Ok(Self {
            handle,
            _ancestry: ancestry,
        })
    }

    fn open(&self, name: &str, directory: bool, read: bool) -> io::Result<Option<Owned>> {
        if name.is_empty()
            || matches!(name, "." | "..")
            || name.ends_with(['.', ' '])
            || name.contains(['\\', '/', ':', '\0'])
        {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        open_optional(self.handle.0, name, directory, false, true, u32::from(read)).map_err(native_error)
    }

    pub(in crate::binding) fn directory(&self, name: &str) -> io::Result<Self> {
        let handle = self.open(name, true, false)?.ok_or(io::ErrorKind::NotFound)?;
        Ok(Self {
            handle,
            _ancestry: Vec::new(),
        })
    }

    pub(in crate::binding) fn file(&self, name: &str) -> io::Result<File> {
        let owned = self.open(name, false, true)?.ok_or(io::ErrorKind::NotFound)?;
        if kind(owned.0)? != Kind::File {
            return Err(io::ErrorKind::InvalidData.into());
        }
        // SAFETY: Ownership moves from the successful, non-inheritable NT handle to File.
        Ok(unsafe { File::from_raw_handle(ManuallyDrop::new(owned).0) })
    }

    pub(in crate::binding) fn kind(&self, name: &str) -> io::Result<Kind> {
        self.open(name, false, false)?
            .map_or(Ok(Kind::Missing), |handle| kind(handle.0))
    }

    pub(in crate::binding) fn each(&self, mut visit: impl FnMut(&str) -> Result<()>) -> Result<()> {
        #[repr(align(8))]
        struct DirectoryBuffer([u8; 8192]);
        let mut buffer = DirectoryBuffer([0; 8192]);
        let mut first = true;
        loop {
            let mut status = IoStatus {
                status: 0,
                information: 0,
            };
            // SAFETY: A synchronous directory handle owns the cursor. The output and status buffers
            // remain live through the call and meet the FILE_NAMES_INFORMATION alignment requirement.
            let code = unsafe {
                NtQueryDirectoryFile(
                    self.handle.0,
                    null_mut(),
                    null_mut(),
                    null_mut(),
                    &mut status,
                    buffer.0.as_mut_ptr().cast(),
                    buffer.0.len() as u32,
                    12,
                    0,
                    null_mut(),
                    u8::from(first),
                )
            } as u32;
            if code == 0x80000006 || (first && code == 0xc000000f) {
                return Ok(());
            }
            first = false;
            if code != 0 || status.information == 0 {
                return Err(Error::Repository);
            }
            let mut bytes = buffer.0.get(..status.information).ok_or(Error::Layout)?;
            loop {
                let next = unsigned(bytes, 0)? as usize;
                let size = unsigned(bytes, 8)? as usize;
                let name = bytes.get(12..12 + size).ok_or(Error::Layout)?;
                if size == 0 || size % 2 != 0 {
                    return Err(Error::Layout);
                }
                let name = String::from_utf16(
                    &name
                        .chunks_exact(2)
                        .map(|part| u16::from_le_bytes([part[0], part[1]]))
                        .collect::<Vec<_>>(),
                )
                .map_err(|_| Error::Layout)?;
                if name != "." && name != ".." {
                    visit(&name)?;
                }
                if next == 0 {
                    break;
                }
                if next < 12 + size || next % 8 != 0 || next >= bytes.len() {
                    return Err(Error::Layout);
                }
                bytes = &bytes[next..];
            }
        }
    }
}

fn unsigned(bytes: &[u8], offset: usize) -> Result<u32> {
    let value = bytes
        .get(offset..offset + 4)
        .and_then(|value| value.try_into().ok())
        .ok_or(Error::Layout)?;
    Ok(u32::from_le_bytes(value))
}

fn kind(handle: Handle) -> io::Result<Kind> {
    let mut attributes = [0; 8];
    query(handle, 35, &mut attributes).map_err(native_error)?;
    let flags = u32::from_le_bytes([attributes[0], attributes[1], attributes[2], attributes[3]]);
    Ok(match flags {
        flags if flags & (0x40 | 0x400) != 0 => Kind::Other,
        flags if flags & 0x10 != 0 => Kind::Directory,
        _ => Kind::File,
    })
}

pub(in crate::binding) fn stamp(file: &File) -> io::Result<(u64, [i64; 2])> {
    let mut times = [0; 40];
    query(file.as_raw_handle(), 4, &mut times).map_err(native_error)?;
    let time = |offset| -> io::Result<i64> {
        Ok(i64::from_le_bytes(
            times[offset..offset + 8]
                .try_into()
                .map_err(|_| io::ErrorKind::InvalidData)?,
        ))
    };
    Ok((file.metadata()?.len(), [time(16)?, time(24)?]))
}

fn native_error(error: String) -> io::Error {
    io::Error::other(error)
}
