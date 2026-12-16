//! Complete graph validation and owner-level sharing with a real fixture.
use super::*;
use crate::owner::{Error, Opening, Origin, Owner};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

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
impl Drop for Directory {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

async fn setup() -> Result<(Directory, Owner, String), Error> {
    let exe = std::env::current_exe()?;
    let root = exe
        .parent()
        .and_then(std::path::Path::parent)
        .ok_or(Error::Incompatible)?;
    let bin = |name: &str| root.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
    hugr_fabric::binding::supervisor(bin("hugr-fabric-supervisor")).map_err(|_| Error::Unavailable)?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(std::io::Error::other)?
        .as_nanos();
    let dir = Directory(std::env::temp_dir().join(format!("fabric-service-{}-{stamp}", std::process::id())));
    std::fs::create_dir(&dir.0)?;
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
    assert_eq!(waiting.address, None);
    assert_eq!(owner.resources().await?.first().map(|b| b.used), Some(0));
    std::fs::remove_file(&fail)?;
    owner.update_pressure(Pressure::Normal).await?;
    let second = observed(&mut changes, ServiceState::Ready).await?;
    assert_ne!(second.attempt, original);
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
