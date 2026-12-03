//! Snapshot health and admission tests; no process-control behavior is mocked.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::time::Duration;

use super::*;

fn record() -> Process {
    Process {
        pid: 42,
        parent_pid: Some(7),
        name: "fixture".into(),
        birth: "boot:1".into(),
        mode: "observed",
        capabilities: Capabilities {
            observation: true,
            signal: "pidfd",
            tree_stop: false,
            stdio: false,
        },
    }
}

#[test]
fn failed_refresh_retains_sample_and_prevents_actions() {
    let mut state = State::default();
    state.update(Ok(Snapshot {
        processes: vec![record()],
        total: 1,
        unavailable: 0,
    }));
    let sampled_at = state.sampled_at_ms;
    state.update(Err("enumeration refused".into()));
    assert_eq!(state.status().counts.observed, 1);
    assert_eq!(state.sampled_at_ms, sampled_at);
    assert!(!state.status().sample.complete);
    assert_eq!(state.listing().unwrap_err().code, "SCAN_FAILED");
    assert_eq!(
        state
            .authorize_signal(&Identity {
                pid: 42,
                birth: "boot:1".into()
            })
            .unwrap_err()
            .code,
        "SCAN_FAILED"
    );
}

#[test]
fn stale_monotonic_age_and_changed_identity_are_not_authorized() {
    let mut state = State::default();
    state.update(Ok(Snapshot {
        processes: vec![record()],
        total: 1,
        unavailable: 0,
    }));
    assert!(
        state
            .authorize_signal(&Identity {
                pid: 42,
                birth: "boot:1".into()
            })
            .is_ok()
    );
    assert_eq!(
        state
            .authorize_signal(&Identity {
                pid: 42,
                birth: "boot:2".into()
            })
            .unwrap_err()
            .code,
        "NOT_OBSERVED"
    );
    state.last_success = Instant::now().checked_sub(Duration::from_millis(STALE_AFTER_MS + 1));
    assert!(state.status().sample.stale);
    assert_eq!(state.listing().unwrap_err().code, "STALE_SNAPSHOT");
}

#[test]
fn partial_sample_retains_total_and_never_claims_managed_processes() {
    let mut state = State::default();
    state.update(Ok(Snapshot {
        processes: vec![record()],
        total: 3,
        unavailable: 1,
    }));
    let list = state.listing().unwrap();
    assert_eq!(list.status.counts.observed, 3);
    assert_eq!(list.status.counts.returned, 1);
    assert_eq!(list.status.counts.omitted, 2);
    assert_eq!(list.status.counts.managed, 0);
    assert!(!list.status.sample.complete);
    assert!(list.status.sample.error.is_some());
    assert!(!list.processes[0].capabilities.tree_stop);
    assert_eq!(
        state
            .authorize_signal(&Identity {
                pid: 42,
                birth: "boot:1".into()
            })
            .unwrap_err()
            .code,
        "INCOMPLETE_SNAPSHOT"
    );
}
