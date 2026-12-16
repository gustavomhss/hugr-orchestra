//! Private custody. Rename is never used to publish. Cleanup removes names only.
use super::*;
#[cfg(unix)]
use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
#[cfg(windows)]
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::sync::atomic::{AtomicU64, Ordering};

pub(super) struct Directory {
    pub path: PathBuf,
    pin: File,
    #[cfg(unix)]
    private: bool,
}
impl Directory {
    pub fn pin(path: &Path, private: bool) -> Result<Self> {
        let metadata = fs::symlink_metadata(path).map_err(|_| Error::Unsupported)?;
        if !metadata.is_dir() {
            return Err(Error::Unsupported);
        }
        #[cfg(unix)]
        if private && metadata.mode() & 0o077 != 0 {
            return Err(Error::Unsupported);
        }
        let path = path.canonicalize()?;
        let mut options = File::options();
        options.read(true);
        #[cfg(windows)]
        {
            // The host qualifies the ACL. Hold the directory without delete sharing.
            let _ = private;
            if metadata.file_attributes() & 0x400 != 0 {
                return Err(Error::Unsupported);
            }
            options.custom_flags(0x0200_0000).share_mode(3);
        }
        let pin = options.open(&path).map_err(|_| Error::Unsupported)?;
        let d = Self {
            path,
            pin,
            #[cfg(unix)]
            private,
        };
        d.validate()?;
        Ok(d)
    }
    pub fn validate(&self) -> Result<()> {
        let m = fs::symlink_metadata(&self.path).map_err(|_| Error::Unsupported)?;
        #[cfg(unix)]
        if self.private && m.mode() & 0o077 != 0 {
            return Err(Error::Unsupported);
        }
        if !m.is_dir() || !same(&self.pin.metadata()?, &m) {
            return Err(Error::Unsupported);
        }
        Ok(())
    }
    pub fn same_volume(&self, other: &Self) -> Result<bool> {
        #[cfg(unix)]
        {
            Ok(self.pin.metadata()?.dev() == other.pin.metadata()?.dev())
        }
        #[cfg(windows)]
        {
            Ok(self.path.components().next() == other.path.components().next())
        }
    }
}
#[cfg(unix)]
fn same(a: &fs::Metadata, b: &fs::Metadata) -> bool {
    a.dev() == b.dev() && a.ino() == b.ino()
}
#[cfg(windows)]
fn same(a: &fs::Metadata, b: &fs::Metadata) -> bool {
    // Additional change detector under host custody, never a producer identity.
    b.file_attributes() & 0x400 == 0 && a.creation_time() == b.creation_time()
}

pub(super) struct Owned {
    path: PathBuf,
    metadata: Option<fs::Metadata>,
    _space: Permit,
    _slot: Permit,
}
impl Owned {
    fn validate(&self, root: &Directory) -> Result<fs::Metadata> {
        root.validate()?;
        let m = fs::symlink_metadata(&self.path)?;
        if !m.is_file() || !same(self.metadata.as_ref().ok_or(Error::Storage)?, &m) {
            return Err(Error::Unsupported);
        }
        Ok(m)
    }
    pub fn remove(&self, root: &Directory) -> bool {
        if root.validate().is_err() {
            return false;
        }
        if let Err(e) = fs::symlink_metadata(&self.path)
            && e.kind() == io::ErrorKind::NotFound
        {
            return true;
        }
        // Before initial stat succeeds the exclusive name is still owned by this operation.
        (self.metadata.is_none() || self.validate(root).is_ok()) && fs::remove_file(&self.path).is_ok()
    }
}
/// A live temporary owns its disk reservation until successful unlink.
pub(super) struct Private<'a> {
    depot: &'a Depot,
    file: Option<Owned>,
}
impl<'a> Private<'a> {
    pub fn copy(depot: &'a Depot, source: &Path, v: Version<'_>, space: Permit, usage: &mut Usage) -> Result<Self> {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let slot = depot.budget.memory(1024 + depot.root.path.as_os_str().len())?;
        let mut input = File::open(source).map_err(|_| verify::Error::Source)?;
        if !input.metadata()?.is_file() {
            return Err(verify::Error::Source.into());
        }
        depot.root.validate()?;
        let mut options = File::options();
        options.create_new(true).write(true);
        #[cfg(unix)]
        options.mode(0o600);
        #[cfg(windows)]
        options.share_mode(0);
        for _ in 0..16 {
            let n = NEXT.fetch_add(1, Ordering::Relaxed);
            let path = depot.root.path.join(format!(".fabric-{}-{n}", std::process::id()));
            let mut file = match options.open(&path) {
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
                other => other?,
            };
            let mut temp = Self {
                depot,
                file: Some(Owned {
                    path,
                    metadata: None,
                    _space: space,
                    _slot: slot,
                }),
            };
            let result = verify::copy_checked(&mut input, &mut file, v.artifact, v.artifact.bytes, usage)
                .and_then(|()| file.sync_all().map_err(|_| verify::Error::Storage));
            let metadata = file.metadata();
            drop(file);
            let owned = temp.file.as_mut().ok_or(Error::Storage)?;
            owned.metadata = Some(metadata?);
            result?;
            // On Windows the last write timestamp is finalized on handle close.
            owned.metadata = Some(owned.validate(&depot.root)?);
            temp.path(v)?;
            return Ok(temp);
        }
        Err(Error::Storage)
    }
    pub fn path(&self, v: Version<'_>) -> Result<&Path> {
        let f = self.file.as_ref().ok_or(Error::Storage)?;
        let metadata = f.validate(&self.depot.root)?;
        let sealed = f.metadata.as_ref().ok_or(Error::Storage)?;
        if metadata.len() != v.artifact.bytes
            || metadata.modified()? != sealed.modified()?
            || metadata.permissions() != sealed.permissions()
        {
            return Err(verify::Error::Changed.into());
        }
        Ok(&f.path)
    }
    pub fn remove(&mut self) -> bool {
        if let Some(file) = self.file.take()
            && !file.remove(&self.depot.root)
        {
            self.depot.pending.lock().unwrap_or_else(|e| e.into_inner()).push(file);
            return false;
        }
        true
    }
}
impl Drop for Private<'_> {
    fn drop(&mut self) {
        self.remove();
    }
}
