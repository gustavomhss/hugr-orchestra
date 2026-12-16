//! Current-user DPAPI on a private fixed local volume. One worker holds the
//! origin lock across reads, publication, phase changes and verification.
use super::{Error, Item, PrivateStore};
use sha2::{Digest, Sha256};
use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use windows_sys::Win32::Storage::FileSystem::*;

pub(crate) struct Directory {
    path: PathBuf,
    _guard: File,
}

impl Directory {
    pub(crate) fn open(path: PathBuf, create: bool) -> Result<Self, Error> {
        let path = std::path::absolute(path)?;
        if create && !path.try_exists()? {
            bindings::local(&path.parent().ok_or(Error::Incompatible)?.canonicalize()?)?;
            bindings::create(&path)?;
        }
        let guard = OpenOptions::new()
            .access_mode(READ_CONTROL | FILE_READ_ATTRIBUTES)
            .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
            .open(&path)?;
        bindings::validate(&guard, true)?;
        let path = path.canonicalize()?;
        bindings::local(&path)?;
        Ok(Self { path, _guard: guard })
    }

    fn path(&self, item: Item) -> PathBuf {
        self.path.join(match item {
            Item::Reference => "installation.ref",
            Item::Comparison => "intent.key",
        })
    }

    fn publish(&self, item: Item, bytes: &[u8], replace: bool) -> Result<(), Error> {
        let path = self.path(item);
        let protected = bindings::protect(&path, bytes, true)?;
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).map_err(|_| Error::Unavailable)?;
        let tmp = self.path.join(format!(".fabric-{:032x}", u128::from_be_bytes(nonce)));
        let mut file = bindings::temporary(&tmp)?;
        let result = (|| {
            bindings::validate(&file, false)?;
            file.write_all(&protected)?;
            file.sync_all()?;
            drop(file);
            bindings::publish(&tmp, &path, replace)?;
            if self.load(item)?.as_deref() != Some(bytes) {
                return Err(Error::RecoveryRequired);
            }
            Ok(())
        })();
        if result.is_err() {
            let _ = std::fs::remove_file(&tmp);
        }
        result
    }
}

impl PrivateStore for Directory {
    fn load(&self, item: Item) -> Result<Option<Vec<u8>>, Error> {
        let path = self.path(item);
        let file = match OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(&path)
        {
            Ok(file) => file,
            Err(e) if e.raw_os_error() == Some(2) => return Ok(None), // ERROR_FILE_NOT_FOUND
            Err(e) => return Err(e.into()),
        };
        bindings::validate(&file, false)?;
        let mut bytes = Vec::new();
        file.take(65537).read_to_end(&mut bytes)?;
        if bytes.is_empty() || bytes.len() > 65536 {
            return Err(Error::Incompatible);
        }
        Ok(Some(bindings::protect(&path, &bytes, false)?))
    }

    fn create(&self, item: Item, bytes: &[u8]) -> Result<(), Error> {
        self.publish(item, bytes, false)
    }

    fn activate(&self, bytes: &[u8; 34]) -> Result<(), Error> {
        let mut prepared = *bytes;
        prepared[1] = 1;
        if bytes[..2] != [1, 2] || self.load(Item::Reference)?.as_deref() != Some(&prepared[..]) {
            return Err(Error::RecoveryRequired);
        }
        self.publish(Item::Reference, bytes, true)
    }
}

mod bindings {
    use super::*;
    use std::ffi::c_void;
    use std::io;
    use std::os::windows::io::FromRawHandle;
    use std::os::windows::{ffi::OsStrExt, io::AsRawHandle};
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::{CloseHandle, GENERIC_READ, GENERIC_WRITE, INVALID_HANDLE_VALUE, LocalFree};
    use windows_sys::Win32::Security::{Authorization::*, Cryptography::*, *};
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    struct Local(*mut c_void);

    impl Drop for Local {
        fn drop(&mut self) {
            // SAFETY: all Local values are unique LocalAlloc results.
            unsafe {
                LocalFree(self.0);
            }
        }
    }

    fn wide(path: &Path) -> Result<Vec<u16>, Error> {
        let mut words: Vec<_> = path.as_os_str().encode_wide().collect();
        if words.contains(&0) {
            return Err(Error::Incompatible);
        }
        words.push(0);
        Ok(words)
    }

    pub(super) fn local(path: &Path) -> Result<(), Error> {
        let path = wide(path)?;
        let mut root = vec![0; 32768];
        // SAFETY: canonical path is terminated and root is writable for its full length.
        unsafe {
            if GetVolumePathNameW(path.as_ptr(), root.as_mut_ptr(), root.len() as u32) == 0
                || GetDriveTypeW(root.as_ptr()) != 3
            // DRIVE_FIXED
            {
                return Err(Error::Incompatible);
            }
        }
        Ok(())
    }

    fn with_user<R>(action: impl FnOnce(PSID) -> Result<R, Error>) -> Result<R, Error> {
        let mut token = null_mut();
        let mut storage = [0usize; 32]; // TOKEN_USER and SECURITY_MAX_SID_SIZE, pointer aligned
        let mut size = 0;
        // SAFETY: token handle is closed after the query. The returned SID
        // is inside storage and remains live for the entire callback.
        unsafe {
            if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
                return Err(Error::Unavailable);
            }
            let data = storage.as_mut_ptr().cast();
            let ok = GetTokenInformation(
                token,
                TokenUser,
                data,
                std::mem::size_of_val(&storage) as u32,
                &mut size,
            );
            CloseHandle(token);
            if ok == 0 {
                return Err(Error::Unavailable);
            }
            action((*data.cast::<TOKEN_USER>()).User.Sid)
        }
    }

    // An elevated token may default to the Administrators group as owner.
    // Set the actual user at creation time for the directory and every file.
    fn with_permissions<R>(action: impl FnOnce(&SECURITY_ATTRIBUTES) -> Result<R, Error>) -> Result<R, Error> {
        // SAFETY: SID is valid for this call. SDDL and descriptor remain live
        // until creation completes. Both allocations use LocalFree.
        with_user(|user| unsafe {
            let mut text = null_mut();
            if ConvertSidToStringSidW(user, &mut text) == 0 {
                return Err(Error::Unavailable);
            }
            let _text = Local(text.cast());
            let mut count = 0;
            while *text.add(count) != 0 {
                count += 1;
            }
            let id = String::from_utf16(std::slice::from_raw_parts(text, count)).map_err(|_| Error::Incompatible)?;
            let rules = format!("O:{id}D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;{id})");
            let sddl: Vec<_> = rules.encode_utf16().chain([0]).collect();
            let mut sd = null_mut();
            if ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.as_ptr(), SDDL_REVISION_1, &mut sd, null_mut())
                == 0
            {
                return Err(Error::Unavailable);
            }
            let _descriptor = Local(sd);
            let attributes = SECURITY_ATTRIBUTES {
                nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
                lpSecurityDescriptor: sd,
                bInheritHandle: 0,
            };
            action(&attributes)
        })
    }

    pub(super) fn temporary(path: &Path) -> Result<File, Error> {
        let path = wide(path)?;
        // SAFETY: the path is NUL-terminated, attributes are live, and a
        // successful exclusive open transfers one owned handle into File.
        with_permissions(|attributes| unsafe {
            let handle = CreateFileW(
                path.as_ptr(),
                GENERIC_READ | GENERIC_WRITE,
                0,
                attributes,
                CREATE_NEW,
                FILE_ATTRIBUTE_NORMAL,
                null_mut(),
            );
            if handle == INVALID_HANDLE_VALUE {
                return Err(io::Error::last_os_error().into());
            }
            Ok(File::from_raw_handle(handle))
        })
    }

    pub(super) fn create(path: &Path) -> Result<(), Error> {
        let path = wide(path)?;
        // SAFETY: attributes remain valid through creation and path is terminated.
        with_permissions(|attributes| unsafe {
            if CreateDirectoryW(path.as_ptr(), attributes) == 0 {
                return Err(io::Error::last_os_error().into());
            }
            Ok(())
        })
    }

    pub(super) fn validate(file: &File, directory: bool) -> Result<(), Error> {
        let handle = file.as_raw_handle();
        let mut info = BY_HANDLE_FILE_INFORMATION::default();
        let (mut owner, mut acl, mut sd) = (null_mut(), null_mut(), null_mut());
        // SAFETY: handle and token are live. Owner and DACL are borrowed from
        // the returned descriptor. Inspect only valid allow ACEs before release.
        with_user(|user| unsafe {
            if GetFileInformationByHandle(handle, &mut info) == 0
                || info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT != 0
                || (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY != 0) != directory
                || (!directory && info.nNumberOfLinks != 1)
            {
                return Err(Error::Incompatible);
            }
            if GetSecurityInfo(
                handle,
                SE_FILE_OBJECT,
                OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION,
                &mut owner,
                null_mut(),
                &mut acl,
                null_mut(),
                &mut sd,
            ) != 0
            {
                return Err(Error::Unavailable);
            }
            let _descriptor = Local(sd);
            if owner.is_null()
                || EqualSid(owner, user) == 0
                || acl.is_null()
                || IsValidAcl(acl) == 0
                || (*acl).AceCount == 0
            {
                return Err(Error::Incompatible);
            }
            for index in 0..(*acl).AceCount {
                let mut entry = null_mut();
                if GetAce(acl, index.into(), &mut entry) == 0 || entry.is_null() {
                    return Err(Error::Incompatible);
                }
                let ace = entry.cast::<ACCESS_ALLOWED_ACE>();
                if (*ace).Header.AceType != 0 || (*ace).Header.AceSize < 16 {
                    return Err(Error::Incompatible);
                }
                let sid = (&raw mut (*ace).SidStart).cast();
                if IsValidSid(sid) == 0 || (EqualSid(sid, user) == 0 && IsWellKnownSid(sid, WinLocalSystemSid) == 0) {
                    return Err(Error::Incompatible);
                }
            }
            Ok(())
        })
    }

    pub(super) fn publish(tmp: &Path, path: &Path, replace: bool) -> Result<(), Error> {
        let (tmp, path) = (wide(tmp)?, wide(path)?);
        let mut flags = MOVEFILE_WRITE_THROUGH;
        if replace {
            flags |= MOVEFILE_REPLACE_EXISTING;
        }
        // SAFETY: both paths are NUL-terminated and remain live for the call.
        if unsafe { MoveFileExW(tmp.as_ptr(), path.as_ptr(), flags) } == 0 {
            return Err(io::Error::last_os_error().into());
        }
        Ok(())
    }

    pub(super) fn protect(path: &Path, bytes: &[u8], seal: bool) -> Result<Vec<u8>, Error> {
        let digest = Sha256::new()
            .chain_update(b"HuGR-Fabric/DPAPI/v1\0")
            .chain_update(path.as_os_str().as_encoded_bytes())
            .finalize();
        let blob = |data: &[u8]| CRYPT_INTEGER_BLOB {
            cbData: data.len() as u32,
            pbData: data.as_ptr().cast_mut(),
        };
        let (input, entropy) = (blob(bytes), blob(&digest));
        let mut out = CRYPT_INTEGER_BLOB::default();
        let flags = CRYPTPROTECT_UI_FORBIDDEN;
        // SAFETY: input and entropy are borrowed read-only for DPAPI. On
        // success its output is valid for cbData bytes until LocalFree.
        unsafe {
            let ok = if seal {
                CryptProtectData(&input, null(), &entropy, null(), null(), flags, &mut out)
            } else {
                CryptUnprotectData(&input, null_mut(), &entropy, null(), null(), flags, &mut out)
            };
            if ok == 0 || out.pbData.is_null() {
                return Err(Error::Unavailable);
            }
            let _output = Local(out.pbData.cast());
            let data = std::slice::from_raw_parts_mut(out.pbData, out.cbData as usize);
            let copy = data.to_vec();
            if !seal {
                for byte in data {
                    std::ptr::write_volatile(byte, 0);
                }
            }
            Ok(copy)
        }
    }
}

#[cfg(test)]
#[test]
fn no_overwrite_and_no_cross_item_replay() -> Result<(), Error> {
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).map_err(|_| Error::Unavailable)?;
    let path = std::env::temp_dir().join(format!("fabric-{:032x}", u128::from_be_bytes(nonce)));
    let store = Directory::open(path.clone(), true)?;
    store.create(Item::Reference, &[1; 34])?;
    assert!(store.create(Item::Reference, &[3; 34]).is_err());
    let mut active = [1; 34];
    active[1] = 2;
    store.activate(&active)?;
    drop(store);
    let store = Directory::open(path.clone(), false)?;
    assert_eq!(store.load(Item::Reference)?.as_deref(), Some(&active[..]));
    assert!(store.activate(&active).is_err());
    let protected = std::fs::read(store.path(Item::Reference))?;
    assert_ne!(protected.as_slice(), &active[..]);
    let mut duplicate = bindings::temporary(&store.path(Item::Comparison))?;
    bindings::validate(&duplicate, false)?;
    duplicate.write_all(&protected)?;
    drop(duplicate);
    assert!(matches!(store.load(Item::Comparison), Err(Error::Unavailable)));
    drop(store);
    std::fs::remove_dir_all(path)?;
    Ok(())
}
