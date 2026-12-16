//! Reference recovery under marker-controlled faults, no system-wide side effects.

use super::*;
use crate::owner::{Admission, Boot, Gate, Item, Submission};
use std::sync::{Arc, Mutex};
use tokio::sync::mpsc;

#[derive(Default)]
struct Registry {
    reference: Option<Vec<u8>>,
    comparison: Option<Vec<u8>>,
    fail_activation: bool,
}

#[derive(Clone, Default)]
struct Store {
    entries: Arc<Mutex<Registry>>,
    boot: Option<Boot>,
}

impl Store {
    fn update(&self, f: impl FnOnce(&mut Registry)) -> Result<(), Error> {
        let mut entries = self.entries.lock().map_err(|_| Error::Unavailable)?;
        f(&mut entries);
        Ok(())
    }
}

impl PrivateStore for Store {
    fn load(&self, item: Item) -> Result<Option<Vec<u8>>, Error> {
        let r = self.entries.lock().map_err(|_| Error::Unavailable)?;
        Ok(match item {
            Item::Reference => r.reference.clone(),
            Item::Comparison => r.comparison.clone(),
        })
    }
    fn create(&self, item: Item, data: &[u8]) -> Result<(), Error> {
        let mut r = self.entries.lock().map_err(|_| Error::Unavailable)?;
        let entry = match item {
            Item::Reference => &mut r.reference,
            Item::Comparison => &mut r.comparison,
        };
        if entry.is_some() {
            return Err(Error::Conflict);
        }
        *entry = Some(data.into());
        Ok(())
    }
    fn activate(&self, data: &[u8; 34]) -> Result<(), Error> {
        let mut r = self.entries.lock().map_err(|_| Error::Unavailable)?;
        if r.fail_activation {
            return Err(Error::Unavailable);
        }
        r.reference = Some(data.to_vec());
        Ok(())
    }
    fn boot(&self) -> Option<Boot> {
        self.boot.clone()
    }
}

struct Private(PathBuf);
impl Private {
    fn new() -> Result<Self, Error> {
        let mut bytes = [0; 16];
        getrandom::fill(&mut bytes).map_err(|_| Error::Unavailable)?;
        let path = std::env::temp_dir().join(format!("c1-host-{}", u128::from_be_bytes(bytes)));
        std::fs::create_dir(&path)?;
        Ok(Self(path))
    }
    async fn open(&self, store: Store, create: bool) -> Result<Managed, Error> {
        Managed::with_store(self.0.clone(), "origin".into(), 1, store, create).await
    }
}
impl Drop for Private {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[tokio::test]
async fn c1_3c_origin_identity() -> Result<(), Error> {
    let path = Private::new()?;
    let store = Store::default();
    assert!(path.open(store.clone(), false).await.is_err());
    store.update(|r| r.fail_activation = true)?;
    assert!(path.open(store.clone(), true).await.is_err());
    let pending = store.load(Item::Reference)?.ok_or(Error::Unavailable)?;
    assert_eq!(pending.len(), 34);
    assert_eq!(pending[1], 1);
    store.update(|r| r.fail_activation = false)?;
    path.open(store.clone(), true).await?.close().await?;
    let active = store.load(Item::Reference)?.ok_or(Error::Unavailable)?;
    assert_eq!(active[1], 2);
    assert_eq!(active[2..], pending[2..]);
    assert!(path.open(Store::default(), true).await.is_err());
    path.open(store, false).await?.close().await
}

#[tokio::test]
async fn c1_3g_dual_loss() -> Result<(), Error> {
    let path = Private::new()?;
    let mut store = Store::default();
    if !cfg!(windows) {
        store.boot = Some(Boot::qualified(
            "machine".into(),
            "12345678-abcd-abcd-abcd-abcdef123456",
        )?);
    }
    let host = path.open(store.clone(), true).await?;
    let (tx, mut rx) = mpsc::channel(1);
    let request = Submission {
        key: "B3".into(),
        fingerprint: [3; 32],
        version: "v1".into(),
        scopes: vec!["target".into()],
    };
    let Admission::Forwarded(receipt) = host
        .owner()
        .submit(request.clone(), || Gate::live("v1"), tx.clone())
        .await?
    else {
        return Err(Error::Unavailable);
    };
    let pending = rx.try_recv().map_err(|_| Error::Unavailable)?;
    host.close().await?;
    drop(pending);
    let current = path.open(store.clone(), false).await?;
    assert_eq!(current.lookup("B3").await?.map(|r| r.receipt), Some(receipt));
    assert_eq!(
        current.owner().submit(request, || Gate::live("v1"), tx).await?,
        Admission::Existing(receipt)
    );
    assert!(rx.is_empty());
    assert!(!current.owner().settle(receipt.obligation).await?);
    current.close().await?;
    if !cfg!(windows) {
        let new = "12345678-abcd-abcd-abcd-abcdef123457";
        for (destination, expected) in [
            ("different", Status::Outstanding),
            ("machine", Status::Cleaned),
            ("machine", Status::Cleaned),
        ] {
            store.boot = Some(Boot::qualified(destination.into(), new)?);
            let reopened = path.open(store.clone(), false).await?;
            assert_eq!(reopened.lookup("B3").await?.map(|r| r.receipt.status), Some(expected));
            reopened.close().await?;
        }
    }
    Ok(())
}

#[tokio::test]
async fn c1_3h_lost_reply() -> Result<(), Error> {
    let path = Private::new()?;
    let store = Store::default();
    let host = path.open(store.clone(), true).await?;
    let target = crate::transport::resume::Reference {
        origin: "origin".into(),
        key: "migration-042".into(),
    };
    let none = target.resume(&host, 0, 0).await?;
    assert!(none.report.is_none() && none.cursor.is_none());
    let wrong = crate::transport::resume::Reference {
        origin: "other".into(),
        key: target.key.clone(),
    };
    assert!(wrong.resume(&host, 0, 0).await.is_err());
    host.close().await?;
    let host = path.open(store, false).await?;
    assert!(host.lookup(&target.key).await?.is_none());
    host.close().await
}
