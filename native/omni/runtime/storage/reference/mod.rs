//! A host provides a private installation store. The database only sees
//! the origin-bound comparison, never the secret or the comparison key.
use super::journal::Journal;
use crate::owner::{Error, Opening, Origin};
use sha2::{Digest, Sha256};
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "linux")]
pub(crate) use linux::Directory;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;
#[cfg(target_os = "macos")]
pub(crate) use macos::Directory;
#[cfg(windows)]
pub(crate) use windows::Directory;

/// Privately stored installation state. These bytes are not SDK options.
/// The host must bind the store to this origin and current target.
pub trait PrivateStore: Send + 'static {
    /// Optional proof. Default carries no authority to reclaim uncertain capacity.
    fn boot(&self) -> Option<crate::owner::Boot> {
        None
    }
    /// Read an existing record. Absence must exclude locked or inaccessible state.
    fn load(&self, item: Item) -> Result<Option<Vec<u8>>, Error>;
    /// Persist with no replacement, or fail. Success must be durable.
    fn create(&self, item: Item, bytes: &[u8]) -> Result<(), Error>;
    /// Atomically replace the prepared reference with its active representation.
    fn activate(&self, bytes: &[u8; 34]) -> Result<(), Error>;
}

/// Distinct secrets. No reuse across installation and intent verification.
#[derive(Clone, Copy, Eq, PartialEq)]
pub enum Item {
    /// REF1, 34 bytes before protection.
    Reference,
    /// Key used to authenticate comparisons of the original request.
    Comparison,
}

fn random() -> Result<[u8; 32], Error> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|_| Error::Unavailable)?;
    if bytes == [0; 32] {
        return Err(Error::Unavailable);
    }
    Ok(bytes)
}

fn prepare(store: &dyn PrivateStore, allow_create: bool) -> Result<[u8; 34], Error> {
    let bytes = match store.load(Item::Reference)? {
        Some(bytes) => <[u8; 34]>::try_from(bytes).map_err(|_| Error::Incompatible)?,
        None if allow_create => {
            if store.load(Item::Comparison)?.is_some() {
                return Err(Error::RecoveryRequired);
            }
            let mut r = [1; 34];
            r[2..].copy_from_slice(&random()?);
            store.create(Item::Reference, &r)?;
            r
        }
        None => return Err(Error::RecoveryRequired),
    };
    if bytes[0] != 1 || !matches!(bytes[1], 1 | 2) || bytes[2..] == [0; 32] {
        return Err(Error::Incompatible);
    }
    Ok(bytes)
}

/// Call only under the stable per-origin lock.
pub(crate) fn open(
    mut origin: Origin,
    store: &dyn PrivateStore,
    allow_create: bool,
) -> Result<(Journal, [u8; 32]), Error> {
    let present = origin.directory.join("runtime.sqlite3").try_exists()?;
    let mut reference = prepare(store, allow_create && !present)?;
    let preparing = reference[1] == 1;
    if !present && (!preparing || !allow_create) {
        return Err(Error::RecoveryRequired);
    }
    if preparing && !allow_create {
        return Err(Error::RecoveryRequired);
    }
    let key = match store.load(Item::Comparison)? {
        Some(v) => <[u8; 32]>::try_from(v).map_err(|_| Error::Incompatible)?,
        None if preparing && !present => {
            let key = random()?;
            store.create(Item::Comparison, &key)?;
            key
        }
        None => return Err(Error::RecoveryRequired),
    };
    if key == [0; 32] || key == reference[2..] {
        return Err(Error::Incompatible);
    }
    origin.binding = Sha256::new()
        .chain_update(b"HuGR-Fabric/installation/v1\0")
        .chain_update(&reference[2..])
        .chain_update(origin.name.as_bytes())
        .finalize()
        .into();
    let journal = Journal::open(&origin, if present { Opening::Reopen } else { Opening::Create })?;
    if preparing {
        if !journal.pristine()? {
            return Err(Error::RecoveryRequired);
        }
        reference[1] = 2;
        store.activate(&reference)?;
    }
    if store.load(Item::Reference)?.as_deref() != Some(reference.as_slice())
        || store.load(Item::Comparison)?.as_deref() != Some(key.as_slice())
    {
        return Err(Error::RecoveryRequired);
    }
    Ok((journal, key))
}
