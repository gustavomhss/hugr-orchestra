//! Disposable owner processes at the private-store, result and replacement boundaries.
//! The store is a test adapter. No OS vault, system reset or power claim.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

#[path = "support/cut.rs"]
mod cut;
mod support;
#[path = "support/wal.rs"]
mod wal;
use cut::{Controller, admit, binding, directory, installation, journal, marker, open, publish, request};
use fabric_runtime::admission::budget::Denial;
use fabric_runtime::execution::pipeline::Outcome;
use fabric_runtime::owner::{Boot, Error, Gate, Item, Managed, PrivateStore, Status};
use hugr_fabric::Command;
use serde_json::json;
use std::fs;
use std::io::Write;
use std::path::Path;
use std::time::Duration;
use support::{FixtureStore, binary};
use tokio::sync::mpsc;

const TEST: &str = "c1_3g_process_boundaries";

struct InterruptedStore {
    inner: FixtureStore,
    phase: String,
}

// Only a disposable worker ever parks. The separate controller never
// permits the operation to proceed through this barrier.
fn hold(phase: &str) -> ! {
    marker(phase);
    loop {
        std::thread::park();
    }
}

impl PrivateStore for InterruptedStore {
    fn boot(&self) -> Option<Boot> {
        if self.phase == "D08-restoring" {
            // The journal has confirmed this generation and validated the
            // installation. The ledger has not yet restored its pending debits.
            hold(&self.phase);
        }
        None
    }
    fn load(&self, item: Item) -> Result<Option<Vec<u8>>, Error> {
        self.inner.load(item)
    }

    fn create(&self, item: Item, bytes: &[u8]) -> Result<(), Error> {
        assert_ne!(self.phase, "D08-restoring");
        self.inner.create(item, bytes)?;
        if item == Item::Reference && self.phase == "D01" {
            hold(&self.phase);
        }
        Ok(())
    }

    fn activate(&self, bytes: &[u8; 34]) -> Result<(), Error> {
        assert!(matches!(self.phase.as_str(), "D02-before" | "D02-after"));
        let staged = self.inner.0.join("fixture.staging");
        let mut file = fs::File::create_new(&staged)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        if self.phase == "D02-before" {
            hold(&self.phase);
        }
        fs::rename(staged, self.inner.0.join("fixture.ref"))?;
        hold(&self.phase)
    }
}

async fn activation(dir: &Path, phase: &str) {
    let mut controller = Controller::start(dir, TEST, phase);
    assert_eq!(controller.next().await, phase);
    let store = FixtureStore(dir.into());
    let before = store.load(Item::Reference).unwrap().unwrap();
    assert_eq!(before.len(), 34);
    let active = phase == "D02-after";
    assert_eq!(before[1], if active { 2 } else { 1 });
    let comparison = store.load(Item::Comparison).unwrap();
    let initial = if phase == "D01" {
        assert!(comparison.is_none());
        assert!(!dir.join("runtime.sqlite3").exists());
        None
    } else {
        assert!(comparison.is_some());
        Some(binding(&journal(dir)))
    };
    controller.interrupt().await;
    if !active {
        // Consultation alone cannot complete a pending activation.
        assert!(
            Managed::with_store(dir.into(), installation(dir).into(), 1, FixtureStore(dir.into()), false)
                .await
                .is_err()
        );
        assert!(store.load(Item::Reference).unwrap().as_ref() == Some(&before));
    }
    let host = open(dir, 1, !active).await;
    assert!(host.lookup("C4").await.unwrap().is_none());
    host.close().await.unwrap();
    let after = store.load(Item::Reference).unwrap().unwrap();
    assert_eq!(&after[..2], &[1, 2]);
    assert!(before[2..] == after[2..]);
    if let Some(previous) = comparison {
        assert!(store.load(Item::Comparison).unwrap().as_ref() == Some(&previous));
    }
    if let Some(previous) = initial {
        assert!(binding(&journal(dir)) == previous);
    }
    assert!(!dir.join("effects").exists());
    open(dir, 1, false).await.close().await.unwrap();
    publish(
        &format!("{}.json", phase.to_lowercase()),
        json!({
            "cut": &phase[..3], "phase":phase, "installation":installation(dir),
            "faultConfirmed":true, "sameInstallation":true, "reference":"active", "effects":0
        }),
    );
}

async fn full(host: &Managed) {
    let (tx, mut rx) = mpsc::channel(1);
    assert!(matches!(
        host.owner().submit(request("probe-blocked"),||Gate::live("v1"),tx).await,
        Err(Error::Denied(Denial::Capacity(scope))) if scope == "target"
    ));
    assert!(rx.try_recv().is_err());
}

async fn execute(host: &Managed, dir: &Path, key: &str, code: u32) {
    let mut command = Command::new(binary("omni-fixture"));
    command
        .cwd(dir)
        .arg(format!("pidlog={key}.effects"))
        .arg(format!("exit={code}"));
    let result = host
        .execute_with(
            key,
            command,
            key.as_bytes(),
            Default::default(),
            None,
            Default::default(),
        )
        .await
        .unwrap();
    assert_eq!(result.receipt.status, Status::Cleaned);
    assert_eq!(result.exit_code, Some(code));
    assert_eq!(
        result.outcome,
        if code == 0 { Outcome::Success } else { Outcome::Failure }
    );
}

async fn interrupted(dir: &Path, phase: &str) {
    if matches!(phase, "D01" | "D02-before" | "D02-after" | "D08-restoring") {
        let store = InterruptedStore {
            inner: FixtureStore(dir.into()),
            phase: phase.into(),
        };
        let _ = Managed::with_store(dir.into(), installation(dir).into(), 1, store, phase != "D08-restoring")
            .await
            .unwrap();
        panic!("activation returned before cut");
    }
    let slots = if phase.starts_with("D07") { 2 } else { 1 };
    let host = open(dir, slots, phase != "D08-replacement").await;
    match phase {
        "D07-checkpoint" | "D07-reuse" => wal::interrupted(dir, phase, &host).await,
        "D06" => execute(&host, dir, "C4", 7).await,
        "D08-retired" => execute(&host, dir, "P7", 0).await,
        "D08" | "D08-replacement" => {
            if phase == "D08" {
                execute(&host, dir, "P7", 0).await;
            } else {
                let p7 = host.lookup("P7").await.unwrap().unwrap();
                assert_eq!(p7.receipt.status, Status::Cleaned);
                assert_eq!(p7.outcome, Outcome::Success);
                assert!(!host.owner().settle(p7.receipt.obligation).await.unwrap());
            }
            let (_, handoff) = admit(&host, "C4").await;
            let mut fixture = Command::new(binary("omni-fixture"));
            fixture.cwd(dir).args(["pidlog=C4.effects", "ready", "hang"]);
            let child = handoff.launch.spawn(&fixture).unwrap();
            let mut output = child.lines().unwrap();
            assert_eq!(output.next().await.unwrap().unwrap().text, "READY");
            loop {
                let attempts = host.attempts("C4").await.unwrap();
                if !attempts.is_empty() {
                    assert_eq!(attempts.len(), 1);
                    assert_eq!(attempts[0].tree, child.tree_id());
                    break;
                }
                tokio::task::yield_now().await;
            }
            full(&host).await;
            marker(phase);
            panic!("replacement exited early: {:?}", child.wait().await);
        }
        _ => panic!("unplanned cut"),
    }
    marker(phase);
    std::future::pending::<()>().await;
}

fn effects(dir: &Path, key: &str) -> String {
    let text = fs::read_to_string(dir.join(format!("{key}.effects"))).unwrap();
    assert_eq!(text.lines().count(), 1);
    assert_ne!(text.trim().parse::<u32>().unwrap(), 0);
    text
}

async fn recovery(dir: &Path, phase: &str) {
    let replacement = phase.starts_with("D08");
    let mut first = Controller::start(dir, TEST, phase);
    assert_eq!(first.next().await, phase);
    let before = effects(dir, "C4");
    let p7 = replacement.then(|| effects(dir, "P7"));
    let db = journal(dir);
    let original = binding(&db);
    let (owner, obligation, tree): (u64, u64, String) = db
        .query_row(
            "SELECT owner,obligation,tree FROM admission JOIN attempt USING(obligation) WHERE request='C4'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap();
    drop(db);
    let wal = cut::wal_image(dir);
    first.interrupt().await;
    assert_eq!(cut::wal_image(dir), wal);

    if phase == "D08" {
        let mut second = Controller::start(dir, TEST, "D08-restoring");
        assert_eq!(second.next().await, "D08-restoring");
        let db = journal(dir);
        assert!(binding(&db) == original);
        let generation: u64 = db.query_row("SELECT generation FROM origin", [], |r| r.get(0)).unwrap();
        assert_eq!(generation, owner + 1);
        assert_eq!(effects(dir, "C4"), before);
        let wal = cut::wal_image(dir);
        second.interrupt().await;
        drop(db);
        assert_eq!(cut::wal_image(dir), wal);
    }
    let host = open(dir, 1, false).await;
    let report = host.lookup("C4").await.unwrap().unwrap();
    assert!(report.started && report.start_known && !report.live && !report.output_available);
    assert_eq!(report.receipt.owner, owner);
    assert_eq!(report.receipt.obligation, obligation);
    let attempts = host.attempts("C4").await.unwrap();
    assert_eq!(attempts.len(), 1);
    assert_eq!(attempts[0].tree, tree);
    assert_eq!(attempts[0].stopped, !replacement);
    if let Some(p7) = p7 {
        let retired = host.lookup("P7").await.unwrap().unwrap();
        assert_eq!(retired.receipt.status, Status::Cleaned);
        assert_eq!(retired.outcome, Outcome::Success);
        assert_eq!(effects(dir, "P7"), p7);
        assert!(retired.receipt.obligation < obligation);
        assert!(!host.owner().settle(retired.receipt.obligation).await.unwrap());
        assert!(!host.owner().settle(obligation).await.unwrap());
        assert_eq!(report.receipt.status, Status::Outstanding);
        assert_eq!(report.outcome, Outcome::Unknown);
        full(&host).await;
    } else {
        assert_eq!(report.receipt.status, Status::Cleaned);
        assert_eq!(report.exit_code, Some(7));
        assert_eq!(report.outcome, Outcome::Failure);
        let (probe, handoff) = admit(&host, "probe").await;
        full(&host).await;
        drop(handoff);
        assert!(host.owner().settle(probe.obligation).await.unwrap());
        assert!(!host.owner().settle(probe.obligation).await.unwrap());
    }
    host.close().await.unwrap();
    assert!(binding(&journal(dir)) == original);
    assert_eq!(effects(dir, "C4"), before);
    if phase == "D08-replacement" {
        return;
    }
    publish(
        &format!("{}.json", phase.to_lowercase()),
        json!({
            "cut":phase, "installation":installation(dir), "owner":owner, "obligation":obligation,
            "request":"C4", "interruptions":if replacement {2} else {1},
            "live":report.live, "exitCode":report.exit_code, "sameInstallation":true, "sameObligation":true,
            "effects":1,"effectsAfter":1,"denied":true, "faultConfirmed":true
        }),
    );
}

#[tokio::test]
async fn c1_3g_process_boundaries() {
    hugr_fabric::binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    if let Some((dir, phase)) = cut::role() {
        interrupted(&dir, &phase).await;
        panic!("owner should never return");
    }
    for phase in [
        "D01",
        "D02-before",
        "D02-after",
        "D06",
        "D07-checkpoint",
        "D07-reuse",
        "D08",
    ] {
        let dir = directory();
        tokio::time::timeout(Duration::from_secs(60), async {
            match phase {
                "D07-checkpoint" | "D07-reuse" => wal::observe(&dir, phase).await,
                "D06" | "D08" => recovery(&dir, phase).await,
                _ => activation(&dir, phase).await,
            }
        })
        .await
        .expect("incomplete process cut observation");
        fs::remove_dir_all(dir).unwrap();
    }
}

// Complement the cut inside ledger restoration. In this ordering the first
// recovery finishes before C4 is submitted, as in the observer's D08 example.
#[tokio::test]
async fn replacement_after_first_recovery_survives_a_second_loss() {
    hugr_fabric::binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    let dir = directory();
    tokio::time::timeout(Duration::from_secs(60), async {
        let mut initial = Controller::start(&dir, TEST, "D08-retired");
        assert_eq!(initial.next().await, "D08-retired");
        let p7 = effects(&dir, "P7");
        let original = binding(&journal(&dir));
        assert!(!dir.join("C4.effects").exists());
        let wal = cut::wal_image(&dir);
        initial.interrupt().await;
        assert_eq!(cut::wal_image(&dir), wal);
        recovery(&dir, "D08-replacement").await;
        assert_eq!(effects(&dir, "P7"), p7);
        assert!(binding(&journal(&dir)) == original);
    })
    .await
    .expect("incomplete replacement recovery");
    fs::remove_dir_all(dir).unwrap();
}
