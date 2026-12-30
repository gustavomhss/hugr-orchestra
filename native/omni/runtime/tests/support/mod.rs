//! Test-only host storage and paths for supervisor-backed integration cases.
use fabric_runtime::owner::{Error, Item, PrivateStore};
use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

// The harness owns this isolated test directory across both processes. This
// exercises SQLite recovery independently of any machine's Keychain setup.
pub(super) struct FixtureStore(pub(super) PathBuf);
impl FixtureStore {
    fn item(&self, item: Item) -> PathBuf {
        self.0.join(match item {
            Item::Reference => "fixture.ref",
            Item::Comparison => "fixture.comparison",
        })
    }
}
impl PrivateStore for FixtureStore {
    fn load(&self, item: Item) -> Result<Option<Vec<u8>>, Error> {
        match fs::read(self.item(item)) {
            Ok(bytes) => Ok(Some(bytes)),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error.into()),
        }
    }
    fn create(&self, item: Item, bytes: &[u8]) -> Result<(), Error> {
        Self::publish(&self.item(item), bytes)
    }
    fn activate(&self, bytes: &[u8; 34]) -> Result<(), Error> {
        let path = self.0.join("fixture.pending");
        Self::publish(&path, bytes)?;
        fs::rename(path, self.item(Item::Reference))?;
        Ok(())
    }
}

impl FixtureStore {
    fn publish(path: &Path, bytes: &[u8]) -> Result<(), Error> {
        let mut file = fs::File::create_new(path)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        Ok(())
    }
}

pub(super) fn binary(name: &str) -> PathBuf {
    let exe = std::env::current_exe().unwrap();
    let profile = exe.parent().and_then(Path::parent).unwrap();
    let path = profile.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
    assert!(path.is_file(), "CI must build {}", path.display());
    path
}
