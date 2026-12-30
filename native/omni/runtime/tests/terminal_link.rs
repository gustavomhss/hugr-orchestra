//! A real supervised CLI takes and returns one terminal while the host stays live.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod support;

use fabric_runtime::{
    execution::terminal::Terminal,
    owner::{Admission, Gate, Managed, Submission},
    state::control::{Participant, Rights},
    transport::{
        link::{Gesture, TerminalLink},
        resume::Reference,
        terminal::Keyboard,
    },
};
use hugr_fabric::{Command, PtySize, Stream, binding};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use support::{FixtureStore, binary};
use tokio::sync::mpsc;

#[tokio::test]
async fn c1_j5_real_handover_and_revocation() {
    binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).unwrap();
    let dir = std::env::temp_dir().join(format!("terminal-link-{}", u128::from_be_bytes(nonce)));
    std::fs::create_dir(&dir).unwrap();
    tokio::time::timeout(Duration::from_secs(60), exercise(dir.canonicalize().unwrap()))
        .await
        .expect("incomplete native handover");
    std::fs::remove_dir_all(dir).unwrap();
}

async fn exercise(dir: PathBuf) {
    let host = Arc::new(
        Managed::with_store(dir.clone(), "origin".into(), 2, FixtureStore(dir), true)
            .await
            .unwrap(),
    );
    let key = "review-81";
    let request = Submission {
        key: key.into(),
        version: "v1".into(),
        fingerprint: [81; 32],
        scopes: vec!["target".into()],
    };
    let (tx, mut rx) = mpsc::channel(1);
    let Admission::Forwarded(receipt) = host.owner().submit(request, || Gate::live("v1"), tx).await.unwrap() else {
        panic!("expected first dispatch")
    };
    let work = rx.recv().await.unwrap();
    let mut command = Command::new(binary("omni-fixture"));
    command
        .pty(PtySize::default())
        .args(["ready", "read-line", "read-line"]);
    let terminal = Arc::new(Terminal::open(work.launch, &command).unwrap());
    let mut cursor = terminal.streams().cursor(0);
    let mut bytes = Vec::new();
    while !bytes.windows(5).any(|b| b == b"READY") {
        bytes.extend_from_slice(&cursor.next().await.unwrap().data);
    }

    exercise_data_pressure(host.clone(), key, receipt).await;
    let agent = Participant {
        id: "agent".into(),
        connection: 1,
    };
    let human = Participant {
        id: "reviewer".into(),
        connection: 2,
    };
    let mut keyboard = Keyboard::attach(terminal.clone());
    keyboard.grant(agent.clone(), Rights::all()).unwrap();
    keyboard.grant(human.clone(), Rights::all()).unwrap();
    let original = keyboard.take(&agent, 0).unwrap();
    assert!(keyboard.request("mobile".into()).unwrap());
    let shared = Arc::new(Mutex::new(keyboard));
    let link = TerminalLink::authorized(
        host.clone(),
        Reference {
            origin: "origin".into(),
            key: key.into(),
        },
        human.clone(),
        agent.clone(),
        shared.clone(),
    )
    .unwrap();
    let cli = binary("fabric");
    let taken = link.invoke(&cli, Gesture::Take, original).await.unwrap();
    assert!(taken.exit.success());
    assert!(
        String::from_utf8(taken.stderr)
            .unwrap()
            .contains("you have the keyboard")
    );
    let current = shared.lock().unwrap().version();
    assert!(current > original);
    let stale = link.invoke(&cli, Gesture::Return, original).await.unwrap();
    assert!(!stale.exit.success());
    assert!(String::from_utf8(stale.stderr).unwrap().contains("keyboard changed"));

    let enter = if cfg!(windows) { "\r" } else { "\n" };
    {
        let mut kb = shared.lock().unwrap();
        assert_eq!(kb.holder(), Some(&human));
        assert!(kb.write(&agent, original, Some("mobile"), b"early".to_vec()).is_err());
        assert!(kb.write(&human, current, Some("other"), b"wrong".to_vec()).is_err());
    }
    // The same agent can still complete an independent terminal while the
    // reviewer is deciding. The pending review keeps its original debit.
    exercise_neighbor(&host, &terminal, &agent, enter).await;
    assert_eq!(host.owner().lookup(key).await.unwrap(), Some(receipt));
    assert!(!host.owner().settle(receipt.obligation).await.unwrap());
    let delivery = {
        let mut kb = shared.lock().unwrap();
        assert_eq!(kb.holder(), Some(&human));
        assert_eq!(kb.version(), current);
        kb.write(&human, current, Some("mobile"), format!("review{enter}").into_bytes())
            .unwrap()
    };
    delivery.wait().await.unwrap();
    // Only an observed application marker resolves the prompt.
    while !bytes.windows(10).any(|b| b == b"GOT review") {
        bytes.extend_from_slice(&cursor.next().await.unwrap().data);
    }
    shared.lock().unwrap().resolve("mobile").unwrap();
    let returned = link.invoke(&cli, Gesture::Return, current).await.unwrap();
    assert!(returned.exit.success());
    assert!(
        String::from_utf8(returned.stderr)
            .unwrap()
            .contains("keyboard returned")
    );
    let next = {
        let mut kb = shared.lock().unwrap();
        assert_eq!(kb.holder(), Some(&agent));
        assert!(kb.write(&agent, original, None, b"old".to_vec()).is_err());
        kb.disconnect(&human).unwrap();
        kb.version()
    };
    let revoked = link.invoke(&cli, Gesture::Take, next).await.unwrap();
    assert!(!revoked.exit.success());
    assert!(String::from_utf8(revoked.stderr).unwrap().contains("denied"));
    let delivery = shared
        .lock()
        .unwrap()
        .write(&agent, next, None, format!("continue{enter}").into_bytes())
        .unwrap();
    delivery.wait().await.unwrap();
    assert!(terminal.child().wait().await.unwrap().success());
    terminal.stop(None).await.unwrap();
    terminal.streams().ended().await;
    let capture = terminal.streams().capture(Stream::Pty);
    let transcript = String::from_utf8_lossy(&capture.data);
    assert!(transcript.contains("GOT continue"), "{transcript}");
    for rejected in ["wrong", "early", "old", "neighbor"] {
        assert!(!transcript.contains(rejected), "{transcript}");
    }
    work.custody.wait_cleanup().await.unwrap();
    assert!(host.owner().settle(receipt.obligation).await.unwrap());
    drop(link);
    Arc::try_unwrap(host).ok().unwrap().close().await.unwrap();
}

async fn exercise_neighbor(host: &Managed, review: &Terminal, agent: &Participant, enter: &str) {
    let request = Submission {
        key: "neighbor".into(),
        version: "v1".into(),
        fingerprint: [82; 32],
        scopes: vec!["target".into()],
    };
    let (tx, mut rx) = mpsc::channel(1);
    let Admission::Forwarded(receipt) = host.owner().submit(request, || Gate::live("v1"), tx).await.unwrap() else {
        panic!("expected an independent dispatch")
    };
    let work = rx.recv().await.unwrap();
    let mut command = Command::new(binary("omni-fixture"));
    command.pty(PtySize::default()).args(["ready", "read-line"]);
    let terminal = Arc::new(Terminal::open(work.launch, &command).unwrap());
    assert_ne!(terminal.child().tree_id(), review.child().tree_id());
    let mut cursor = terminal.streams().reader(Stream::Pty, 0).unwrap();
    let mut bytes = Vec::new();
    while !bytes.windows(5).any(|b| b == b"READY") {
        let block = cursor.next().await.unwrap();
        assert_eq!(block.missing, 0);
        bytes.extend_from_slice(&block.data);
    }
    let mut keyboard = Keyboard::attach(terminal.clone());
    keyboard.grant(agent.clone(), Rights::all()).unwrap();
    let version = keyboard.take(agent, 0).unwrap();
    keyboard
        .write(agent, version, None, format!("neighbor{enter}").into_bytes())
        .unwrap()
        .wait()
        .await
        .unwrap();
    assert!(terminal.child().wait().await.unwrap().success());
    terminal.stop(None).await.unwrap();
    terminal.streams().ended().await;
    let capture = terminal.streams().capture(Stream::Pty);
    assert!(capture.complete);
    let transcript = String::from_utf8_lossy(&capture.data);
    assert!(transcript.contains("GOT neighbor"), "{transcript}");
    assert!(!transcript.contains("review"), "{transcript}");
    work.custody.wait_cleanup().await.unwrap();
    assert!(host.owner().settle(receipt.obligation).await.unwrap());
    assert!(!host.owner().settle(receipt.obligation).await.unwrap());
}

async fn exercise_data_pressure(host: Arc<Managed>, key: &str, receipt: fabric_runtime::owner::Receipt) {
    use fabric_runtime::transport::link::{Client, Link, connect_data};
    use tokio::io::{AsyncReadExt, duplex};
    let target = Reference {
        origin: host.origin().into(),
        key: key.into(),
    };
    let actor = Participant {
        id: "observer".into(),
        connection: 3,
    };
    let rights = Rights {
        observe: true,
        ..Default::default()
    };
    let revoked = hugr_fabric::CancellationToken::new();
    let (server, client) = duplex(128);
    let (pump, sink) = duplex(1);
    let link = Link::authorized(host, target.clone(), actor, rights, server, revoked.clone()).unwrap();
    let service = tokio::spawn(link.serve_with_data(pump, 0, 0));
    let mut control = Client::connect(client, &target, 3).await.unwrap();
    let mut output = connect_data(sink, &target, 3, 0, 0).await.unwrap();
    // A confirmed PTY marker begins the data frame. No further bytes are
    // drained, so a one-byte channel cannot even hold the next u64 field.
    assert_eq!(output.read_u8().await.unwrap(), 3);
    assert_eq!(control.lookup().await.unwrap().unwrap().receipt, receipt);
    control.close().await.unwrap();
    service.await.unwrap().unwrap();
    assert!(revoked.is_cancelled());
}
