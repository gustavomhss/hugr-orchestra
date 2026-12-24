//! Complete graph validation and owner-level sharing with a real fixture.
use super::*;
use crate::owner::{Error, Opening, Origin, Owner};
use std::time::Duration;

fn definition(name: &str) -> Definition {
    Definition::new(name.into(), "program".into(), vec![])
}

fn requires(name: &str, ready: bool) -> Dependency {
    Dependency {
        name: name.into(),
        ready,
        env: None,
    }
}

#[test]
fn reject_cycles_and_unprovable_dependencies_before_dispatch() {
    let mut api = definition("api");
    let mut web = definition("web");
    web.dependencies.push(requires("api", true));
    assert_eq!(
        Plan::new(vec![web.clone(), api.clone()]),
        Err(Failure::NoCheck("api".into()))
    );
    api.readiness = Some(Probe::Output {
        stream: hugr_fabric::Stream::Stdout,
        marker: b"ready".to_vec(),
    });
    api.dependencies.push(requires("web", false));
    assert_eq!(Plan::new(vec![web, api]), Err(Failure::Cycle));
}

struct Directory(std::path::PathBuf);
impl Directory {
    fn temp() -> Result<Self, Error> {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).map_err(|_| Error::Unavailable)?;
        let path = std::env::temp_dir().join(format!("fabric-service-{:032x}", u128::from_be_bytes(nonce)));
        Ok(Self::create(path)?)
    }

    fn create(path: std::path::PathBuf) -> std::io::Result<Self> {
        std::fs::create_dir(&path)?;
        Ok(Self(path))
    }
}

impl Drop for Directory {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn failed_creation_never_removes_another_origin() -> Result<(), Error> {
    let original = Directory::temp()?;
    let marker = original.0.join("owner");
    std::fs::write(&marker, b"original")?;
    assert!(matches!(
        Directory::create(original.0.clone()),
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists
    ));
    assert_eq!(std::fs::read_to_string(&marker)?, "original");
    drop(original);
    assert!(!marker.try_exists()?);
    Ok(())
}

async fn setup() -> Result<(Directory, Owner, String), Error> {
    let exe = std::env::current_exe()?;
    let root = exe
        .parent()
        .and_then(std::path::Path::parent)
        .ok_or(Error::Incompatible)?;
    let bin = |name: &str| root.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
    hugr_fabric::binding::supervisor(bin("hugr-fabric-supervisor")).map_err(|_| Error::Unavailable)?;
    let dir = Directory::temp()?;
    let origin = Origin {
        directory: dir.0.canonicalize()?,
        name: "local".into(),
        binding: [9; 32],
    };
    let owner = Owner::open(origin, Opening::Create, vec![("target".into(), 1)]).await?;
    owner.create_session("test".into(), "Test".into(), None).await?;
    let program = bin("omni-fixture")
        .into_os_string()
        .into_string()
        .map_err(|_| Error::Incompatible)?;
    Ok((dir, owner, program))
}

#[tokio::test]
async fn c1_2e_api_singleton() -> Result<(), Error> {
    let (_dir, owner, program) = setup().await?;
    let mut api = Definition::new("api".into(), program, vec!["ready".into(), "hang".into()]);
    api.readiness = Some(Probe::Output {
        stream: hugr_fabric::Stream::Stdout,
        marker: b"READY".to_vec(),
    });
    let plan = Plan::new(vec![api]).map_err(|_| Error::Conflict)?;
    let deadline = Instant::now() + Duration::from_secs(30);
    assert_eq!(
        owner.up_bound("A", "test", "stale", plan.clone(), deadline).await,
        Err(Failure::Binding)
    );
    let (a, b) = tokio::join!(
        owner.up("A", "test", plan.clone(), deadline),
        owner.up("B", "test", plan, deadline)
    );
    let services = a.map_err(|_| Error::Unavailable)?;
    let joined = b.map_err(|_| Error::Unavailable)?;
    let other = joined.first().ok_or(Error::Conflict)?;
    let observed = services.first().ok_or(Error::Conflict)?;
    assert_eq!(observed.attempt, other.attempt);
    assert!(matches!(
        (observed.created, other.created),
        (Some(true), Some(false)) | (Some(false), Some(true))
    ));
    assert_eq!(observed.state, ServiceState::Ready);
    // State lookup must fall through to the group, while even a command
    // matching the fence's placeholder fingerprint cannot reuse its key.
    assert_eq!(owner.queue_status("A").await?, None);
    let (target, rx) = mpsc::channel(1);
    let duplicate = crate::owner::Submission {
        key: "A".into(),
        fingerprint: [0; 32],
        version: "1".into(),
        scopes: vec!["target".into()],
    };
    let admission = owner
        .enqueue(duplicate, || crate::owner::Gate::live("1"), target, Default::default())
        .await;
    assert!(matches!(admission, Err(Error::Conflict)));
    assert!(rx.is_empty());
    let a = owner.service_request("A").await?.ok_or(Error::Conflict)?;
    let b = owner.service_request("B").await?.ok_or(Error::Conflict)?;
    assert_ne!(a.started, b.started);
    assert_eq!(a.outcome, Some(Ok(services.clone())));
    assert_eq!(b.outcome, Some(Ok(joined.clone())));
    assert_eq!(owner.resources().await?.first().map(|b| b.used), Some(1));
    let id = observed.attempt;
    let tree = owner
        .call(move |w| {
            w.active
                .get(&id)
                .and_then(|(_, trees)| trees.first())
                .cloned()
                .ok_or(Error::Conflict)
        })
        .await?;
    assert!(owner.stop_service("test", "api").await?);
    let proof = tokio::time::timeout(Duration::from_secs(10), tree.wait_cleanup())
        .await
        .map_err(|_| Error::Unavailable)?;
    assert!(proof.is_some());
    owner.close().await?;
    Ok(())
}

async fn observed(changes: &mut watch::Receiver<Service>, state: ServiceState) -> Result<Service, Error> {
    let current = tokio::time::timeout(Duration::from_secs(20), changes.wait_for(|value| value.state == state))
        .await
        .map_err(|_| Error::Unavailable)?
        .map_err(|_| Error::Unavailable)?;
    Ok(current.clone())
}

#[tokio::test]
async fn c1_2f_api_recovery() -> Result<(), Error> {
    use crate::admission::queue::{Pressure, Signal};
    let (dir, owner, program) = setup().await?;
    let fail = dir.0.join("exit");
    let launches = dir.0.join("launches");
    let mut api = Definition::new(
        "api".into(),
        program,
        vec![
            format!("pidlog={}", launches.display()),
            "ready".into(),
            format!("watch=stdout:1:{}", fail.display()),
            "exit=1".into(),
        ],
    );
    api.readiness = Some(Probe::Output {
        stream: hugr_fabric::Stream::Stdout,
        marker: b"READY".to_vec(),
    });
    api.restarts = 1;
    let plan = Plan::new(vec![api]).map_err(|_| Error::Conflict)?;
    let deadline = Instant::now() + Duration::from_secs(30);
    let first = owner
        .up("A", "test", plan, deadline)
        .await
        .map_err(|_| Error::Unavailable)?;
    let original = first.first().ok_or(Error::Unavailable)?.attempt;
    let mut changes = owner.observe_service("test", "api").await?.ok_or(Error::Unavailable)?;

    // Hold the next admission until the first tree has released its obligation.
    owner.update_pressure(Pressure::Critical(Signal::Memory)).await?;
    std::fs::write(&fail, b"first\n")?;
    let waiting = observed(&mut changes, ServiceState::Waiting).await?;
    assert_eq!(waiting.attempt, 0);
    assert_eq!(waiting.previous, Some(original));
    assert!(waiting.ready_proof.is_none());
    assert!(waiting.last_check.is_none());
    assert_eq!(waiting.address, None);
    assert_eq!(owner.resources().await?.first().map(|b| b.used), Some(0));
    std::fs::remove_file(&fail)?;
    owner.update_pressure(Pressure::Normal).await?;
    let second = observed(&mut changes, ServiceState::Ready).await?;
    assert_ne!(second.attempt, original);
    assert_eq!(second.restarts_used, 1);
    assert!(second.ready_proof.as_ref().is_some_and(|p| p.positive && p.initial));
    owner
        .call(move |w| {
            health::sample(w, ("test".into(), "api".into()), original, 503);
            Ok(())
        })
        .await?;
    assert_eq!(owner.services("test").await?.first(), Some(&second));
    assert!(!owner.stop_service_attempt("test", "api", original).await?);
    assert_eq!(
        owner.service_history("test").await?.first().map(|s| s.attempt),
        Some(original)
    );
    std::fs::write(&fail, b"second\n")?;
    let final_view = observed(&mut changes, ServiceState::Failed).await?;
    assert_eq!(final_view.attempt, second.attempt);
    assert_eq!(owner.resources().await?.first().map(|b| b.used), Some(0));
    assert_eq!(std::fs::read_to_string(launches)?.lines().count(), 2);
    owner.close().await
}

#[tokio::test]
async fn a_failed_health_check_blocks_new_uses_without_erasing_startup_proof() -> Result<(), Error> {
    use crate::admission::{
        budget::Reservation,
        queue::{Options, Reason, Status},
    };
    use crate::owner::{Gate, Submission};
    let (_dir, owner, program) = setup().await?;
    let mut api = Definition::new("api".into(), program, vec!["ready".into(), "hang".into()]);
    api.readiness = Some(Probe::Output {
        stream: hugr_fabric::Stream::Stdout,
        marker: b"READY".to_vec(),
    });
    api.port = Some(Port {
        number: 0,
        delivery: Delivery::Env("PORT".into()),
        http: true,
    });
    api.health = Some(Probe::Http {
        path: "/".into(),
        status: 200,
    });
    api.interval = Duration::from_secs(3600);
    let plan = Plan::new(vec![api]).map_err(|_| Error::Incompatible)?;
    let ready = owner
        .up("api-start", "test", plan, Instant::now() + Duration::from_secs(30))
        .await
        .map_err(|_| Error::Unavailable)?;
    let id = ready.first().ok_or(Error::Unavailable)?.attempt;
    owner
        .call(move |w| {
            health::sample(w, ("test".into(), "api".into()), id, 503);
            Ok(())
        })
        .await?;
    let api = owner.services("test").await?.pop().ok_or(Error::Unavailable)?;
    assert_eq!(api.state, ServiceState::Unhealthy);
    assert!(api.ready_proof.is_some_and(|p| p.initial && p.positive));
    assert!(
        api.last_check
            .is_some_and(|p| !p.initial && !p.positive && p.http_status == Some(503))
    );
    let (tx, rx) = mpsc::channel(1);
    let request = Submission {
        key: "dependent".into(),
        fingerprint: [3; 32],
        version: "1".into(),
        scopes: vec!["target".into()],
    };
    let options = Options {
        session: Some("test".into()),
        ..Options::default()
    };
    let required = Reservation {
        services: vec![Requirement {
            name: "api".into(),
            ready: true,
            attempt: Some(id),
        }],
        ..Reservation::default()
    };
    let status = owner
        .enqueue_reserved(request, || Gate::live("1"), tx, options, required)
        .await?;
    assert_eq!(*status.borrow(), Status::Queued(Reason::Service("api".into())));
    owner
        .call(move |w| {
            health::sample(w, ("test".into(), "api".into()), id, 200);
            Ok(())
        })
        .await?;
    assert_eq!(*status.borrow(), Status::Queued(Reason::Capacity("target".into())));
    assert!(owner.cancel_queued("dependent").await?);
    assert!(rx.is_empty());
    let mut changes = owner.observe_service("test", "api").await?.ok_or(Error::Unavailable)?;
    assert!(owner.stop_service_attempt("test", "api", id).await?);
    observed(&mut changes, ServiceState::Stopped).await?;
    owner.close().await
}

#[test]
fn expired_creator_does_not_abort_a_shared_start() -> Result<(), Error> {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .max_blocking_threads(1)
        .build()?
        .block_on(async {
            let (_dir, owner, program) = setup().await?;
            let mut api = Definition::new("api".into(), program, vec!["ready".into(), "hang".into()]);
            api.readiness = Some(Probe::Output {
                stream: hugr_fabric::Stream::Stdout,
                marker: b"READY".to_vec(),
            });
            let plan = Plan::new(vec![api]).map_err(|_| Error::Conflict)?;

            // Hold native preparation until the first request has expired.
            // The owner runs on its own thread, so it can attach both requests.
            let (started, ready) = tokio::sync::oneshot::channel();
            let (unblock, hold) = tokio::sync::oneshot::channel::<()>();
            let blocker = tokio::task::spawn_blocking(move || {
                let _ = started.send(());
                let _ = hold.blocking_recv();
            });
            ready.await.map_err(|_| Error::Unavailable)?;
            let deadline = Instant::now() + Duration::from_secs(2);
            let first = async {
                let outcome = owner.up("A", "test", plan.clone(), deadline).await;
                let _ = unblock.send(());
                outcome
            };
            let second = owner.up("B", "test", plan.clone(), deadline + Duration::from_secs(20));
            let (expired, result) =
                tokio::time::timeout(Duration::from_secs(30), async { tokio::join!(biased; first, second) })
                    .await
                    .map_err(|_| Error::Unavailable)?;
            blocker.await.map_err(|_| Error::Unavailable)?;
            assert_eq!(expired, Err(Failure::Expired));
            let mut result = result.map_err(|_| Error::Unavailable)?;
            let service = result.pop().ok_or(Error::Unavailable)?;
            assert_eq!(service.state, ServiceState::Ready);
            assert_eq!(service.created, Some(false));
            let mut changes = owner.observe_service("test", "api").await?.ok_or(Error::Unavailable)?;
            assert!(owner.stop_service_attempt("test", "api", service.attempt).await?);
            observed(&mut changes, ServiceState::Stopped).await?;
            owner.close().await
        })
}
