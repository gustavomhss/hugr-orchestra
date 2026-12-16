//! The owner must keep charging for a live descendant after its root exits.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use fabric_runtime::admission::budget::Denial;
use fabric_runtime::owner::{Admission, Error, Gate, Opening, Origin, Owner, Status, Submission};
use hugr_fabric::{Command, Stream, binding};
use tokio::sync::mpsc;
use tokio::time::timeout;

fn binary(name: &str) -> PathBuf {
    let exe = env::current_exe().unwrap();
    let profile = exe.parent().and_then(Path::parent).expect("target/<profile>/deps");
    let path = profile.join(format!("{name}{}", env::consts::EXE_SUFFIX));
    assert!(
        path.is_file(),
        "CI must build the workspace binaries before this test: {}",
        path.display()
    );
    path
}

fn request(key: &str) -> Submission {
    Submission {
        key: key.into(),
        fingerprint: [42; 32],
        version: "v1".into(),
        scopes: vec!["M42".into()],
    }
}

#[tokio::test]
async fn c1_b3_root_exit_does_not_fund_the_next_command() {
    binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    let dir = env::temp_dir().join(format!("fabric-b3-{}-{stamp}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let origin = Origin {
        directory: dir.canonicalize().unwrap(),
        name: "checkout".into(),
        binding: [7; 32],
    };
    timeout(Duration::from_secs(30), exercise(origin))
        .await
        .expect("incomplete observation of B3");
    fs::remove_dir_all(dir).unwrap();
}

async fn exercise(origin: Origin) {
    let limits = vec![("M42".into(), 1)];
    let owner = Owner::open(origin.clone(), Opening::Create, limits.clone())
        .await
        .unwrap();
    let (tx, mut rx) = mpsc::channel(1);
    let gate = || Gate::live("v1");
    let Admission::Forwarded(receipt) = owner.submit(request("B3"), gate, tx.clone()).await.unwrap() else {
        panic!("fresh B3 was not dispatched");
    };
    let handoff = rx.recv().await.unwrap();
    assert_eq!(receipt.status, Status::Outstanding);
    assert_eq!(owner.lookup("B3").await.unwrap(), Some(receipt));
    let fixture = binary("omni-fixture");
    let mut command = Command::new(&fixture);
    command.args(["tree=1", "exit=0"]);
    let child = handoff.launch.spawn(&command).unwrap();
    let mut lines = child.lines().unwrap();
    let marker = lines.next().await.expect("missing descendant marker").unwrap();
    assert_eq!(marker.stream, Stream::Stdout);
    let descendant: u32 = marker.text.strip_prefix("PID 1 ").unwrap().parse().unwrap();
    assert_ne!(descendant, child.pid());
    assert!(child.wait().await.unwrap().success());

    // The only remaining process is the child of the exited root.
    assert!(handoff.custody.proof().is_none());
    assert!(!owner.settle(receipt.obligation).await.unwrap());
    assert!(matches!(
        owner.submit(request("B3"), gate, tx.clone()).await,
        Ok(Admission::Existing(original)) if original == receipt
    ));
    assert!(matches!(
        owner.submit(request("B4"), gate, tx.clone()).await,
        Err(Error::Denied(Denial::Capacity(scope))) if scope == "M42"
    ));
    assert!(matches!(rx.try_recv(), Err(mpsc::error::TryRecvError::Empty)));

    child.stop(Some(Duration::ZERO)).await.unwrap();
    let proof = handoff.custody.wait_cleanup().await.expect("missing Stopped");
    assert_eq!(proof.tree_id(), Some(child.tree_id().as_str()));
    assert!(owner.settle(receipt.obligation).await.unwrap());

    let Admission::Forwarded(next) = owner.submit(request("B4"), gate, tx.clone()).await.unwrap() else {
        panic!("B4 should now have the one available slot");
    };
    assert_ne!(next.obligation, receipt.obligation);
    let second = rx.recv().await.unwrap();
    assert!(!owner.settle(receipt.obligation).await.unwrap());
    assert!(matches!(
        owner.submit(request("B5"), gate, tx).await,
        Err(Error::Denied(Denial::Capacity(scope))) if scope == "M42"
    ));
    let other = second.launch.spawn(&Command::new(fixture)).unwrap();
    assert!(other.wait().await.unwrap().success());
    other.stop(Some(Duration::ZERO)).await.unwrap();
    second.custody.wait_cleanup().await.expect("missing second Stopped");
    assert!(owner.settle(next.obligation).await.unwrap());
    owner.close().await.unwrap();

    let reopened = Owner::open(origin, Opening::Reopen, limits).await.unwrap();
    for (key, admitted) in [("B3", receipt), ("B4", next)] {
        let record = reopened.lookup(key).await.unwrap().unwrap();
        assert_eq!(record.obligation, admitted.obligation);
        assert_eq!(record.owner, admitted.owner);
        assert_eq!(record.status, Status::Cleaned);
    }
    assert_eq!(reopened.lookup("B5").await.unwrap(), None);
    reopened.close().await.unwrap();
}
