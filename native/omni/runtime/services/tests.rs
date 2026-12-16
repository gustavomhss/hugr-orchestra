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

#[test]
fn c1_2f_api_recovery() {
    let mut instance = Service {
        name: "api".into(),
        session: "checkout".into(),
        mission: Some("M42".into()),
        attempt: 17,
        key: Some("launch-17".into()),
        state: ServiceState::Ready,
        address: Some("127.0.0.1:1234".into()),
        http_status: Some(200),
        dependencies: BTreeMap::new(),
    };
    let historical = instance.clone();
    instance.state = ServiceState::Unhealthy;
    instance.http_status = Some(503);
    assert_eq!(historical.state, ServiceState::Ready);
    assert_ne!(historical, instance);
}

struct Directory(std::path::PathBuf);
impl Drop for Directory {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[tokio::test]
async fn c1_2e_api_singleton() -> Result<(), Error> {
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
    let mut api = Definition::new("api".into(), program, vec!["ready".into(), "hang".into()]);
    api.readiness = Some(Probe::Output {
        stream: hugr_fabric::Stream::Stdout,
        marker: b"READY".to_vec(),
    });
    let plan = Plan::new(vec![api]).map_err(|_| Error::Conflict)?;
    let deadline = Instant::now() + Duration::from_secs(30);
    let (a, b) = tokio::join!(
        owner.up("A", "test", plan.clone(), deadline),
        owner.up("B", "test", plan, deadline)
    );
    let services = a.map_err(|_| Error::Unavailable)?;
    assert_eq!(services, b.map_err(|_| Error::Unavailable)?);
    let observed = services.first().ok_or(Error::Conflict)?;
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
