//! Local origin in a private Linux directory. Never overwrite a first publication.
use super::{Error, Item, PrivateStore};
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt};
use std::path::PathBuf;

pub(crate) struct Directory(PathBuf, u32);

impl Directory {
    pub(crate) fn open(path: PathBuf, create: bool) -> Result<Self, Error> {
        if create && !path.try_exists()? {
            fs::DirBuilder::new().mode(0o700).create(&path)?;
            if let Some(parent) = path.parent() {
                File::open(parent)?.sync_all()?
            }
        }
        let uid = fs::metadata("/proc/self")?.uid();
        let m = fs::symlink_metadata(&path)?;
        if !m.is_dir() || m.uid() != uid || m.mode() & 0o077 != 0 {
            return Err(Error::Incompatible);
        }
        Ok(Self(path, uid))
    }

    fn path(&self, k: Item) -> PathBuf {
        self.0.join(match k {
            Item::Reference => "installation.ref",
            Item::Comparison => "intent.key",
        })
    }

    fn publish(&self, key: Item, bytes: &[u8], replace: bool) -> Result<(), Error> {
        let name = self.path(key);
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).map_err(|_| Error::Unavailable)?;
        let tmp = self.0.join(format!(".fabric-{:032x}", u128::from_be_bytes(nonce)));
        let mut file = OpenOptions::new().create_new(true).write(true).mode(0o600).open(&tmp)?;
        let result = (|| {
            file.write_all(bytes)?;
            file.sync_all()?;
            if replace {
                fs::rename(&tmp, name)?;
            } else {
                fs::hard_link(&tmp, name)?;
                fs::remove_file(&tmp)?;
            }
            File::open(&self.0)?.sync_all()?;
            Ok(())
        })();
        if result.is_err() {
            let _ = fs::remove_file(&tmp);
        }
        result
    }
}

impl PrivateStore for Directory {
    fn load(&self, key: Item) -> Result<Option<Vec<u8>>, Error> {
        let path = self.path(key);
        let m = match fs::symlink_metadata(&path) {
            Ok(m) => m,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e.into()),
        };
        if !m.is_file() || m.uid() != self.1 || m.mode() & 0o077 != 0 {
            return Err(Error::Incompatible);
        }
        let mut bytes = Vec::new();
        File::open(path)?.take(35).read_to_end(&mut bytes)?;
        Ok(Some(bytes))
    }
    fn create(&self, item: Item, bytes: &[u8]) -> Result<(), Error> {
        self.publish(item, bytes, false)
    }
    fn activate(&self, bytes: &[u8; 34]) -> Result<(), Error> {
        let mut previous = *bytes;
        previous[1] = 1;
        if self.load(Item::Reference)?.as_deref() != Some(previous.as_slice()) {
            return Err(Error::RecoveryRequired);
        }
        self.publish(Item::Reference, bytes, true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::owner::Managed;
    use std::os::unix::fs::PermissionsExt;

    struct Root(PathBuf);
    impl Root {
        fn new() -> Result<Self, Error> {
            let mut bytes = [0; 16];
            getrandom::fill(&mut bytes).map_err(|_| Error::Unavailable)?;
            let path = std::env::temp_dir().join(format!("fabric-ref-{}", u128::from_be_bytes(bytes)));
            fs::DirBuilder::new().mode(0o700).create(&path)?;
            Ok(Self(path))
        }
    }
    impl Drop for Root {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[tokio::test]
    async fn preparation_is_recovered_without_replacing_its_identity() -> Result<(), Error> {
        let root = Root::new()?;
        let path = root.0.join("origin");
        let store = Directory::open(path.clone(), true)?;
        let mut prepared = [42; 34];
        prepared[..2].copy_from_slice(&[1, 1]);
        store.create(Item::Reference, &prepared)?;
        assert!(store.create(Item::Reference, &[0; 34]).is_err());
        assert!(Managed::reopen(path.clone(), "local".into(), 1).await.is_err());
        assert!(!path.join("runtime.sqlite3").exists());
        Managed::open(path.clone(), "local".into(), 1).await?.close().await?;
        prepared[1] = 2;
        assert_eq!(store.load(Item::Reference)?.as_deref(), Some(prepared.as_slice()));
        let key = store.path(Item::Comparison);
        fs::set_permissions(&key, fs::Permissions::from_mode(0o640))?;
        assert!(Managed::open(path.clone(), "local".into(), 1).await.is_err());
        fs::set_permissions(&key, fs::Permissions::from_mode(0o600))?;
        Managed::reopen(path, "local".into(), 1).await?.close().await
    }

    #[tokio::test]
    async fn copied_database_or_missing_database_does_not_bootstrap_a_binding() -> Result<(), Error> {
        let root = Root::new()?;
        let path = root.0.join("original");
        Managed::open(path.clone(), "local".into(), 1).await?.close().await?;
        let copy = root.0.join("copy");
        Directory::open(copy.clone(), true)?;
        let database = path.join("runtime.sqlite3");
        fs::copy(&database, copy.join("runtime.sqlite3"))?;
        assert!(Managed::open(copy.clone(), "local".into(), 1).await.is_err());
        assert!(!copy.join("installation.ref").exists());
        fs::rename(&database, root.0.join("shelved"))?;
        assert!(Managed::open(path.clone(), "local".into(), 1).await.is_err());
        assert!(!database.exists());
        Ok(())
    }
}
