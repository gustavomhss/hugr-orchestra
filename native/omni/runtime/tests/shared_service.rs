//! Two requests, two independent deadlines and one supervised HTTP service.
//! A second native attempt has to pass both probes again.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use fabric_runtime::admission::budget::Reservation;
use fabric_runtime::admission::queue::{Options, Reason, Status};
use fabric_runtime::owner::{Gate, Opening, Origin, Owner, Submission};
use fabric_runtime::services::{Definition, Delivery, Failure, Plan, Port, Probe, Requirement, Service, ServiceState};
use hugr_fabric::{Command, binding};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tokio::sync::{mpsc, oneshot, watch};

// The server owns its listener and reports its own readiness and health.
// Files control the application only. All evidence reaches the owner over HTTP.
const SERVER: &str = r#"
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
with Path("launches").open("a+") as log:
    log.seek(0)
    attempt = len(log.readlines()) + 1
    print(os.getpid(), file=log)

def flag(name):
    return Path(f"{name}-{attempt}").exists()

class Api(BaseHTTPRequestHandler):
    def do_GET(self):
        if flag("exit"):
            raise SystemExit(9)
        if self.path == "/ready":
            status = 200 if flag("ready") else 503
        elif self.path == "/health":
            status = 200 if flag("healthy") else 503
        else:
            status = 404
        self.send_response(status)
        self.end_headers()

HTTPServer(("127.0.0.1", int(os.environ["FABRIC_PORT"])), Api).serve_forever()
"#;

fn binary(name: &str) -> PathBuf {
    let test = std::env::current_exe().unwrap();
    let profile = test.parent().and_then(Path::parent).unwrap();
    profile.join(format!("{name}{}", std::env::consts::EXE_SUFFIX))
}

fn api(dir: &Path) -> Definition {
    let python = if cfg!(windows) { "python" } else { "python3" };
    let mut definition = Definition::new(
        "api".into(),
        python.into(),
        vec!["-I".into(), "-c".into(), SERVER.into()],
    );
    definition.cwd = Some(dir.to_owned());
    definition.port = Some(Port {
        number: 0,
        delivery: Delivery::Env("FABRIC_PORT".into()),
        http: true,
    });
    let check = |path: &str| Probe::Http {
        path: path.into(),
        status: 200,
    };
    definition.readiness = Some(check("/ready"));
    definition.health = Some(check("/health"));
    definition.interval = Duration::from_millis(50);
    definition.restarts = 1;
    definition
}

#[tokio::test]
async fn c1_j3_shared_api_17_and_18() {
    binding::supervisor(binary("hugr-fabric-supervisor")).unwrap();
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).unwrap();
    let dir = std::env::temp_dir().join(format!("fabric-j3-{}", u128::from_be_bytes(nonce)));
    fs::create_dir(&dir).unwrap();
    let origin = Origin {
        directory: dir.canonicalize().unwrap(),
        name: "checkout".into(),
        binding: [11; 32],
    };
    let owner = Owner::open(origin, Opening::Create, vec![("target".into(), 2)])
        .await
        .unwrap();
    let session = owner.create_session("s".into(), "Tests".into(), None).await.unwrap();
    tokio::time::timeout(Duration::from_secs(50), exercise(&owner, &dir, session.version))
        .await
        .expect("Missing service transition or cleanup");
    owner.close().await.unwrap();
    fs::remove_dir_all(dir).unwrap();
}

async fn proof(changes: &mut watch::Receiver<Service>, initial: bool, status: u16) -> Service {
    let current = changes
        .wait_for(|s| {
            s.last_check
                .as_ref()
                .is_some_and(|check| check.initial == initial && check.http_status == Some(status))
        })
        .await
        .unwrap();
    let check = current.last_check.as_ref().unwrap();
    assert_eq!(check.positive, status == 200);
    let path = if initial { "/ready" } else { "/health" };
    assert_eq!(
        check.probe,
        Probe::Http {
            path: path.into(),
            status: 200
        }
    );
    current.clone()
}

fn launches(dir: &Path) -> usize {
    fs::read_to_string(dir.join("launches")).unwrap().lines().count()
}

async fn exercise(owner: &Owner, dir: &Path, version: String) {
    let plan = Plan::new(vec![api(dir)]).unwrap();
    let short = Instant::now() + Duration::from_secs(5);
    let long = short + Duration::from_secs(30);
    let (expired, first_done) = oneshot::channel();
    let web = async {
        assert_eq!(owner.up("web", "s", plan.clone(), short).await, Err(Failure::Expired));
        expired.send(()).unwrap();
    };
    let suite = owner.up("suite", "s", plan.clone(), long);
    let observe = async {
        let mut changes = owner.observe_service("s", "api").await.unwrap().unwrap();
        let starting = proof(&mut changes, true, 503).await;
        assert_eq!(starting.state, ServiceState::Running);
        assert!(starting.ready_proof.is_none());
        assert_eq!(launches(dir), 1);
        assert!(owner.service_request("web").await.unwrap().unwrap().outcome.is_none());
        assert!(owner.service_request("suite").await.unwrap().unwrap().outcome.is_none());
        assert_eq!(owner.resources().await.unwrap()[0].used, 1);
        let mut incompatible = api(dir);
        incompatible.restarts = 0;
        assert_eq!(
            owner
                .up("conflict", "s", Plan::new(vec![incompatible]).unwrap(), long)
                .await,
            Err(Failure::Conflict("api".into()))
        );
        first_done.await.unwrap();
        assert!(owner.service_request("suite").await.unwrap().unwrap().outcome.is_none());
        assert_eq!(changes.borrow().attempt, starting.attempt);
        fs::write(dir.join("healthy-1"), []).unwrap();
        fs::write(dir.join("ready-1"), []).unwrap();
        let first = proof(&mut changes, false, 200).await;
        assert_eq!(starting.attempt, first.attempt);
        assert_eq!(first.state, ServiceState::Ready);
        assert!(first.ready_proof.as_ref().is_some_and(|p| p.initial && p.positive));
        (changes, first)
    };
    // Register both independent interests before observing the dispatched attempt.
    let ((), result, (mut changes, first)) = tokio::join!(biased; web, suite, observe);
    let joined = result.unwrap().pop().unwrap();
    assert_eq!(joined.attempt, first.attempt);
    assert_eq!(joined.created, Some(false));
    assert_eq!(launches(dir), 1);
    fs::remove_file(dir.join("healthy-1")).unwrap();
    let unhealthy = proof(&mut changes, false, 503).await;
    assert_eq!(unhealthy.state, ServiceState::Unhealthy);
    assert_eq!(unhealthy.ready_proof, first.ready_proof);
    run_dependent(owner, dir, &mut changes, version, first.attempt).await;

    fs::write(dir.join("exit-1"), []).unwrap();
    let waiting = proof(&mut changes, true, 503).await;
    assert_ne!(waiting.attempt, first.attempt);
    assert_eq!(waiting.previous, Some(first.attempt));
    assert_eq!(waiting.restarts_used, 1);
    assert_eq!(waiting.state, ServiceState::Running);
    assert!(waiting.ready_proof.is_none());
    assert_eq!(launches(dir), 2);
    assert!(!owner.stop_service_attempt("s", "api", first.attempt).await.unwrap());
    fs::write(dir.join("ready-2"), []).unwrap();
    let unproven = proof(&mut changes, false, 503).await;
    assert_eq!(unproven.attempt, waiting.attempt);
    assert_eq!(unproven.state, ServiceState::Unhealthy);
    assert!(unproven.ready_proof.is_some_and(|p| p.initial && p.positive));
    fs::write(dir.join("healthy-2"), []).unwrap();
    let recovered = proof(&mut changes, false, 200).await;
    assert_eq!(recovered.attempt, waiting.attempt);
    assert_eq!(recovered.state, ServiceState::Ready);
    fs::write(dir.join("exit-2"), []).unwrap();
    let failed = changes
        .wait_for(|s| s.state == ServiceState::Failed)
        .await
        .unwrap()
        .clone();
    assert_eq!(failed.attempt, recovered.attempt);
    let history = owner.service_history("s").await.unwrap();
    assert_eq!(
        history.iter().map(|s| s.attempt).collect::<Vec<_>>(),
        [first.attempt, recovered.attempt]
    );
    assert_eq!(owner.resources().await.unwrap()[0].used, 0);
    assert_eq!(launches(dir), 2);
    assert_eq!(fs::read_to_string(dir.join("suite")).unwrap().lines().count(), 1);
}

async fn run_dependent(
    owner: &Owner,
    dir: &Path,
    changes: &mut watch::Receiver<Service>,
    version: String,
    attempt: u64,
) {
    let (tx, mut rx) = mpsc::channel(1);
    let request = Submission {
        key: "dependent".into(),
        fingerprint: [8; 32],
        version: version.clone(),
        scopes: vec!["target".into()],
    };
    let opts = Options {
        session: Some("s".into()),
        ..Options::default()
    };
    let reservation = Reservation {
        services: vec![Requirement {
            name: "api".into(),
            ready: true,
            attempt: Some(attempt),
        }],
        ..Reservation::default()
    };
    let mut queue = owner
        .enqueue_reserved(request, move || Gate::live(&version), tx, opts, reservation)
        .await
        .unwrap();
    assert_eq!(*queue.borrow(), Status::Queued(Reason::Service("api".into())));
    assert!(rx.is_empty());
    fs::write(dir.join("healthy-1"), []).unwrap();
    assert_eq!(proof(changes, false, 200).await.attempt, attempt);
    let Status::Admitted(receipt) = queue
        .wait_for(|s| !matches!(s, Status::Queued(_)))
        .await
        .unwrap()
        .clone()
    else {
        panic!("expected the dependent to start only after recovery")
    };
    let handoff = rx.recv().await.unwrap();
    let mut fixture = Command::new(binary("omni-fixture"));
    fixture.cwd(dir).arg("pidlog=suite");
    let child = handoff.launch.spawn(&fixture).unwrap();
    assert!(child.wait().await.unwrap().success());
    child.stop(Some(Duration::ZERO)).await.unwrap();
    handoff.custody.wait_cleanup().await.unwrap();
    assert!(owner.settle(receipt.obligation).await.unwrap());
}
