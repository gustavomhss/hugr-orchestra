//! First-owner, commit and handoff evidence for the local B3 path.

mod commit;
use super::*;
use crate::admission::budget::Denial;
use crate::owner::{Admission, Gate, Status, Submission};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

struct PrivateDir(PathBuf);

impl PrivateDir {
    fn new() -> Result<Self, Error> {
        static SEQ: AtomicU64 = AtomicU64::new(0);
        let seq = SEQ.fetch_add(1, Ordering::Relaxed);
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(std::io::Error::other)?
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("fabric-{}-{stamp}-{seq}", std::process::id()));
        std::fs::create_dir(&dir)?;
        Ok(Self(dir.canonicalize()?))
    }

    fn origin(&self) -> Origin {
        Self::origin_at(self.0.clone())
    }

    fn origin_at(directory: PathBuf) -> Origin {
        Origin {
            directory,
            name: "checkout".into(),
            binding: [5; 32],
        }
    }

    async fn open(&self, opening: Opening) -> Result<Owner, Error> {
        Owner::open(self.origin(), opening, limits()).await
    }
}

impl Drop for PrivateDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn limits() -> Vec<(String, u64)> {
    vec![("target".into(), 1), ("mission".into(), 1)]
}

fn request(key: &str) -> Submission {
    Submission {
        key: key.into(),
        fingerprint: [4; 32],
        scopes: vec!["target".into(), "mission".into()],
        version: "v1".into(),
    }
}

fn live() -> Gate {
    Gate::live("v1")
}

#[tokio::test]
async fn c1_3a_one_owner() -> Result<(), Error> {
    assert!(rusqlite::version_number() >= 3_051_003);
    let dir = PrivateDir::new()?;
    let pair = tokio::join!(dir.open(Opening::Create), dir.open(Opening::Create));
    let winner = match pair {
        (Ok(owner), Err(Error::Occupied)) | (Err(Error::Occupied), Ok(owner)) => owner,
        _ => return Err(Error::Incompatible),
    };
    assert!(matches!(dir.open(Opening::Reopen).await, Err(Error::Occupied)));
    winner.close().await?;
    let mut wrong = dir.origin();
    wrong.binding[0] ^= 1;
    assert!(matches!(
        Owner::open(wrong, Opening::Reopen, limits()).await,
        Err(Error::Incompatible)
    ));
    dir.open(Opening::Reopen).await?.close().await?;
    Ok(())
}

#[tokio::test]
async fn c1_3b_commit_boundary() -> Result<(), Error> {
    let dir = PrivateDir::new()?;
    let owner = dir.open(Opening::Create).await?;
    let (tx, mut rx) = mpsc::channel(1);
    owner.call(|w| w.journal.fail_at_commit(false)).await?;
    assert!(matches!(
        owner.submit(request("B3"), live, tx.clone()).await,
        Err(Error::Storage(_))
    ));
    assert!(rx.is_empty());
    owner
        .call(|w| {
            assert_eq!(w.ledger.available("mission"), Some(0));
            assert_eq!(w.ledger.available("target"), Some(0));
            Ok(())
        })
        .await?;
    assert!(matches!(
        owner.submit(request("B4"), live, tx.clone()).await,
        Err(Error::RecoveryRequired)
    ));
    owner.close().await?;
    let reopened = dir.open(Opening::Reopen).await?;
    assert_eq!(reopened.lookup("B3").await?, None);
    assert_eq!(reopened.call(|w| w.journal.debit_count()).await?, 0);
    let Admission::Forwarded(receipt) = reopened.submit(request("B4"), live, tx).await? else {
        return Err(Error::Conflict);
    };
    assert_eq!(reopened.call(|w| w.journal.debit_count()).await?, 2);
    drop(rx.try_recv().map_err(|_| Error::Unavailable)?);
    assert!(reopened.settle(receipt.obligation).await?);
    reopened.close().await
}

#[tokio::test]
async fn c1_3e_commit_then_start() -> Result<(), Error> {
    let dir = PrivateDir::new()?;
    let owner = dir.open(Opening::Create).await?;
    let (tx, rx) = mpsc::channel(1);
    for (key, reason) in [
        ("expired", Denial::Expired),
        ("cancelled", Denial::Cancelled),
        ("moved", Denial::MissionChanged),
    ] {
        let mut committed = false;
        let gate = move || {
            let mut g = live();
            if committed {
                match key {
                    "expired" => g.expired = true,
                    "cancelled" => g.cancelled = true,
                    _ => g.version = "v3".into(),
                }
            }
            committed = true;
            g
        };
        assert!(matches!(owner.submit(request(key), gate, tx.clone()).await, Err(Error::Denied(r)) if r == reason));
        assert_eq!(owner.lookup(key).await?.map(|r| r.status), Some(Status::Prevented));
        assert!(rx.is_empty());
    }
    drop(rx);
    assert!(matches!(
        owner.submit(request("closed"), live, tx).await,
        Err(Error::NotForwarded)
    ));
    assert_eq!(owner.lookup("closed").await?.map(|r| r.status), Some(Status::Prevented));
    owner.close().await
}

#[tokio::test]
async fn dropped_reply_preserves_debit_and_never_replays() -> Result<(), Error> {
    let dir = PrivateDir::new()?;
    let owner = dir.open(Opening::Create).await?;
    let (tx, mut rx) = mpsc::channel(1);
    let (entered, pending) = oneshot::channel();
    let (resume, blocked) = std::sync::mpsc::channel();
    let mut signal = Some(entered);
    let gate = move || {
        if let Some(signal) = signal.take() {
            let _ = signal.send(());
            assert!(blocked.recv_timeout(Duration::from_secs(10)).is_ok());
        }
        live()
    };
    // Drop the reader after the worker takes the job and before SQLite commit.
    tokio::select! {
        r = pending => r.map_err(|_| Error::Unavailable)?,
        _ = owner.submit(request("B3"), gate, tx.clone()) => return Err(Error::Unavailable),
    }
    resume.send(()).map_err(|_| Error::Unavailable)?;
    let handoff = tokio::time::timeout(Duration::from_secs(5), rx.recv())
        .await
        .map_err(|_| Error::Unavailable)?
        .ok_or(Error::Unavailable)?;
    let original = owner.lookup("B3").await?.ok_or(Error::Unavailable)?;
    assert_eq!(original.status, Status::Outstanding);
    let mut conflict = request("B3");
    conflict.fingerprint[0] ^= 1;
    assert!(matches!(
        owner.submit(conflict, live, tx.clone()).await,
        Err(Error::Conflict)
    ));
    assert!(!owner.settle(original.obligation).await?);
    owner.close().await?;
    let reopened = dir.open(Opening::Reopen).await?;
    drop(handoff);
    assert!(!reopened.settle(original.obligation).await?);
    assert_eq!(
        reopened.submit(request("B3"), live, tx.clone()).await?,
        Admission::Existing(original)
    );
    assert!(matches!(
        reopened.submit(request("B4"), live, tx).await,
        Err(Error::RecoveryRequired)
    ));
    assert!(rx.is_empty());
    reopened.close().await
}

#[tokio::test]
async fn failed_retirement_cannot_fund_a_second_launch() -> Result<(), Error> {
    let dir = PrivateDir::new()?;
    let owner = dir.open(Opening::Create).await?;
    let (tx, mut rx) = mpsc::channel(1);
    let Admission::Forwarded(receipt) = owner.submit(request("B3"), live, tx.clone()).await? else {
        return Err(Error::Conflict);
    };
    drop(rx.try_recv().map_err(|_| Error::Unavailable)?);
    owner.call(|w| w.journal.fail_at_commit(true)).await?;
    assert!(matches!(owner.settle(receipt.obligation).await, Err(Error::Storage(_))));
    assert_eq!(owner.lookup("B3").await?, Some(receipt));
    owner
        .call(|w| {
            assert_eq!(w.ledger.available("mission"), Some(0));
            Ok(())
        })
        .await?;
    assert!(matches!(
        owner.submit(request("B4"), live, tx).await,
        Err(Error::RecoveryRequired)
    ));
    assert!(rx.is_empty());
    owner.close().await
}

#[tokio::test]
async fn c1_3b_sqlite_full_cannot_publish_a_partial_debit() -> Result<(), Error> {
    let dir = PrivateDir::new()?;
    let owner = dir.open(Opening::Create).await?;
    // Exercise the SQLite pager's own FULL path without consuming the host
    // disk. The fault fires inside a real debit transaction.
    owner
        .call(|worker| {
            let db = &worker.journal.connection;
            db.execute_batch(
                "CREATE TABLE spill(data BLOB);
             CREATE TEMP TRIGGER fill_after_debit AFTER INSERT ON main.debit
             BEGIN INSERT INTO spill(data) VALUES(zeroblob(65536)); END;",
            )?;
            let pages: i64 = db.query_row("PRAGMA page_count", [], |r| r.get(0))?;
            let cap: i64 = db.query_row(&format!("PRAGMA max_page_count={pages}"), [], |r| r.get(0))?;
            assert_eq!(pages, cap);
            Ok(())
        })
        .await?;
    let (tx, rx) = mpsc::channel(1);
    let result = owner.submit(request("full"), live, tx).await;
    assert!(
        matches!(result,Err(Error::Storage(error)) if error.sqlite_error_code()==Some(rusqlite::ErrorCode::DiskFull))
    );
    assert!(rx.is_empty());
    owner.close().await?;
    let reopened = dir.open(Opening::Reopen).await?;
    assert!(reopened.lookup("full").await?.is_none());
    assert_eq!(reopened.call(|worker| worker.journal.debit_count()).await?, 0);
    reopened.close().await
}

#[tokio::test]
async fn checkpoint_and_wal_reuse_keep_prior_obligations() -> Result<(), Error> {
    let dir = PrivateDir::new()?;
    let owner = dir.open(Opening::Create).await?;
    let (tx, mut rx) = mpsc::channel(1);
    let Admission::Forwarded(first) = owner.submit(request("before"), live, tx.clone()).await? else {
        return Err(Error::Conflict);
    };
    drop(rx.try_recv().map_err(|_| Error::Unavailable)?);
    assert!(owner.settle(first.obligation).await?);
    owner
        .call(|worker| {
            let db = &worker.journal.connection;
            let enabled: i64 = db.query_row("PRAGMA wal_autocheckpoint", [], |r| r.get(0))?;
            assert!(enabled > 0);
            let state: (i64, i64, i64) = db.query_row("PRAGMA wal_checkpoint(RESTART)", [], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })?;
            assert_eq!(state.0, 0);
            assert!(state.1 > 0);
            assert_eq!(state.1, state.2);
            Ok(())
        })
        .await?;
    let Admission::Forwarded(second) = owner.submit(request("after"), live, tx).await? else {
        return Err(Error::Conflict);
    };
    assert!(second.obligation > first.obligation);
    let pending = rx.try_recv().map_err(|_| Error::Unavailable)?;
    owner.close().await?;
    drop(pending);
    let reopened = dir.open(Opening::Reopen).await?;
    assert_eq!(
        reopened.lookup("before").await?.map(|r| r.status),
        Some(Status::Prevented)
    );
    assert_eq!(reopened.lookup("after").await?, Some(second));
    assert!(!reopened.settle(second.obligation).await?);
    reopened.close().await
}
