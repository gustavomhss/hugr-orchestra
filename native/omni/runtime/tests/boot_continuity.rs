//! Reopen on the same test host. A current boot observation or its absence
//! never proves a new boot. No claim about hardware identity or power loss.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

mod support;
use fabric_runtime::admission::budget::Denial;
use fabric_runtime::owner::{Admission, Boot, Error, Gate, Item, Managed, PrivateStore, Status, Submission};
use std::fs;
use std::path::Path;
use std::time::Duration;
use support::{FixtureStore, binary};
use tokio::sync::mpsc;

struct Store(FixtureStore, Option<Boot>);

impl PrivateStore for Store {
    fn boot(&self) -> Option<Boot> {
        self.1.clone()
    }
    fn load(&self, item: Item) -> Result<Option<Vec<u8>>, Error> {
        self.0.load(item)
    }
    fn create(&self, item: Item, bytes: &[u8]) -> Result<(), Error> {
        self.0.create(item, bytes)
    }
    fn activate(&self, bytes: &[u8; 34]) -> Result<(), Error> {
        self.0.activate(bytes)
    }
}

#[cfg(target_os = "linux")]
async fn sample(target: String) -> Option<Boot> {
    Some(
        tokio::task::spawn_blocking(move || Boot::linux(target))
            .await
            .unwrap()
            .unwrap(),
    )
}

#[cfg(target_os = "macos")]
async fn sample(target: String) -> Option<Boot> {
    // Fetch only the boot session. The sample does not leave this fixture.
    let result = hugr_fabric::Command::new("/usr/sbin/sysctl")
        .args(["-n", "kern.bootsessionuuid"])
        .timeout(Duration::from_secs(10))
        .run()
        .await
        .unwrap();
    assert!(result.exit.success());
    Some(Boot::qualified(target, result.stdout.to_string().trim_end()).unwrap())
}

#[cfg(windows)]
async fn sample(target: String) -> Option<Boot> {
    // BOOT3 stays disabled even if the host supplies a well-formed UUID.
    assert!(matches!(
        Boot::qualified(target, "12345678-abcd-abcd-abcd-abcdef123456"),
        Err(Error::Incompatible)
    ));
    None
}

async fn open(dir: &Path, boot: Option<Boot>, create: bool) -> Managed {
    let store = Store(FixtureStore(dir.into()), boot);
    Managed::with_store(dir.into(), "boot".into(), 2, store, create)
        .await
        .unwrap()
}

fn request(key: &str) -> Submission {
    Submission {
        key: key.into(),
        version: "v1".into(),
        fingerprint: [7; 32],
        scopes: vec!["target".into()],
    }
}

async fn exercise(dir: &Path) {
    // This test controller stays alive on the same local target for both
    // openings. The identity is independent of the origin and its path.
    let mut target = [0; 16];
    getrandom::fill(&mut target).unwrap();
    let target = format!("controller-{:032x}", u128::from_be_bytes(target));
    let mut receipts = Vec::new();
    for key in ["P7", "C4"] {
        let host = open(dir, sample(target.clone()).await, receipts.is_empty()).await;
        let (tx, mut rx) = mpsc::channel(1);
        let Admission::Forwarded(receipt) = host
            .owner()
            .submit(request(key), || Gate::live("v1"), tx)
            .await
            .unwrap()
        else {
            panic!("expected a fresh admission")
        };
        let pending = rx.try_recv().unwrap();
        assert_eq!(receipt.status, Status::Outstanding);
        receipts.push((key, receipt));
        host.close().await.unwrap();
        drop(pending);
    }
    for proof in [sample(target).await, None] {
        let host = open(dir, proof, false).await;
        for &(key, receipt) in &receipts {
            let report = host.lookup(key).await.unwrap().unwrap();
            assert_eq!(report.receipt, receipt);
            assert!(!report.live && !report.start_known);
            assert!(!host.owner().settle(receipt.obligation).await.unwrap());
        }
        let (tx, mut rx) = mpsc::channel(1);
        assert!(matches!(
            host.owner().submit(request("probe"),||Gate::live("v1"),tx).await,
            Err(Error::Denied(Denial::Capacity(scope))) if scope=="target"
        ));
        assert!(rx.try_recv().is_err());
        host.close().await.unwrap();
    }
    let db =
        rusqlite::Connection::open_with_flags(dir.join("runtime.sqlite3"), rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
            .unwrap();
    let counts: (u64, u64, u64) = db
        .query_row(
            "SELECT count(*),count(DISTINCT destination),count(DISTINCT token) FROM boot",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap();
    assert_eq!(counts, if cfg!(windows) { (0, 0, 0) } else { (2, 1, 1) });
}

#[tokio::test]
async fn same_or_missing_boot_proof_never_reclaims_capacity() {
    hugr_fabric::binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).unwrap();
    let dir = std::env::temp_dir().join(format!("fabric-boot-{:032x}", u128::from_be_bytes(nonce)));
    fs::create_dir(&dir).unwrap();
    tokio::time::timeout(Duration::from_secs(45), exercise(&dir.canonicalize().unwrap()))
        .await
        .expect("incomplete boot observation");
    fs::remove_dir_all(dir).unwrap();
}
