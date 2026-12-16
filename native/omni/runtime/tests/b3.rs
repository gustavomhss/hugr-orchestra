//! The owner must keep charging for a live descendant after its root exits.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::env;
use std::fs;
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

mod support;
use fabric_runtime::admission::budget::{Budget, Denial};
use fabric_runtime::admission::queue::{Options, Pressure, Reason, Signal, Status as Queue};
use fabric_runtime::owner::{
    Admission, Error, Gate, Handoff, Managed, Opening, Origin, Owner, Receipt, Status, Submission,
};
use fabric_runtime::state::control::{Participant, Rights};
use fabric_runtime::transport::link::{Client, Link, serve_child};
use fabric_runtime::transport::resume::Reference;
use hugr_fabric::{CancellationToken, Command, Stdin, Stream, binding};
use support::{FixtureStore, binary};
use tokio::sync::{mpsc, watch};
use tokio::time::timeout;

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

#[tokio::test]
async fn c1_j2_b3_observers_and_order() {
    binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).unwrap();
    let dir = env::temp_dir().join(format!("fabric-b3-links-{}", u128::from_be_bytes(nonce)));
    fs::create_dir(&dir).unwrap();
    let path = dir.canonicalize().unwrap();
    // Test host storage only. This qualifies observation and admission,
    // independently of platform-specific private installation storage.
    let host = Arc::new(
        Managed::with_store(path.clone(), "checkout".into(), 2, FixtureStore(path), true)
            .await
            .unwrap(),
    );
    timeout(Duration::from_secs(40), observe_and_compete(&host))
        .await
        .expect("incomplete B3 proof");
    Arc::try_unwrap(host).ok().unwrap().close().await.unwrap();
    fs::remove_dir_all(dir).unwrap();
}

async fn enqueue(owner: &Owner, tx: &mpsc::Sender<Handoff>, key: &str, options: Options) -> watch::Receiver<Queue> {
    let submission = Submission {
        key: key.into(),
        fingerprint: [42; 32],
        version: "1".into(),
        scopes: vec!["target".into()],
    };
    owner
        .enqueue(submission, || Gate::live("1"), tx.clone(), options)
        .await
        .unwrap()
}

fn admitted(status: &watch::Receiver<Queue>) -> Receipt {
    match *status.borrow() {
        Queue::Admitted(r) => r,
        ref other => panic!("expected dispatch, got {other:?}"),
    }
}

async fn finish(owner: &Owner, rx: &mut mpsc::Receiver<Handoff>, receipt: Receipt) {
    let job = rx.recv().await.unwrap();
    assert_eq!(job.custody.stage().obligation, receipt.obligation);
    let child = job.launch.spawn(&Command::new(binary("omni-fixture"))).unwrap();
    assert!(child.wait().await.unwrap().success());
    child.stop(Some(Duration::ZERO)).await.unwrap();
    job.custody.wait_cleanup().await.unwrap();
    assert!(owner.settle(receipt.obligation).await.unwrap());
}

async fn observe_and_compete(host: &Arc<Managed>) {
    let owner = host.owner();
    let budget = Budget {
        reserved_interactive: 1,
        ..Budget::slots(2)
    };
    owner
        .create_mission_with_budget("M42".into(), "checkout".into(), budget)
        .await
        .unwrap();
    let session = owner
        .create_session("build".into(), "build".into(), Some("M42".into()))
        .await
        .unwrap();
    assert_eq!(session.version, "1");
    let opts = Options {
        session: Some(session.id),
        ..Options::default()
    };
    let (tx, mut rx) = mpsc::channel(4);
    let task = admitted(&enqueue(owner, &tx, "B3", opts.clone()).await);
    let launch = rx.recv().await.unwrap();
    assert_eq!(task.obligation, launch.custody.stage().obligation);
    let mut tree = Command::new(binary("omni-fixture"));
    tree.args(["tree=1", "read-line", "exit=0"]).stdin(Stdin::Pipe);
    let binding::ManagedChild::Pipe(root) = launch.launch.spawn(&tree).unwrap() else {
        panic!("expected a pipe")
    };
    let mut lines = root.lines().unwrap();
    let marker = lines.next().await.unwrap().unwrap();
    let pid: u32 = marker.text.strip_prefix("PID 1 ").unwrap().parse().unwrap();
    assert_ne!(pid, root.pid());

    let key = Reference {
        origin: "checkout".into(),
        key: "B3".into(),
    };
    let rights = Rights {
        observe: true,
        ..Rights::default()
    };
    let (server, channel) = tokio::io::duplex(1024);
    let link = Link::authorized(
        host.clone(),
        key.clone(),
        Participant {
            id: "agent".into(),
            connection: 21,
        },
        rights,
        server,
        CancellationToken::new(),
    )
    .unwrap();
    let serving = tokio::spawn(link.serve());
    let mut agent = Client::connect(channel, &key, 21).await.unwrap();
    let before = agent.lookup().await.unwrap().unwrap();
    assert_eq!(before.receipt, task);
    assert!(before.live);
    let mut cli = Command::new(binary("fabric"));
    cli.args(["host-link", "status", "checkout", "B3", "22"]);
    let output = serve_child(
        host.clone(),
        key,
        Participant {
            id: "cli".into(),
            connection: 22,
        },
        rights,
        cli,
        CancellationToken::new(),
    )
    .await
    .unwrap();
    assert!(output.exit.success() && !output.truncated);
    let message = String::from_utf8(output.stderr).unwrap();
    assert!(message.contains("B3 · active · cleanup unconfirmed"), "{message}");
    assert!(agent.lookup().await.unwrap().unwrap().live);
    root.write(b"after-detach\n").await.unwrap();
    assert_eq!(lines.next().await.unwrap().unwrap().text, "GOT after-detach");
    assert!(root.wait().await.unwrap().success());
    assert!(root.processes().await.unwrap().iter().any(|p| p.pid == pid));
    // The retained observer and this handle receive independent root events.
    while launch.custody.snapshot().root.is_none() {
        tokio::task::yield_now().await;
    }
    let after = agent.lookup().await.unwrap().unwrap();
    assert_eq!(after.receipt, task);
    assert!(!after.live);
    assert!(!owner.settle(task.obligation).await.unwrap());
    let balances = owner.resources().await.unwrap();
    let mission = balances.iter().find(|b| b.scope == "mission.M42").unwrap();
    assert_eq!((mission.used, mission.protected_free), (1, 1));

    // A second observer cannot renew the original request's absolute deadline.
    let expiring = Options {
        deadline: Some(Instant::now() + Duration::from_secs(1)),
        ..opts.clone()
    };
    let first = enqueue(owner, &tx, "expires", expiring).await;
    let capacity = Queue::Queued(Reason::Capacity("mission.M42".into()));
    assert_eq!(*first.borrow(), capacity);
    drop(first);
    let mut again = enqueue(owner, &tx, "expires", opts.clone()).await;
    let final_status = again
        .wait_for(|s| !matches!(s, Queue::Queued(_)))
        .await
        .unwrap()
        .clone();
    assert_eq!(final_status, Queue::Denied(Denial::Expired));
    let old = enqueue(owner, &tx, "B4", opts.clone()).await;
    let short = enqueue(owner, &tx, "other", Options::default()).await;
    assert_eq!(*old.borrow(), capacity);
    assert_eq!(*short.borrow(), Queue::Queued(Reason::Older("target".into())));
    let pressure = Pressure::Critical(Signal::Memory);
    owner.update_pressure(pressure).await.unwrap();
    let interactive = enqueue(
        owner,
        &tx,
        "check",
        Options {
            interactive: true,
            ..opts
        },
    )
    .await;
    assert_eq!(*interactive.borrow(), Queue::Queued(Reason::Pressure(pressure)));
    assert!(rx.is_empty());
    owner.update_pressure(Pressure::Normal).await.unwrap();
    finish(owner, &mut rx, admitted(&interactive)).await;
    assert_eq!(*old.borrow(), capacity);
    assert!(rx.is_empty());
    assert!(root.processes().await.unwrap().iter().any(|p| p.pid == pid));

    root.stop(Some(Duration::ZERO)).await.unwrap();
    let proof = launch.custody.wait_cleanup().await.unwrap();
    assert_eq!(proof.tree_id(), Some(root.tree_id().as_str()));
    let (one, two) = tokio::join!(owner.settle(task.obligation), owner.settle(task.obligation));
    assert_ne!(one.unwrap(), two.unwrap());
    assert_eq!(agent.lookup().await.unwrap().unwrap().receipt.status, Status::Cleaned);
    agent.close().await.unwrap();
    serving.await.unwrap().unwrap();
    assert!(admitted(&old).obligation < admitted(&short).obligation);
    assert_eq!(rx.len(), 2);
    finish(owner, &mut rx, admitted(&old)).await;
    finish(owner, &mut rx, admitted(&short)).await;
    assert!(rx.is_empty());
    assert_eq!(owner.lookup("expires").await.unwrap(), None);
    assert!(owner.resources().await.unwrap().iter().all(|b| b.used == 0));
}
