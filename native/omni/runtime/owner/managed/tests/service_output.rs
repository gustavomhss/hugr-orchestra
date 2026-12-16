//! Exact J6 service output association, independent of request key spelling.
use super::*;
use crate::services::{Definition, Plan, Probe};
use hugr_fabric::Stream;
use std::time::Instant;

#[tokio::test]
async fn service_output_matches_only_the_original_attempt() -> Result<(), Error> {
    tokio::time::timeout(Duration::from_secs(45), exercise())
        .await
        .map_err(|_| Error::Unavailable)?
}

async fn exercise() -> Result<(), Error> {
    let root = std::env::current_exe()?;
    let profile = root
        .parent()
        .and_then(std::path::Path::parent)
        .ok_or(Error::Unavailable)?;
    let binary = |name: &str| profile.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
    hugr_fabric::binding::supervisor(binary("hugr-fabric-supervisor")).map_err(|_| Error::Unavailable)?;
    let path = Private::new()?;
    let host = path.open(Store::default(), true).await?;
    let (tx, mut rx) = mpsc::channel(1);
    let request = Submission {
        key: "service-00000000000000000000000000000001".into(),
        version: "v1".into(),
        scopes: vec!["target".into()],
        fingerprint: [7; 32],
    };
    let Admission::Forwarded(first) = host.owner().submit(request, || Gate::live("v1"), tx).await? else {
        return Err(Error::Conflict);
    };
    let work = rx.try_recv().map_err(|_| Error::Unavailable)?;
    let mut ordinary = hugr_fabric::Command::new(binary("omni-fixture"));
    ordinary.arg("hang");
    let child = work.launch.spawn(&ordinary).map_err(|_| Error::Unavailable)?;
    assert!(host.service_streams(first.obligation).await?.is_none());
    child.stop(Some(Duration::ZERO)).await.map_err(|_| Error::Unavailable)?;
    work.custody.wait_cleanup().await.ok_or(Error::Unavailable)?;
    assert!(host.owner().settle(first.obligation).await?);

    host.owner().create_session("S".into(), "test".into(), None).await?;
    let program = binary("omni-fixture")
        .into_os_string()
        .into_string()
        .map_err(|_| Error::Incompatible)?;
    let mut service = Definition::new("api".into(), program, vec!["ready".into(), "hang".into()]);
    service.readiness = Some(Probe::Output {
        stream: Stream::Stdout,
        marker: b"READY".to_vec(),
    });
    let plan = Plan::new(vec![service]).map_err(|_| Error::Conflict)?;
    let deadline = Instant::now() + Duration::from_secs(30);
    let group = host
        .owner()
        .up("api-up", "S", plan, deadline)
        .await
        .map_err(|_| Error::Unavailable)?;
    let attempt = group.first().ok_or(Error::Unavailable)?.attempt;
    assert_ne!(attempt, first.obligation);
    assert!(host.service_streams(0).await?.is_none());
    assert!(host.service_streams(first.obligation).await?.is_none());
    let output = host.service_streams(attempt).await?.ok_or(Error::Unavailable)?;
    assert!(output.capture(Stream::Stdout).data.starts_with(b"READY"));
    let custody = host
        .owner()
        .call(move |worker| {
            worker
                .active
                .get(&attempt)
                .and_then(|(_, positions)| positions.first().cloned())
                .ok_or(Error::Unavailable)
        })
        .await?;
    assert!(host.owner().stop_service_attempt("S", "api", attempt).await?);
    tokio::time::timeout(Duration::from_secs(10), custody.wait_cleanup())
        .await
        .map_err(|_| Error::Unavailable)?
        .ok_or(Error::Unavailable)?;
    host.close().await
}
