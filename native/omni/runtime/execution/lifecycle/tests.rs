//! Interleavings at the dispatch boundary, independent of timing and client lifetime.

use std::time::Duration;

use super::*;

fn stage(position: u32) -> Stage {
    Stage {
        owner: 41,
        obligation: 7,
        position,
    }
}

fn recognized(custody: &Custody, key: &str, held: bool) {
    custody.observe(ManagedEvent::Spawned {
        tree_id: key.to_owned(),
        held,
    });
}

#[test]
fn c1_1a_custody() {
    let mut suite = Custody::new(stage(0));
    let mut filter = Custody::new(stage(1));
    let mut report = Custody::new(stage(2));
    let _filter = filter.begin().expect("filter launch");
    let _report = report.begin().expect("report launch");
    recognized(&report, "7:93", false);
    for custody in [&suite, &filter, &report] {
        custody.cancel();
    }
    assert!(suite.begin().is_none());
    assert_eq!(suite.proof().expect("prevented").tree_id(), None);
    assert!(filter.proof().is_none());
    let cancel = CancellationToken::new();
    filter.observe(ManagedEvent::Armed(cancel.clone()));
    assert!(cancel.is_cancelled());

    // Late creation, then local pump assembly fails. No Child is returned.
    recognized(&filter, "7:92", false);
    filter.observe(ManagedEvent::AssemblyFailed);
    filter.observe(ManagedEvent::OutputEnded);
    assert!(filter.snapshot().assembly_failed);
    assert_eq!(filter.snapshot().creation, Creation::Started);
    for _ in 0..2 {
        report.observe(ManagedEvent::Cleanup(Ok(())));
        assert!(filter.proof().is_none());
    }
    filter.observe(ManagedEvent::Cleanup(Ok(())));
    let proof = filter.proof().expect("filter settled");
    assert_eq!(proof.stage(), stage(1));
    assert_eq!(proof.tree_id(), Some("7:92"));
    assert_ne!(proof, report.proof().expect("report settled"));
    filter.cancel();
    assert!(filter.begin().is_none());
    assert_eq!(filter.proof(), Some(proof));
}

#[test]
fn queued_dispatch_cancelled_before_spawn_never_runs() {
    let mut custody = Custody::new(stage(0));
    let launch = custody.begin().expect("launch");
    let mut observer = custody.clone();
    assert!(observer.begin().is_none());
    observer.cancel();
    assert!(custody.proof().is_none());
    let exe = std::env::current_exe().expect("test binary");
    let error = launch
        .spawn(Command::new(exe).arg("--list"))
        .expect_err("queued cancellation");
    assert_eq!(error.code(), hugr_fabric::ErrorCode::Aborted);
    assert_eq!(custody.proof().expect("never submitted").tree_id(), None);
    assert_eq!(custody.snapshot().creation, Creation::Prevented);
}

#[test]
fn lost_reply_does_not_erase_debt_or_allow_a_second_attempt() {
    let mut custody = Custody::new(stage(0));
    let launch = custody.begin().expect("launch");
    custody.observe(ManagedEvent::Unknown);
    drop(launch);
    assert_eq!(custody.snapshot().cleanup, Cleanup::Lost);
    assert!(custody.proof().is_none());
    assert!(custody.begin().is_none());
}

#[test]
fn unix_terminal_go_failure_is_not_a_spawn_rejection() {
    let mut terminal = Custody::new(stage(0));
    let _launch = terminal.begin().expect("launch");
    recognized(&terminal, "9:1", true);
    terminal.observe(ManagedEvent::GoFailed);
    assert!(terminal.proof().is_none());
    assert_eq!(terminal.snapshot().creation, Creation::GoUnconfirmed);
    terminal.observe(ManagedEvent::Cleanup(Ok(())));
    assert_eq!(terminal.proof().expect("stopped").tree_id(), Some("9:1"));
    assert!(terminal.snapshot().root.is_none());
}

#[tokio::test]
async fn only_a_lost_observation_wakes_without_proof() {
    let mut custody = Custody::new(stage(0));
    let _launch = custody.begin().expect("dispatch");
    recognized(&custody, "5:81", false);
    drop(Observer {
        custody: custody.clone(),
    });
    let result = tokio::time::timeout(Duration::from_secs(2), custody.wait_cleanup()).await;
    assert!(result.expect("observer drop must wake").is_none());
    assert_eq!(custody.snapshot().creation, Creation::Started);
    assert_eq!(custody.snapshot().cleanup, Cleanup::Lost);
}

#[test]
fn return_unsent_or_rejected_closes_only_its_own_position() {
    let mut first = Custody::new(stage(0));
    let mut second = Custody::new(stage(1));
    let unused = first.begin().expect("not handed off");
    let _rejected = second.begin().expect("sent");
    drop(unused);
    assert_eq!(first.proof().expect("prevented").stage(), stage(0));
    assert!(second.proof().is_none());
    second.observe(ManagedEvent::Rejected);
    assert_eq!(second.proof().expect("rejected").stage(), stage(1));
    assert_eq!(second.snapshot().creation, Creation::Rejected);
}

#[tokio::test]
async fn wait_for_creation_distinguishes_a_held_terminal_and_an_unused_launch() {
    tokio::time::timeout(Duration::from_secs(5), async {
        let mut terminal = Custody::new(stage(0));
        let _launch = terminal.begin().expect("held launch");
        recognized(&terminal, "7:94", true);
        assert!(!terminal.0.created.is_cancelled());
        terminal.observe(ManagedEvent::Released);
        assert_eq!(terminal.wait_creation().await.as_deref(), Some("7:94"));
        assert!(terminal.proof().is_none());
        let mut omitted = Custody::new(stage(1));
        drop(omitted.begin());
        assert_eq!(omitted.wait_creation().await, None);
    })
    .await
    .expect("creation evidence");
}
