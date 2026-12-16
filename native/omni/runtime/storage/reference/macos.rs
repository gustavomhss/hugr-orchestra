//! A Data Protection Keychain item per origin and purpose. The host needs a
//! signed application identifier and its matching private access group.
use super::{Error, Item, PrivateStore};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::os::unix::{ffi::OsStrExt, fs::DirBuilderExt, fs::MetadataExt};
use std::path::PathBuf;

pub(crate) struct Directory(String);

impl Directory {
    pub(crate) fn open(path: PathBuf, create: bool) -> Result<Self, Error> {
        // Fail before creating anything for unsupported host identities.
        bindings::check_identity()?;
        if create && !path.try_exists()? {
            fs::DirBuilder::new().mode(0o700).create(&path)?;
            if let Some(parent) = path.canonicalize()?.parent() {
                File::open(parent)?.sync_all()?;
            }
        }
        let m = fs::symlink_metadata(&path)?;
        if !m.is_dir() || m.uid() != bindings::effective_user() || m.mode() & 0o077 != 0 {
            return Err(Error::Incompatible);
        }
        let origin = Sha256::digest(path.canonicalize()?.as_os_str().as_bytes());
        Ok(Self(format!("{origin:x}")))
    }

    fn account(&self, item: Item) -> String {
        let purpose = match item {
            Item::Reference => "installation",
            Item::Comparison => "intent",
        };
        format!("{purpose}.{}", self.0)
    }
}

impl PrivateStore for Directory {
    fn load(&self, item: Item) -> Result<Option<Vec<u8>>, Error> {
        bindings::read(&self.account(item))
    }

    fn create(&self, item: Item, bytes: &[u8]) -> Result<(), Error> {
        bindings::write(&self.account(item), bytes, false)?;
        // A duplicate is reconciled only against the exact expected bytes.
        if self.load(item)?.as_deref() != Some(bytes) {
            return Err(Error::RecoveryRequired);
        }
        Ok(())
    }

    fn activate(&self, bytes: &[u8; 34]) -> Result<(), Error> {
        let mut prepared = *bytes;
        prepared[1] = 1;
        if bytes[..2] != [1, 2] || self.load(Item::Reference)?.as_deref() != Some(&prepared[..]) {
            return Err(Error::RecoveryRequired);
        }
        bindings::write(&self.account(Item::Reference), bytes, true)?;
        if self.load(Item::Reference)?.as_deref() != Some(&bytes[..]) {
            return Err(Error::RecoveryRequired);
        }
        Ok(())
    }
}

mod bindings {
    use super::Error;
    use std::ffi::c_void;
    use std::ptr::{null, null_mut};

    type Object = *const c_void;
    const ITEM_NOT_FOUND: i32 = -25300;
    const DUPLICATE: i32 = -25299;

    // SAFETY: signatures match the platform C headers. All Create/Copy values
    // below have one owner. Static CF constants are borrowed.
    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        static kCFBooleanTrue: Object;
        static kCFBooleanFalse: Object;
        static kCFTypeDictionaryKeyCallBacks: u8;
        static kCFTypeDictionaryValueCallBacks: u8;
        fn CFRelease(value: Object);
        fn CFGetTypeID(value: Object) -> usize;
        fn CFStringGetTypeID() -> usize;
        fn CFStringGetLength(value: Object) -> isize;
        fn CFStringCreateWithBytes(alloc: Object, bytes: *const u8, len: isize, encoding: u32, external: u8) -> Object;
        fn CFDataCreate(alloc: Object, bytes: *const u8, len: isize) -> Object;
        fn CFDataGetTypeID() -> usize;
        fn CFDataGetLength(value: Object) -> isize;
        fn CFDataGetBytePtr(value: Object) -> *const u8;
        fn CFDictionaryCreate(
            alloc: Object,
            keys: *const Object,
            values: *const Object,
            count: isize,
            key_callbacks: Object,
            value_callbacks: Object,
        ) -> Object;
    }

    // SAFETY: these signatures match Security.framework SecTask.h and SecItem.h.
    #[link(name = "Security", kind = "framework")]
    unsafe extern "C" {
        static kSecClass: Object;
        static kSecClassGenericPassword: Object;
        static kSecAttrService: Object;
        static kSecAttrAccount: Object;
        static kSecAttrAccessGroup: Object;
        static kSecUseDataProtectionKeychain: Object;
        static kSecAttrSynchronizable: Object;
        static kSecUseAuthenticationUI: Object;
        static kSecUseAuthenticationUIFail: Object;
        static kSecAttrAccessible: Object;
        static kSecAttrAccessibleWhenUnlockedThisDeviceOnly: Object;
        static kSecReturnData: Object;
        static kSecValueData: Object;
        fn SecTaskCreateFromSelf(alloc: Object) -> Object;
        fn SecTaskCopyValueForEntitlement(task: Object, key: Object, error: *mut Object) -> Object;
        fn SecItemCopyMatching(query: Object, result: *mut Object) -> i32;
        fn SecItemAdd(query: Object, result: *mut Object) -> i32;
        fn SecItemUpdate(query: Object, update: Object) -> i32;
    }

    // SAFETY: libSystem declares uid_t as an unsigned 32-bit integer.
    unsafe extern "C" {
        fn geteuid() -> u32;
    }

    pub(super) fn effective_user() -> u32 {
        // SAFETY: geteuid has no pointer arguments or preconditions.
        unsafe { geteuid() }
    }

    struct Owned(Object);
    impl Drop for Owned {
        fn drop(&mut self) {
            // SAFETY: each object is a non-null owned Create/Copy result.
            unsafe { CFRelease(self.0) }
        }
    }

    impl Owned {
        fn checked(raw: Object) -> Result<Self, Error> {
            if raw.is_null() {
                return Err(Error::Unavailable);
            }
            Ok(Self(raw))
        }

        fn string(text: &str) -> Result<Self, Error> {
            // SAFETY: CF copies the UTF-8 bytes while text is borrowed.
            Self::checked(unsafe { CFStringCreateWithBytes(null(), text.as_ptr(), text.len() as isize, 0x08000100, 0) })
        }
    }

    fn group() -> Result<Owned, Error> {
        let key = Owned::string("com.apple.application-identifier")?;
        // SAFETY: both inputs remain live for the call; no error object requested.
        unsafe {
            let task = Owned::checked(SecTaskCreateFromSelf(null()))?;
            let id = Owned::checked(SecTaskCopyValueForEntitlement(task.0, key.0, null_mut()))?;
            if CFGetTypeID(id.0) != CFStringGetTypeID() || CFStringGetLength(id.0) <= 0 {
                return Err(Error::Unavailable);
            }
            Ok(id)
        }
    }

    pub(super) fn check_identity() -> Result<(), Error> {
        group().map(drop)
    }

    fn dictionary(entries: &[(Object, Object)]) -> Result<Owned, Error> {
        let (keys, values): (Vec<_>, Vec<_>) = entries.iter().copied().unzip();
        // SAFETY: all entries are live CF objects for this call and both
        // arrays have the same length. Standard CF callbacks retain them.
        Owned::checked(unsafe {
            CFDictionaryCreate(
                null(),
                keys.as_ptr(),
                values.as_ptr(),
                entries.len() as isize,
                (&raw const kCFTypeDictionaryKeyCallBacks).cast(),
                (&raw const kCFTypeDictionaryValueCallBacks).cast(),
            )
        })
    }

    fn selector(account: &str, read: bool, add: Option<&Owned>) -> Result<Owned, Error> {
        let service = Owned::string("HuGR.Fabric.private.v1")?;
        let account = Owned::string(account)?;
        let group = group()?;
        // SAFETY: static CF objects are borrowed. The three owned strings
        // live until the returned dictionary has retained each one.
        unsafe {
            let mut entries = vec![
                (kSecClass, kSecClassGenericPassword),
                (kSecAttrService, service.0),
                (kSecAttrAccount, account.0),
                (kSecAttrAccessGroup, group.0),
                (kSecUseDataProtectionKeychain, kCFBooleanTrue),
                (kSecAttrSynchronizable, kCFBooleanFalse),
                (kSecUseAuthenticationUI, kSecUseAuthenticationUIFail),
                (kSecAttrAccessible, kSecAttrAccessibleWhenUnlockedThisDeviceOnly),
            ];
            if read {
                entries.push((kSecReturnData, kCFBooleanTrue));
            }
            if let Some(data) = add {
                entries.push((kSecValueData, data.0));
            }
            dictionary(&entries)
        }
    }

    pub(super) fn read(account: &str) -> Result<Option<Vec<u8>>, Error> {
        let query = selector(account, true, None)?;
        let mut result = null();
        // SAFETY: query is live, out pointer is writable and the returned
        // object is type- and size-checked before borrowing its bytes.
        unsafe {
            match SecItemCopyMatching(query.0, &mut result) {
                0 => (),
                ITEM_NOT_FOUND => return Ok(None),
                _ => return Err(Error::Unavailable),
            }
            let data = Owned::checked(result)?;
            if CFGetTypeID(data.0) != CFDataGetTypeID() {
                return Err(Error::Incompatible);
            }
            let len = CFDataGetLength(data.0);
            let ptr = CFDataGetBytePtr(data.0);
            if !matches!(len, 32 | 34) || ptr.is_null() {
                return Err(Error::Incompatible);
            }
            Ok(Some(std::slice::from_raw_parts(ptr, len as usize).to_vec()))
        }
    }

    pub(super) fn write(account: &str, bytes: &[u8], replace: bool) -> Result<(), Error> {
        // SAFETY: CFDataCreate copies the borrowed input. Queries and data
        // stay alive through both Security calls and no result is requested.
        unsafe {
            let data = Owned::checked(CFDataCreate(null(), bytes.as_ptr(), bytes.len() as isize))?;
            let status = if replace {
                let query = selector(account, false, None)?;
                let update = dictionary(&[(kSecValueData, data.0)])?;
                SecItemUpdate(query.0, update.0)
            } else {
                let query = selector(account, false, Some(&data))?;
                SecItemAdd(query.0, null_mut())
            };
            match status {
                0 => Ok(()),
                DUPLICATE if !replace => Ok(()), // Caller verifies exact bytes.
                ITEM_NOT_FOUND => Err(Error::RecoveryRequired),
                _ => Err(Error::Unavailable),
            }
        }
    }
}

#[cfg(test)]
#[test]
fn separate_accounts_per_origin_and_item() {
    let a = Directory("a".into());
    let b = Directory("b".into());
    assert_ne!(a.account(Item::Reference), a.account(Item::Comparison));
    assert_ne!(a.account(Item::Reference), b.account(Item::Reference));
}
