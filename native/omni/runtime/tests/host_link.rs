//! Closing an independently supervised CLI must not close its observed task.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use fabric_runtime::owner::{Admission, Error, Gate, Item, Managed, PrivateStore, Status, Submission};
use fabric_runtime::state::control::{Participant, Rights};
use fabric_runtime::transport::link::serve_child;
use fabric_runtime::transport::resume::Reference;
use hugr_fabric::{CancellationToken, Command, Stdin, binding};
use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::mpsc;

#[derive(Default)]
struct HostStore(RefCell<[Option<Vec<u8>>; 2]>);
impl PrivateStore for HostStore {
    fn load(&self, item: Item) -> Result<Option<Vec<u8>>, Error> {
        Ok(self.0.borrow()[usize::from(item == Item::Comparison)].clone())
    }
    fn create(&self, item: Item, bytes: &[u8]) -> Result<(), Error> {
        let slot = &mut self.0.borrow_mut()[usize::from(item == Item::Comparison)];
        if slot.is_some() {
            return Err(Error::Conflict);
        }
        *slot = Some(bytes.to_vec());
        Ok(())
    }
    fn activate(&self, bytes: &[u8; 34]) -> Result<(), Error> {
        self.0.borrow_mut()[0] = Some(bytes.to_vec());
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

#[tokio::test]
async fn c1_3d_real_cli_observer_leaves_the_task_running() {
    binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).unwrap();
    let dir = std::env::temp_dir().join(format!("host-link-{}", u128::from_be_bytes(nonce)));
    std::fs::create_dir(&dir).unwrap();
    tokio::time::timeout(Duration::from_secs(30), exercise(dir.canonicalize().unwrap()))
        .await
        .expect("incomplete observation of CLI and target");
    std::fs::remove_dir_all(dir).unwrap();
}

async fn exercise(dir: PathBuf) {
    let host = Arc::new(
        Managed::with_store(dir, "origin".into(), 1, HostStore::default(), true)
            .await
            .unwrap(),
    );
    let submission = Submission {
        key: "B3".into(),
        version: "v1".into(),
        fingerprint: [9; 32],
        scopes: vec!["target".into()],
    };
    let (tx, mut rx) = mpsc::channel(1);
    let Admission::Forwarded(receipt) = host.owner().submit(submission, || Gate::live("v1"), tx).await.unwrap() else {
        panic!("expected first dispatch")
    };
    let handoff = rx.recv().await.unwrap();
    let mut cat = Command::new(binary("omni-fixture"));
    cat.args(["cat"]).stdin(Stdin::Pipe);
    let binding::ManagedChild::Pipe(target) = handoff.launch.spawn(&cat).unwrap() else {
        panic!("expected pipe target")
    };
    let mut output = target.lines().unwrap();
    target.write(b"before\n").await.unwrap();
    assert_eq!(output.next().await.unwrap().unwrap().text, "before");

    let mut command = Command::new(binary("fabric"));
    command.args(["host-link", "status", "origin", "B3", "17"]);
    let status = observe(&host, command, "cli", 17).await;
    assert!(
        status.contains("B3 · ") && status.contains("cleanup unconfirmed"),
        "{status}"
    );
    // This workspace's integration gate requires Node 22+ and Python 3.10+
    // on PATH. Neither observer may change the owner or replace the task.
    let mut node = Command::new("node");
    node.arg(Path::new(env!("CARGO_MANIFEST_DIR")).join("sdk/typescript/observer.mjs"))
        .args(["status", "origin", "B3", "18"]);
    let report = observe(&host, node, "typescript", 18).await;
    assert!(report.contains(r#""status":"outstanding""#), "{report}");
    assert!(
        report.contains(&format!(r#""obligation":"{}""#, receipt.obligation)),
        "{report}"
    );

    let mut python = Command::new(if cfg!(windows) { "python" } else { "python3" });
    python
        .arg(Path::new(env!("CARGO_MANIFEST_DIR")).join("sdk/python/observer.py"))
        .args(["status", "origin", "B3", "19"]);
    let report = observe(&host, python, "python", 19).await;
    assert!(report.contains(r#""status":"outstanding""#), "{report}");

    assert_eq!(host.owner().lookup("B3").await.unwrap(), Some(receipt));
    target.write(b"after\n").await.unwrap();
    assert_eq!(output.next().await.unwrap().unwrap().text, "after");

    target.close_stdin().await.unwrap();
    assert!(target.wait().await.unwrap().success());
    target.stop(Some(Duration::ZERO)).await.unwrap();
    handoff.custody.wait_cleanup().await.unwrap();
    assert!(host.owner().settle(receipt.obligation).await.unwrap());
    assert_eq!(
        host.owner().lookup("B3").await.unwrap().unwrap().status,
        Status::Cleaned
    );
    let attempts = host.attempts("B3").await.unwrap();
    assert_eq!(attempts.len(), 1);
    assert_eq!(attempts[0].position, 0);
    assert_eq!(attempts[0].tree, target.tree_id());
    assert!(attempts[0].stopped);
    Arc::try_unwrap(host).ok().unwrap().close().await.unwrap();
}

async fn observe(host: &Arc<Managed>, command: Command, participant: &str, connection: u64) -> String {
    let reply = serve_child(
        host.clone(),
        Reference {
            origin: "origin".into(),
            key: "B3".into(),
        },
        Participant {
            id: participant.into(),
            connection,
        },
        Rights {
            observe: true,
            ..Rights::default()
        },
        command,
        CancellationToken::new(),
    )
    .await
    .unwrap_or_else(|e| {
        panic!("{participant} observer failed, requires the fabric binary, Node 22+ and Python 3.10+ on PATH: {e:?}")
    });
    assert!(!reply.truncated);
    let status = String::from_utf8(reply.stderr).unwrap();
    assert!(reply.exit.success(), "{status}");
    status
}
