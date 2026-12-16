//! Reference recovery under marker-controlled faults, no system-wide side effects.

mod decision;
mod service_output;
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

#[cfg(unix)]
async fn pair() -> Result<(tokio::net::UnixStream, tokio::net::UnixStream), Error> {
    Ok(tokio::net::UnixStream::pair()?)
}

#[cfg(windows)]
async fn pair() -> Result<
    (
        tokio::net::windows::named_pipe::NamedPipeServer,
        tokio::net::windows::named_pipe::NamedPipeClient,
    ),
    Error,
> {
    use tokio::net::windows::named_pipe::{ClientOptions, ServerOptions};
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).map_err(|_| Error::Unavailable)?;
    let name = format!(r"\\.\pipe\fabric-ci-{:032x}", u128::from_be_bytes(nonce));
    let server = ServerOptions::new()
        .reject_remote_clients(true)
        .first_pipe_instance(true)
        .create(&name)?;
    let client = ClientOptions::new().open(&name)?;
    server.connect().await?;
    Ok((server, client))
}

#[tokio::test]
async fn host_owns_native_channel_and_read_grant_never_stops_work() -> Result<(), Error> {
    use crate::state::control::{Participant, Rights};
    use crate::transport::{
        link::{Client, Link},
        resume::Reference,
    };
    use hugr_fabric::CancellationToken;
    let path = Private::new()?;
    let owner = Arc::new(path.open(Store::default(), true).await?);
    let (tx, mut rx) = mpsc::channel(1);
    let request = Submission {
        key: "B3".into(),
        fingerprint: [1; 32],
        version: "v1".into(),
        scopes: vec!["target".into()],
    };
    let Admission::Forwarded(receipt) = owner.owner().submit(request, || Gate::live("v1"), tx).await? else {
        return Err(Error::Unavailable);
    };
    let handoff = rx.try_recv().map_err(|_| Error::Unavailable)?;
    let scenario = async {
        for connection in 1..=2 {
            let (server, client) = pair().await?;
            let reference = Reference {
                origin: "origin".into(),
                key: "B3".into(),
            };
            let rights = Rights {
                observe: true,
                stop: connection == 2,
                ..Default::default()
            };
            let actor = Participant {
                id: format!("client-{connection}"),
                connection,
            };
            let revoked = CancellationToken::new();
            let link = Link::authorized(owner.clone(), reference.clone(), actor, rights, server, revoked.clone())?;
            let service = tokio::spawn(link.serve());
            let mut client = Client::connect(client, &reference, connection).await?;
            let result = client.lookup().await?.ok_or(Error::Unavailable)?;
            assert_eq!(result.receipt, receipt);
            if connection == 1 {
                assert!(client.stop().await.is_err());
                assert!(service.await.map_err(|_| Error::Unavailable)?.is_err());
                assert!(!handoff.custody.snapshot().cancel_requested);
            } else {
                assert!(client.stop().await?);
                client.close().await?;
                service.await.map_err(|_| Error::Unavailable)??;
                assert!(handoff.custody.snapshot().cancel_requested);
            }
            assert!(revoked.is_cancelled());
        }
        Ok::<(), Error>(())
    };
    tokio::time::timeout(Duration::from_secs(10), scenario)
        .await
        .map_err(|_| Error::Unavailable)??;
    drop(handoff);
    assert!(owner.owner().settle(receipt.obligation).await?);
    Arc::try_unwrap(owner).map_err(|_| Error::Occupied)?.close().await
}

#[tokio::test]
async fn history_uses_the_original_binding_across_reopen() -> Result<(), Error> {
    let path = Private::new()?;
    let store = Store::default();
    let host = path.open(store.clone(), true).await?;
    let owner = host.owner();
    owner.create_mission("M42".into(), "restore".into()).await?;
    let session = owner
        .create_session("S7".into(), "check".into(), Some("M42".into()))
        .await?;
    let options = RunOptions {
        session: Some("S7".into()),
        ..Default::default()
    };
    let prepared = host
        .prepare("R8", options, None, &ExecOptions::default(), |h| {
            h.field("operation", b"test")
        })
        .await?;
    let (receipt, handoff) = prepared.admit(1).await?;
    assert!(handoff.is_some());
    drop(handoff);
    assert!(owner.settle(receipt.obligation).await?);
    let original = session.version;
    owner.bind_session(session.id.clone(), original.clone(), None).await?;
    host.close().await?;
    let host = path.open(store, false).await?;
    let binding = host.request_session("R8").await?.ok_or(Error::Unavailable)?;
    assert_eq!(binding, ("S7".into(), Some("M42".into()), original));
    let records = host.session_requests("S7", 0, 1).await?;
    assert_eq!(records.len(), 1);
    assert_eq!(records[0].0, "R8");
    assert_eq!(records[0].1.receipt.status, Status::Prevented);
    assert!(records[0].1.start_known);
    assert!(host.session_requests("S7", receipt.obligation, 1).await?.is_empty());
    assert!(host.session_requests("S7", 0, 0).await.is_err());
    host.close().await
}

#[tokio::test]
async fn unresolved_reservation_survives_reopen_in_full() -> Result<(), Error> {
    use crate::admission::budget::{Limit, Reservation};
    use std::num::NonZeroU64;
    let path = Private::new()?;
    let store = Store::default();
    let host = path.open(store.clone(), true).await?;
    let limits = ExecOptions {
        reservation: Reservation {
            cpu: NonZeroU64::new(3),
            memory: NonZeroU64::new(u64::MAX),
            limits: vec![Limit::ObserveRss],
            ..Default::default()
        },
        ..Default::default()
    };
    let prepared = host
        .prepare("reserved", RunOptions::default(), None, &limits, |h| {
            h.field("test", &[])
        })
        .await?;
    let (receipt, work) = prepared.admit(1).await?;
    assert!(work.is_some());
    assert!(host.key_for_attempt(receipt.owner, receipt.obligation).await?.is_none());
    host.close().await?;
    drop(work);
    let reopened = path.open(store, false).await?;
    reopened
        .owner()
        .call(|w| {
            let balances = w.ledger.balances();
            assert_eq!(balances.len(), 1);
            assert_eq!(balances[0].used, 1);
            assert_eq!(balances[0].cpu_units, 3);
            assert_eq!(balances[0].memory_bytes, u64::MAX);
            Ok(())
        })
        .await?;
    reopened.close().await
}

#[tokio::test]
async fn unsupported_guarantee_does_not_create_a_debit() -> Result<(), Error> {
    use crate::admission::budget::{Denial, Limit, Reservation};
    let path = Private::new()?;
    let host = path.open(Store::default(), true).await?;
    let options = ExecOptions {
        reservation: Reservation {
            limits: vec![Limit::ObserveCpuMs],
            ..Default::default()
        },
        ..Default::default()
    };
    let result = host
        .execute_with(
            "unsupported",
            hugr_fabric::Command::new("unused"),
            b"unused",
            RunOptions::default(),
            None,
            options,
        )
        .await;
    assert!(matches!(result, Err(Error::Denied(Denial::UnsupportedLimit))));
    assert!(host.lookup("unsupported").await?.is_none());
    host.close().await
}
