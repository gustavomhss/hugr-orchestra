//! Exercise the real owner, durable waiting keys and slot policy without running commands.
use super::*;
use crate::admission::budget::Budget;
use crate::owner::{Error, Opening, Origin, Owner};
use std::time::Duration;

struct Store(Origin);
impl Drop for Store {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0.directory);
    }
}

fn temp() -> Result<Store, Error> {
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).map_err(|_| Error::Unavailable)?;
    let path = std::env::temp_dir().join(format!("fabric-queue-{:032x}", u128::from_be_bytes(nonce)));
    std::fs::create_dir(&path)?;
    let mut store = Store(Origin {
        directory: path,
        name: "test".into(),
        binding: [3; 32],
    });
    store.0.directory = store.0.directory.canonicalize()?;
    Ok(store)
}

fn task(key: &str, scopes: &[&str]) -> Submission {
    Submission {
        key: key.into(),
        scopes: scopes.iter().map(|s| s.to_string()).collect(),
        version: "1".into(),
        fingerprint: [2; 32],
    }
}
fn gate() -> Gate {
    Gate::live("1")
}

#[tokio::test]
async fn c1_2d_old_request() -> Result<(), Error> {
    let store = temp()?;
    let owner = Owner::open(
        store.0.clone(),
        Opening::Create,
        vec![("host".into(), 1), ("space".into(), 1)],
    )
    .await?;
    let (tx, mut rx) = mpsc::channel(3);
    let first = owner
        .enqueue(task("busy", &["space"]), gate, tx.clone(), Options::default())
        .await?;
    let Status::Admitted(receipt) = first.borrow().clone() else {
        return Err(Error::Conflict);
    };
    drop(rx.try_recv().map_err(|_| Error::NotForwarded)?);
    let oldest = owner
        .enqueue(task("old", &["host", "space"]), gate, tx.clone(), Options::default())
        .await?;
    let next = owner
        .enqueue(task("new", &["host"]), gate, tx.clone(), Options::default())
        .await?;
    assert_eq!(*oldest.borrow(), Status::Queued(Reason::Capacity("space".into())));
    assert_eq!(*next.borrow(), Status::Queued(Reason::Older("host".into())));
    assert!(owner.settle(receipt.obligation).await?);
    let Status::Admitted(original) = oldest.borrow().clone() else {
        return Err(Error::Conflict);
    };
    assert!(matches!(*next.borrow(), Status::Queued(_)));
    drop(rx.try_recv().map_err(|_| Error::NotForwarded)?);
    owner.update_pressure(Pressure::Critical(Signal::Memory)).await?;
    assert!(owner.settle(original.obligation).await?);
    assert_eq!(
        *next.borrow(),
        Status::Queued(Reason::Pressure(Pressure::Critical(Signal::Memory)))
    );
    assert!(owner.cancel_queued("new").await?);
    assert_eq!(*next.borrow(), Status::Denied(Denial::Cancelled));
    owner.update_pressure(Pressure::Normal).await?;
    assert!(rx.is_empty());
    owner.close().await?;
    Ok(())
}

#[tokio::test]
async fn mission_budget_and_withdrawal_survive_reopen() -> Result<(), Error> {
    let store = temp()?;
    let limits = vec![("host".into(), 3)];
    let owner = Owner::open(store.0.clone(), Opening::Create, limits.clone()).await?;
    let budget = Budget {
        reserved_interactive: 1,
        ..Budget::slots(2)
    };
    owner
        .create_mission_with_budget("M42".into(), "mobile".into(), budget)
        .await?;
    let session = owner
        .create_session("S".into(), "checkout".into(), Some("M42".into()))
        .await?;
    let (tx, mut rx) = mpsc::channel(2);
    let opts = Options {
        session: Some("S".into()),
        ..Options::default()
    };
    let first = owner
        .enqueue(task("first", &["host"]), gate, tx.clone(), opts.clone())
        .await?;
    let second = owner.enqueue(task("second", &["host"]), gate, tx.clone(), opts).await?;
    assert_eq!(*second.borrow(), Status::Queued(Reason::Capacity("mission.M42".into())));
    owner.bind_session(session.id, session.version, None).await?;
    assert_eq!(*second.borrow(), Status::Denied(Denial::MissionChanged));
    let Status::Admitted(receipt) = first.borrow().clone() else {
        return Err(Error::Conflict);
    };
    drop(rx.try_recv().map_err(|_| Error::NotForwarded)?);
    assert!(owner.settle(receipt.obligation).await?);
    owner.close().await?;
    let owner = Owner::open(store.0.clone(), Opening::Reopen, limits).await?;
    assert_eq!(
        owner.queue_status("second").await?,
        Some(Status::Denied(Denial::MissionChanged))
    );
    let old = owner
        .admitted_session(receipt.obligation)
        .await?
        .ok_or(Error::Conflict)?;
    assert_eq!(old.mission.as_deref(), Some("M42"));
    assert_eq!(owner.session("S").await?.ok_or(Error::Conflict)?.mission, None);
    assert!(
        owner
            .resources()
            .await?
            .iter()
            .any(|b| b.scope == "mission.M42" && b.budget == budget && b.used == 0)
    );
    owner.close().await?;
    Ok(())
}

#[tokio::test]
async fn observer_drop_does_not_renew_deadline() -> Result<(), Error> {
    let store = temp()?;
    let owner = Owner::open(store.0.clone(), Opening::Create, vec![("host".into(), 1)]).await?;
    let (tx, rx) = mpsc::channel(1);
    owner.update_pressure(Pressure::High(Signal::Load)).await?;
    let opts = Options {
        deadline: Instant::now().checked_add(Duration::from_millis(100)),
        ..Options::default()
    };
    drop(owner.enqueue(task("B3", &["host"]), gate, tx.clone(), opts).await?);
    let mut again = owner
        .enqueue(task("B3", &["host"]), gate, tx, Options::default())
        .await?;
    let done = tokio::time::timeout(
        Duration::from_secs(10),
        again.wait_for(|s| !matches!(s, Status::Queued(_))),
    )
    .await
    .map_err(|_| Error::Unavailable)?
    .map_err(|_| Error::Unavailable)?
    .clone();
    assert_eq!(done, Status::Denied(Denial::Expired));
    owner.update_pressure(Pressure::Normal).await?;
    assert!(rx.is_empty());
    owner.close().await?;
    Ok(())
}

#[tokio::test]
async fn session_policy_is_restored_and_constrains_every_debit() -> Result<(), Error> {
    use crate::admission::budget::Reservation;
    use crate::state::identity::SessionPolicy;
    use std::num::NonZeroU64;
    let store = temp()?;
    let limits = vec![("host".into(), 4)];
    let owner = Owner::open(store.0.clone(), Opening::Create, limits.clone()).await?;
    let policy = SessionPolicy {
        budget: Some(Budget {
            slots: 3,
            reserved_interactive: 1,
            cpu_units: Some(4),
            memory_bytes: Some(2048),
        }),
        interactive: Some(true),
        independent: true,
    };
    let create = || ("checks".to_string(), "Checks".to_string());
    let (id, name) = create();
    assert!(matches!(
        owner.create_session_with_policy(id, name, None, policy).await,
        Err(Error::Denied(Denial::UnsupportedLimit))
    ));
    let (id, name) = create();
    let session = owner
        .create_persistent_session_with_policy(id, name, None, policy)
        .await?;
    owner.close().await?;
    let owner = Owner::open(store.0.clone(), Opening::Reopen, limits).await?;
    assert_eq!(owner.session_policy(&session.id).await?, Some(policy));
    let opts = Options {
        session: Some(session.id),
        ..Options::default()
    };
    let charge = Reservation {
        cpu: NonZeroU64::new(3),
        memory: NonZeroU64::new(1024),
        ..Reservation::default()
    };
    let (tx, mut rx) = mpsc::channel(2);
    let first = owner
        .enqueue_reserved(task("R1", &["host"]), gate, tx.clone(), opts.clone(), charge.clone())
        .await?;
    let Status::Admitted(receipt) = first.borrow().clone() else {
        return Err(Error::Unavailable);
    };
    let second = owner
        .enqueue_reserved(task("R2", &["host"]), gate, tx, opts, charge)
        .await?;
    assert_eq!(
        *second.borrow(),
        Status::Queued(Reason::Capacity("session.checks".into()))
    );
    for balance in owner.resources().await? {
        assert_eq!((balance.used, balance.cpu_units, balance.memory_bytes), (1, 3, 1024));
    }
    assert!(owner.cancel_queued("R2").await?);
    drop(rx.try_recv().map_err(|_| Error::Unavailable)?);
    assert!(owner.settle(receipt.obligation).await?);
    assert!(
        owner
            .resources()
            .await?
            .iter()
            .all(|b| b.used == 0 && b.cpu_units == 0 && b.memory_bytes == 0)
    );
    owner.close().await
}
