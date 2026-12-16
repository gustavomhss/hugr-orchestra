//! D05. The observer owns the SQLite writer lock before permitting C4 to
//! start and through confirmed process death. No system or power-loss claim.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

#[path = "support/cut.rs"]
mod cut;
mod support;
use cut::{Controller, admit, binding, directory, installation, journal, marker, open, publish, request};
use fabric_runtime::admission::budget::Denial;
use fabric_runtime::execution::pipeline::Outcome;
use fabric_runtime::owner::{Admission, Error, Gate, Receipt, Status};
use hugr_fabric::{Command, Stream};
use rusqlite::Connection;
use serde_json::json;
use std::fs;
use std::io::Read;
use std::path::Path;
use std::time::Duration;
use support::binary;
use tokio::sync::mpsc;

async fn interrupted_owner(dir: &Path, control: bool) {
    let host = open(dir, 2, true).await;
    let _p7 = admit(&host, "P7").await;
    let (_, handoff) = admit(&host, "C4").await;
    marker("admitted");
    tokio::task::spawn_blocking(|| {
        let mut permit = [0u8; 1];
        std::io::stdin().read_exact(&mut permit).unwrap();
        assert_eq!(&permit, b"+");
    })
    .await
    .unwrap();
    let mut fixture = Command::new(binary("omni-fixture"));
    fixture.cwd(dir).args(["pidlog=effects", "ready", "hang"]);
    let child = handoff.launch.spawn(&fixture).unwrap();
    let mut output = child.lines().unwrap();
    let ready = output.next().await.unwrap().unwrap();
    assert_eq!(ready.stream, Stream::Stdout);
    assert_eq!(ready.text, "READY");
    if control {
        // The counterexample deliberately misses D05. It has the identical
        // effect but a confirmed attempt, so it must fail the window check.
        loop {
            let attempts = host.attempts("C4").await.unwrap();
            if !attempts.is_empty() {
                assert_eq!(attempts.len(), 1);
                assert_eq!(attempts[0].tree, child.tree_id());
                assert!(!attempts[0].stopped);
                break;
            }
            tokio::task::yield_now().await;
        }
        assert!(host.lookup("C4").await.unwrap().unwrap().live);
    }
    marker(&child.pid().to_string());
    panic!("fixture ended before the external cut: {:?}", child.wait().await);
}

fn attempts(db: &Connection) -> u64 {
    db.query_row("SELECT count(*) FROM attempt", [], |row| row.get(0))
        .unwrap()
}

fn committed(db: &Connection, key: &str) -> Receipt {
    // Corroborate the producer's reply with the committed reservation, before
    // the observer sends permission for C4 to produce its first effect.
    db.query_row(
        "SELECT owner,obligation FROM admission JOIN debit USING(obligation)
         WHERE request=?1 AND status='open' AND scope_count=1 AND scope='target'",
        [key],
        |row| {
            Ok(Receipt {
                owner: row.get(0)?,
                obligation: row.get(1)?,
                status: Status::Outstanding,
            })
        },
    )
    .unwrap()
}

async fn observe_cut(dir: &Path, control: bool, retry: bool) {
    let phase = if control { "control" } else { "exact" };
    let mut controller = Controller::start(dir, "c1_3g_d05_after_effect", phase);
    assert_eq!(controller.next().await, "admitted");
    let db = journal(dir);
    if !control {
        // No write is allowed from here through the observer's confirmation
        // of process death. The production writer can encounter SQLITE_BUSY.
        db.execute_batch("BEGIN IMMEDIATE").unwrap();
    }
    let original = binding(&db);
    let p7 = committed(&db, "P7");
    let c4 = committed(&db, "C4");
    assert_ne!(p7.obligation, c4.obligation);
    assert_eq!(attempts(&db), 0);
    assert!(!dir.join("effects").exists());
    controller.process.write(b"+").await.unwrap();
    let pid: u32 = controller.next().await.parse().unwrap();
    assert_ne!(pid, 0);
    assert_ne!(pid, controller.process.pid());
    let observed = fs::read_to_string(dir.join("effects")).unwrap();
    assert_eq!(observed.lines().count(), 1);
    assert_eq!(observed.trim().parse::<u32>().unwrap(), pid);

    let recording_suspended = !db.is_autocommit();
    let before = attempts(&db);
    assert_eq!(recording_suspended, !control);
    assert_eq!(before, u64::from(control));
    let expected_wal = cut::wal_image(dir);
    controller.interrupt().await;
    assert_eq!(!db.is_autocommit(), recording_suspended);
    if recording_suspended {
        db.execute_batch("ROLLBACK").unwrap();
    }
    // This is a fresh snapshot after releasing the observer's lock.
    assert_eq!(attempts(&db), before);
    drop(db);
    assert_eq!(cut::wal_image(dir), expected_wal);
    let mut observations = Vec::new();
    for _ in 0..2 {
        let host = open(dir, 2, false).await;
        let report = host.lookup("C4").await.unwrap().unwrap();
        assert_eq!(host.lookup("P7").await.unwrap().unwrap().receipt, p7);
        assert_eq!(report.receipt, c4);
        assert_eq!(report.started, control);
        assert_eq!(report.start_known, control);
        assert!(!report.live);
        assert_eq!(report.outcome, Outcome::Unknown);
        assert!(report.exit_code.is_none() && !report.output_available);
        let recovered = host.attempts("C4").await.unwrap();
        assert_eq!(recovered.len(), usize::from(control));
        assert!(recovered.iter().all(|a| !a.stopped));
        let (tx, mut rx) = mpsc::channel(1);
        let gate = || Gate::live("v1");
        let owner = host.owner();
        assert_eq!(owner.lookup("C4").await.unwrap(), Some(c4));
        if retry {
            assert_eq!(
                owner.submit(request("C4"), gate, tx.clone()).await.unwrap(),
                Admission::Existing(c4)
            );
        }
        assert!(!owner.settle(c4.obligation).await.unwrap());
        let denied = matches!(
            owner.submit(request("B4"),gate,tx).await,
            Err(Error::Denied(Denial::Capacity(scope))) if scope=="target"
        );
        observations.push((report, denied));
        assert!(denied);
        assert!(rx.try_recv().is_err());
        host.close().await.unwrap();
        assert_eq!(fs::read_to_string(dir.join("effects")).unwrap(), observed);
    }
    let db = journal(dir);
    let same_installation = binding(&db) == original;
    let same_obligation = committed(&db, "C4") == c4 && committed(&db, "P7") == p7;
    assert!(same_installation && same_obligation);
    let effects_after = fs::read_to_string(dir.join("effects")).unwrap().lines().count();
    if retry {
        return;
    }
    let (report, denied) = observations.last().unwrap();
    publish(
        if control { "d05-control.json" } else { "d05.json" },
        json!({
            "cut": "D05", "control": control, "request": "C4", "installation": installation(dir),
            "owner": c4.owner, "obligation": c4.obligation, "sameInstallation": same_installation,
            "sameObligation": same_obligation, "attemptsBefore": before, "attemptsAfter": attempts(&db),
            "recordingSuspended": recording_suspended, "effectPid": pid, "effects": observed.lines().count(),
            "effectsAfter": effects_after, "state": "present", "startKnown": report.start_known,
            "live": report.live, "denied": denied, "faultConfirmed": true
        }),
    );
}

#[tokio::test]
async fn c1_3g_d05_after_effect() {
    hugr_fabric::binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    if let Some((dir, phase)) = cut::role() {
        assert!(matches!(phase.as_str(), "exact" | "control"));
        interrupted_owner(&dir, phase == "control").await;
        panic!("owner should never return");
    }
    for control in [false, true] {
        let dir = directory();
        tokio::time::timeout(Duration::from_secs(45), observe_cut(&dir, control, false))
            .await
            .expect("incomplete D05 observation");
        fs::remove_dir_all(dir).unwrap();
    }
}

// Separate from qualification's single authorized submission. This case
// repeats the key after both reopenings and verifies the empty dispatch queue.
#[tokio::test]
async fn c1_3g_idempotent_retry_after_effect() {
    hugr_fabric::binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    for control in [false, true] {
        let dir = directory();
        tokio::time::timeout(Duration::from_secs(45), observe_cut(&dir, control, true))
            .await
            .expect("incomplete retry observation");
        fs::remove_dir_all(dir).unwrap();
    }
}
