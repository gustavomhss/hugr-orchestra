//! Linux process enumeration. Only complete inventories leave this module.

use std::ffi::CStr;
use std::fs::File;
use std::io::{self, Read};
use std::os::fd::AsRawFd;
use std::os::unix::fs::OpenOptionsExt;

pub(super) fn all_pids() -> Option<Vec<i32>> {
    // A fresh close-on-exec directory description for each scan. Return only
    // the numbers so the descriptor is closed before any PID is inspected.
    let directory = File::options()
        .read(true)
        .custom_flags(libc::O_DIRECTORY)
        .open("/proc")
        .ok()?;
    enumerate(|buf| {
        // SAFETY: directory is live and buf is exclusively writable for exactly
        // buf.len() bytes. getdents64 retains neither argument.
        let n = unsafe { libc::syscall(libc::SYS_getdents64, directory.as_raw_fd(), buf.as_mut_ptr(), buf.len()) };
        usize::try_from(n).map_err(|_| io::Error::last_os_error())
    })
}

fn enumerate(mut read: impl FnMut(&mut [u8]) -> io::Result<usize>) -> Option<Vec<i32>> {
    let mut buf = [0u8; 16 * 1024];
    let mut pids = Vec::with_capacity(256);
    loop {
        match read(&mut buf) {
            // A working procfs always contains a numeric entry for the reader.
            Ok(0) => return (!pids.is_empty()).then_some(pids),
            Ok(n) => append_pids(buf.get(..n)?, &mut pids)?,
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(_) => return None,
        }
    }
}

fn append_pids(mut entries: &[u8], pids: &mut Vec<i32>) -> Option<()> {
    // linux_dirent64: u64 ino, i64 off, native u16 reclen, u8 type, then
    // a NUL-terminated name. The kernel rounds each record up to 8 bytes.
    const NAME: usize = 19;
    while !entries.is_empty() {
        let size = usize::from(u16::from_ne_bytes(entries.get(16..18)?.try_into().ok()?));
        let (entry, rest) = entries.split_at_checked(size)?;
        let name = CStr::from_bytes_until_nul(entry.get(NAME..)?).ok()?.to_bytes();
        if name.is_empty() || name.contains(&b'/') || (NAME + name.len() + 1).next_multiple_of(8) != size {
            return None;
        }
        if name.iter().all(u8::is_ascii_digit) {
            let pid: i32 = std::str::from_utf8(name).ok()?.parse().ok()?;
            if pid == 0 {
                return None;
            }
            pids.push(pid);
        }
        entries = rest;
    }
    Some(())
}

/// procfs reports no useful file size. Reserve a typical read, never a limit.
pub(super) fn read_stat(mut file: impl Read) -> io::Result<Vec<u8>> {
    let mut raw = Vec::with_capacity(1024);
    file.read_to_end(&mut raw)?;
    Ok(raw)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn record(name: &[u8]) -> Vec<u8> {
        let len = (20 + name.len()).next_multiple_of(8);
        let mut bytes = vec![0xa5; len]; // no implicit terminator in padding
        bytes[16..18].copy_from_slice(&(len as u16).to_ne_bytes());
        bytes[18] = libc::DT_UNKNOWN;
        bytes[19..19 + name.len()].copy_from_slice(name);
        bytes[19 + name.len()] = 0;
        bytes
    }

    fn chunks(input: &[io::Result<Vec<u8>>]) -> Option<Vec<i32>> {
        let mut chunks = input.iter();
        enumerate(|buf| match chunks.next() {
            Some(Ok(bytes)) => {
                buf[..bytes.len()].copy_from_slice(bytes);
                Ok(bytes.len())
            }
            Some(Err(e)) => Err(e.kind().into()),
            None => Ok(0),
        })
    }

    #[test]
    fn reads_to_eof_independent_of_dirent_type_padding_or_interrupts() {
        let first = [
            record(b"."),
            record(b"1"),
            record(b"thread-self"),
            record(b"2147483647"),
        ]
        .concat();
        let second = [record(b".."), record(b"\xff"), record(b"42")].concat();
        let input = [Ok(first), Err(io::ErrorKind::Interrupted.into()), Ok(second)];
        assert_eq!(chunks(&input), Some(vec![1, i32::MAX, 42]));
    }

    #[test]
    fn never_accept_a_partial_inventory() {
        let valid = record(b"42");
        for n in 1..valid.len() {
            // A previous full read left valid bytes beyond this short read.
            assert_eq!(chunks(&[Ok(valid.clone()), Ok(valid[..n].to_vec())]), None);
        }
        for size in [0u16, 18, 19, 22, 23, 32, u16::MAX] {
            let mut bad = valid.clone();
            bad[16..18].copy_from_slice(&size.to_ne_bytes());
            assert_eq!(chunks(&[Ok([valid.clone(), bad, valid.clone()].concat())]), None);
        }
        let mut unterminated = valid.clone();
        unterminated[21] = b'9';
        for bad in [
            unterminated,
            record(b""),
            record(b"4/2"),
            record(b"0"),
            record(b"2147483648"),
        ] {
            assert_eq!(chunks(&[Ok(valid.clone()), Ok(bad)]), None);
        }
        assert_eq!(chunks(&[Ok(valid), Err(io::ErrorKind::PermissionDenied.into())]), None);
        assert_eq!(enumerate(|buf| Ok(buf.len() + 1)), None);
        assert_eq!(chunks(&[]), None);
        assert_eq!(chunks(&[Ok(record(b"self"))]), None);
    }

    #[test]
    fn stat_reservation_never_truncates() -> io::Result<()> {
        let bytes = vec![b'x'; 8193];
        assert_eq!(read_stat(bytes.as_slice())?, bytes);
        Ok(())
    }

    #[test]
    fn live_procfs_reports_this_process_on_fresh_scans() -> io::Result<()> {
        let me = std::process::id().cast_signed();
        for _ in 0..2 {
            let pids = all_pids().ok_or_else(|| io::Error::other("incomplete /proc scan"))?;
            assert_eq!(pids.iter().filter(|&&pid| pid == me).count(), 1);
        }
        let stat = super::super::stat(me)?.ok_or_else(|| io::Error::other("missing /proc/self/stat"))?;
        assert!(super::super::live(&stat));
        Ok(())
    }
}
