//! Closing an independently supervised CLI must not close its observed task.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

mod support;
use fabric_runtime::execution::pipeline::Outcome;
use fabric_runtime::owner::{Admission, Error, ExecOptions, Gate, Managed, RunOptions, Status, Submission};
use fabric_runtime::state::control::{Participant, Rights};
use fabric_runtime::transport::link::serve_child;
use fabric_runtime::transport::resume::Reference;
use hugr_fabric::{CancellationToken, Command, Stdin, Stream, binding};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use support::{FixtureStore, binary};
use tokio::sync::mpsc;

#[tokio::test]
async fn c1_3d_real_cli_observer_leaves_the_task_running() {
    binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).unwrap();
    let dir = std::env::temp_dir().join(format!("host-link-{}", u128::from_be_bytes(nonce)));
    std::fs::create_dir(&dir).unwrap();
    install(&dir, "typescript", "node", "qualify.mjs").await;
    install(&dir, "python", python(), "qualify.py").await;
    let origin = dir.join("origin");
    std::fs::create_dir(&origin).unwrap();
    tokio::time::timeout(Duration::from_secs(60), exercise(origin.canonicalize().unwrap(), &dir))
        .await
        .expect("incomplete observation of CLI and target");
    std::fs::remove_dir_all(dir).unwrap();
}

fn python() -> &'static str {
    if cfg!(windows) { "python" } else { "python3" }
}

async fn install(dir: &Path, sdk: &str, runtime: &str, installer: &str) {
    let profile = binary("omni-fixture");
    let mut cmd = Command::new(runtime);
    if sdk == "python" {
        cmd.arg("-I");
    }
    let script = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("sdk")
        .join(sdk)
        .join(installer);
    cmd.arg(script)
        .arg("--profile")
        .arg(profile.parent().unwrap())
        .arg("--observer-dir")
        .arg(dir.join(sdk))
        .cwd(dir)
        .timeout(Duration::from_secs(150));
    let result = cmd.run().await.unwrap_or_else(|err| panic!("install {sdk}: {err:?}"));
    assert!(
        result.exit.success(),
        "install {sdk}: {} {}",
        result.stdout,
        result.stderr
    );
    println!("installed {sdk} {}", result.stdout);
}

async fn open(dir: &Path, create: bool) -> Arc<Managed> {
    Arc::new(
        Managed::with_store(dir.into(), "origin".into(), 1, FixtureStore(dir.into()), create)
            .await
            .unwrap(),
    )
}

async fn exercise(dir: PathBuf, packages: &Path) {
    let host = open(&dir, true).await;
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
    let status = observe(&host, "B3", command, "cli", 17).await;
    assert!(
        status.contains("B3 · ") && status.contains("cleanup unconfirmed"),
        "{status}"
    );
    // This workspace's integration gate requires Node 22+ and Python 3.10+
    // on PATH. Neither observer may change the owner or replace the task.
    for report in observers(&host, packages, "B3", 18).await {
        assert!(report.contains(r#""status":"outstanding""#), "{report}");
        assert!(report.contains(r#""live":true"#), "{report}");
        assert!(report.contains(r#""outcome":"unknown""#), "{report}");
        assert!(
            report.contains(&format!(r#""obligation":"{}""#, receipt.obligation)),
            "{report}"
        );
    }

    deny_stop(&host, packages).await;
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
    // Force stderr overflow in an independent managed run. Both IPC clients
    // must observe the final collective outcome even after cleanup completed.
    let mut command = Command::new(binary("omni-fixture"));
    command.args(["err=x", "hang"]);
    let report = host
        .execute_with(
            "overflow",
            command,
            b"fixture/err=x/hang",
            RunOptions::default(),
            None,
            ExecOptions {
                max_output_bytes: 0,
                grace: Duration::ZERO,
                ..ExecOptions::default()
            },
        )
        .await
        .unwrap();
    assert_eq!(report.receipt.status, Status::Cleaned);
    assert!(!report.output_complete);
    assert!(report.stderr.is_empty());
    for status in observers(&host, packages, "overflow", 20).await {
        assert!(status.contains(r#""status":"cleaned""#), "{status}");
        assert!(status.contains(r#""live":false"#), "{status}");
        assert!(status.contains(r#""outcome":"output_limit""#), "{status}");
    }
    let original = lose_reply(&host, packages).await;
    let fixture = binary("omni-fixture").into_os_string().into_string().unwrap();
    let commands = [
        (fixture.clone(), vec!["out=report".into()]),
        (
            fixture.clone(),
            vec!["cat".into(), "bytes=stderr:65537".into(), "exit=2".into()],
        ),
        (fixture, vec!["cat".into()]),
    ];
    let (receipt, pipeline) = host.pipe("P7", &commands, RunOptions::default()).await.unwrap();
    assert_eq!(receipt.status, Status::Cleaned);
    let pipeline = pipeline.unwrap();
    assert_eq!(pipeline.result, Outcome::Failure);
    assert_eq!(pipeline.stages[1].diagnostic.dropped, 1);
    assert_eq!(pipeline.stages[1].facts.root.as_ref().unwrap().code, Some(2));
    assert_eq!(pipeline.stages[2].facts.root.as_ref().unwrap().code, Some(0));
    assert_eq!(pipeline.output.unwrap().data, b"report");
    Arc::try_unwrap(host).ok().unwrap().close().await.unwrap();

    // Independent processes reopen a fresh grant after the first owner has closed.
    let host = open(&dir, false).await;
    for (key, id, expected, connection) in [
        ("042", original, "success", 40),
        ("P7", receipt.obligation, "failure", 42),
    ] {
        for reply in observers(&host, packages, key, connection).await {
            assert!(reply.contains(r#""status":"cleaned""#), "{reply}");
            assert!(reply.contains(&format!(r#""obligation":"{id}""#)), "{reply}");
            assert!(reply.contains(&format!(r#""outcome":"{expected}""#)), "{reply}");
            assert!(reply.contains(r#""live":false"#), "{reply}");
        }
    }
    assert_eq!(host.attempts("P7").await.unwrap().len(), 3);
    assert_eq!(host.attempts("042").await.unwrap().len(), 1);
    let effects = std::fs::read_to_string(packages.join("effects")).unwrap();
    assert_eq!(effects.lines().count(), 1, "application marker must be unique");
    assert!(effects.trim().parse::<u32>().unwrap() > 0);
    Arc::try_unwrap(host).ok().unwrap().close().await.unwrap();
}

// A read grant cannot be escalated by a valid installed observer.
async fn deny_stop(host: &Arc<Managed>, packages: &Path) {
    let mut node = Command::new("node");
    node.cwd(packages)
        .env_remove("NODE_PATH")
        .env_remove("NODE_OPTIONS")
        .arg(packages.join("typescript/observer.mjs"))
        .args(["stop", "origin", "B3", "27"]);
    let result = serve_child(
        host.clone(),
        Reference {
            origin: "origin".into(),
            key: "B3".into(),
        },
        Participant {
            id: "typescript".into(),
            connection: 27,
        },
        Rights {
            observe: true,
            ..Rights::default()
        },
        node,
        CancellationToken::new(),
    )
    .await;
    assert!(matches!(result, Err(Error::Unavailable)));
}

async fn lose_reply(host: &Arc<Managed>, packages: &Path) -> u64 {
    let mut command = Command::new(binary("omni-fixture"));
    command
        .cwd(packages)
        .args(["pidlog=effects", "ready", "watch=stdout:1:permit"]);
    let submitter = host.clone();
    let wait = tokio::spawn(async move {
        submitter
            .execute_with(
                "042",
                command,
                b"migration-042",
                RunOptions::default(),
                None,
                ExecOptions::default(),
            )
            .await
    });
    let streams = loop {
        if let Some(s) = host.streams("042", 0).await.unwrap() {
            break s;
        }
        assert!(!wait.is_finished(), "request failed before the marker");
        tokio::task::yield_now().await;
    };
    let mut reader = streams.reader(Stream::Stdout, 0).unwrap();
    let mut bytes = Vec::new();
    while bytes.len() < b"READY\n".len() {
        let block = reader.next().await.unwrap();
        assert_eq!(block.missing, 0);
        bytes.extend_from_slice(&block.data);
    }
    assert_eq!(bytes, b"READY\n");
    let offset = reader.position();
    drop(reader);
    wait.abort();
    assert!(wait.await.unwrap_err().is_cancelled());

    let original = host.lookup("042").await.unwrap().unwrap();
    assert!(original.live);
    for reply in observers(host, packages, "042", 30).await {
        assert!(reply.contains(r#""live":true"#), "{reply}");
        assert!(reply.contains(r#""outcome":"unknown""#), "{reply}");
        assert!(
            reply.contains(&format!(r#""obligation":"{}""#, original.receipt.obligation)),
            "{reply}"
        );
    }
    let mut resumed = streams.reader(Stream::Stdout, offset).unwrap();
    std::fs::write(packages.join("permit"), b"commit\n").unwrap();
    while let Some(block) = resumed.next().await {
        assert_eq!(block.position, bytes.len() as u64);
        assert_eq!(block.missing, 0);
        bytes.extend_from_slice(&block.data);
    }
    assert_eq!(bytes, b"READY\nLOGGED commit\n");
    loop {
        let finished = host.lookup("042").await.unwrap().unwrap();
        if finished.receipt.status == Status::Cleaned {
            assert_eq!(finished.outcome, Outcome::Success);
            return original.receipt.obligation;
        }
        tokio::task::yield_now().await;
    }
}

async fn observers(host: &Arc<Managed>, scripts: &Path, key: &str, connection: u64) -> [String; 2] {
    let mut node = Command::new("node");
    node.cwd(scripts)
        .env_remove("NODE_PATH")
        .env_remove("NODE_OPTIONS")
        .arg(scripts.join("typescript/observer.mjs"))
        .args(["status", "origin", key])
        .arg(connection.to_string());
    let mut python = Command::new(python());
    python
        .cwd(scripts)
        .arg("-I")
        .arg(scripts.join("python/observer.py"))
        .args(["status", "origin", key])
        .arg((connection + 1).to_string());
    [
        observe(host, key, node, "typescript", connection).await,
        observe(host, key, python, "python", connection + 1).await,
    ]
}

async fn observe(host: &Arc<Managed>, key: &str, command: Command, participant: &str, connection: u64) -> String {
    let reply = serve_child(
        host.clone(),
        Reference {
            origin: "origin".into(),
            key: key.into(),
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
