//! D05 process cut. The outer harness observes a real effect before interrupting
//! the owner, then consults the same origin twice. No power-loss claim.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use fabric_runtime::admission::budget::Denial;
use fabric_runtime::owner::{Admission, Error, Gate, Item, Managed, PrivateStore, Status, Submission};
use hugr_fabric::{Command, Reason, Stream, binding};
use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::sync::mpsc;

const ROLE: &str = "FABRIC_D05_FIXTURE_DIRECTORY";
const MARKER: &str = "FABRIC_D05_AFTER_EFFECT";

// The harness owns this isolated test directory across both processes. This
// exercises SQLite recovery independently of any machine's Keychain setup.
struct FixtureStore(PathBuf);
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

fn binary(name: &str) -> PathBuf {
    let exe = std::env::current_exe().unwrap();
    let profile = exe.parent().and_then(Path::parent).unwrap();
    let path = profile.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
    assert!(path.is_file(), "CI must build {}", path.display());
    path
}

fn request(key: &str) -> Submission {
    Submission {
        key: key.into(),
        version: "v1".into(),
        fingerprint: [42; 32],
        scopes: vec!["target".into()],
    }
}

async fn open(dir: &Path, create: bool) -> Managed {
    Managed::with_store(dir.into(), "D05".into(), 1, FixtureStore(dir.into()), create)
        .await
        .unwrap()
}

async fn interrupted_owner(dir: &Path) {
    let host = open(dir, true).await;
    let (tx, mut rx) = mpsc::channel(1);
    let Admission::Forwarded(receipt) = host
        .owner()
        .submit(request("B3"), || Gate::live("v1"), tx)
        .await
        .unwrap()
    else {
        panic!("the original must be dispatched");
    };
    assert_eq!(receipt.status, Status::Outstanding);
    let handoff = rx.recv().await.unwrap();
    let mut fixture = Command::new(binary("omni-fixture"));
    fixture.cwd(dir).args(["pidlog=effects", "ready", "hang"]);
    let child = handoff.launch.spawn(&fixture).unwrap();
    let mut output = child.lines().unwrap();
    let ready = output.next().await.unwrap().unwrap();
    assert_eq!(ready.stream, Stream::Stdout);
    assert_eq!(ready.text, "READY");
    // Wait for a separate writer acknowledgement, never elapsed time.
    loop {
        let attempts = host.attempts("B3").await.unwrap();
        if !attempts.is_empty() {
            assert_eq!(attempts.len(), 1);
            assert_eq!(attempts[0].tree, child.tree_id());
            assert!(!attempts[0].stopped);
            break;
        }
        tokio::task::yield_now().await;
    }
    println!("\n{MARKER} {}", child.pid());
    std::io::stdout().flush().unwrap();
    panic!("fixture ended before the external cut: {:?}", child.wait().await);
}

async fn observe_cut(dir: &Path) {
    // The inner harness and its managed fixture each go through a Core
    // supervisor. No host waitpid, SIGCHLD or platform-specific kill path.
    let mut owner = Command::new(std::env::current_exe().unwrap());
    owner
        .args(["--exact", "c1_3g_d05_after_effect", "--nocapture", "--test-threads=1"])
        .env(ROLE, dir);
    let process = owner.spawn().unwrap();
    let mut lines = process.lines().unwrap();
    let pid = loop {
        let line = lines.next().await.expect("owner exited before D05").unwrap();
        if line.stream == Stream::Stdout
            && let Some(value) = line.text.strip_prefix(MARKER)
        {
            break value.trim().parse::<u32>().unwrap();
        }
        eprintln!("{}", line.text);
    };
    assert_ne!(pid, 0);
    assert_ne!(pid, process.pid());
    let observed = fs::read_to_string(dir.join("effects")).unwrap();
    assert_eq!(observed.lines().count(), 1);
    assert_eq!(observed.trim().parse::<u32>().unwrap(), pid);
    let killed = process.stop(Some(Duration::ZERO)).await.unwrap();
    assert_eq!(killed.reason, Reason::Killed);
    let mut original = None;
    for _ in 0..2 {
        let host = open(dir, false).await;
        let report = host.lookup("B3").await.unwrap().unwrap();
        assert_eq!(report.receipt.status, Status::Outstanding);
        assert!(report.started && report.start_known);
        assert!(report.exit_code.is_none() && !report.output_available);
        assert_eq!(report.receipt, *original.get_or_insert(report.receipt));
        let attempts = host.attempts("B3").await.unwrap();
        assert_eq!(attempts.len(), 1);
        assert!(!attempts[0].stopped);
        let (tx, mut rx) = mpsc::channel(1);
        let gate = || Gate::live("v1");
        let owner = host.owner();
        assert_eq!(
            owner.submit(request("B3"), gate, tx.clone()).await.unwrap(),
            Admission::Existing(report.receipt)
        );
        assert!(!owner.settle(report.receipt.obligation).await.unwrap());
        assert!(matches!(
            owner.submit(request("B4"),gate,tx).await,
            Err(Error::Denied(Denial::Capacity(scope))) if scope=="target"
        ));
        assert!(rx.try_recv().is_err());
        host.close().await.unwrap();
        assert_eq!(fs::read_to_string(dir.join("effects")).unwrap(), observed);
    }
}

#[tokio::test]
async fn c1_3g_d05_after_effect() {
    binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    if let Some(dir) = std::env::var_os(ROLE) {
        interrupted_owner(Path::new(&dir)).await;
        panic!("owner should never return");
    }
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).unwrap();
    let dir = std::env::temp_dir().join(format!("recovery-cut-{}", u128::from_be_bytes(nonce)));
    fs::create_dir(&dir).unwrap();
    tokio::time::timeout(Duration::from_secs(45), observe_cut(&dir.canonicalize().unwrap()))
        .await
        .expect("incomplete D05 observation");
    fs::remove_dir_all(dir).unwrap();
}
