//! A discarded capture or a new observer must not change the execution decision.
use super::*;

#[tokio::test]
async fn decision_outlives_capture_and_legacy_codes_remain_facts() -> Result<(), Error> {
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
    let program = binary("omni-fixture")
        .into_os_string()
        .into_string()
        .map_err(|_| Error::Incompatible)?;
    let path = Private::new()?;
    let store = Store::default();
    let host = path.open(store.clone(), true).await?;
    host.owner()
        .create_session("S".into(), "decisions".into(), None)
        .await?;
    let options = || RunOptions {
        session: Some("S".into()),
        ..Default::default()
    };
    let commands = [
        (program.clone(), vec!["out=one".into(), "exit=2".into()]),
        (program.clone(), vec!["cat".into()]),
    ];
    let (receipt, pipeline) = host.pipe("pipe", &commands, options()).await?;
    assert_eq!(pipeline.ok_or(Error::Unavailable)?.result, Outcome::Failure);
    let args = ["out=ok".into()];
    let original = host.run_with("run", &program, &args, options()).await?;
    assert_eq!(original.outcome, Outcome::Success);
    assert_eq!(original.stdout, b"ok");
    host.close().await?;

    let host = path.open(store.clone(), false).await?;
    let report = host.lookup("pipe").await?.ok_or(Error::Unavailable)?;
    assert_eq!(report.receipt, receipt);
    assert_eq!(report.outcome, Outcome::Failure);
    assert!(!report.live && !report.output_available && report.exit_code.is_none());
    let retried = host.run_with("run", &program, &args, options()).await?;
    assert_eq!(retried.receipt, original.receipt);
    assert_eq!(retried.outcome, Outcome::Success);
    assert!(!retried.live && !retried.output_available);
    let records = host.session_requests("S", 0, 2).await?;
    assert_eq!(records.len(), 2);
    assert_eq!(records[0].1.outcome, Outcome::Failure);
    assert_eq!(records[1].1.outcome, Outcome::Success);

    // Restore the previous on-disk layout. Exit zero alone is insufficient
    // evidence because a command may also have exceeded its output limit.
    host.owner()
        .call(|worker| {
            worker.journal.connection.execute_batch("DROP TABLE result_decision")?;
            Ok(())
        })
        .await?;
    host.close().await?;
    let host = path.open(store, false).await?;
    let legacy = host.lookup("run").await?.ok_or(Error::Unavailable)?;
    assert_eq!(legacy.receipt, original.receipt);
    assert_eq!(legacy.exit_code, Some(0));
    assert_eq!(legacy.outcome, Outcome::Unknown);
    assert!(legacy.started && !legacy.live);
    host.close().await
}
