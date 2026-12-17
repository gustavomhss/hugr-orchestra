//! Deterministic post-Spawn failures. Only the calling test thread can arm the injection.

use std::cell::Cell;
use std::sync::mpsc;
use std::time::Duration;

use super::{LIMIT, binary, use_supervisor};
use crate::binding::{ManagedEvent, spawn_managed};
use crate::{Command, ErrorCode, PtySize};

thread_local! {
    static FAIL_ENDS: Cell<bool> = const { Cell::new(false) };
}

/// Consumed at most once, inside the real Child assembly.
pub(in crate::process) fn fail_ends() -> bool {
    FAIL_ENDS.replace(false)
}

struct Reset;

impl Drop for Reset {
    fn drop(&mut self) {
        FAIL_ENDS.set(false);
    }
}

#[test]
fn c1_1a_pipe_assembly_failure_keeps_receipt_after_error() {
    fail_after_spawn(false);
}

#[test]
fn c1_1a_terminal_assembly_failure_keeps_receipt_before_go() {
    fail_after_spawn(true);
}

fn fail_after_spawn(terminal: bool) {
    use_supervisor();
    let mut command = Command::new(binary("omni-fixture"));
    command.arg("hang").grace(Duration::ZERO);
    if terminal {
        command.pty(PtySize::default());
    }
    let (send, events) = mpsc::channel();
    let _reset = Reset;
    let error = spawn_managed(&command, move |event| {
        if matches!(event, ManagedEvent::Spawned { .. }) {
            FAIL_ENDS.set(true);
        }
        let _ = send.send(event);
    })
    .expect_err("the setup failure must reach the owner");
    assert_eq!(error.code(), ErrorCode::Io);
    assert!(error.to_string().contains("injected assembly failure"));
    let next = || events.recv_timeout(LIMIT).expect("incomplete custody trace");
    assert!(matches!(next(), ManagedEvent::Armed(_)));
    let ManagedEvent::Spawned { tree_id, held } = next() else {
        panic!("missing supervisor registration");
    };
    assert!(!tree_id.is_empty());
    assert_eq!(held, cfg!(unix) && terminal);
    assert!(matches!(next(), ManagedEvent::AssemblyFailed));
    if !held {
        assert!(matches!(next(), ManagedEvent::Root(Ok(_))));
    }
    assert!(matches!(next(), ManagedEvent::Cleanup(Ok(()))));
    assert!(matches!(
        events.recv_timeout(LIMIT),
        Err(mpsc::RecvTimeoutError::Disconnected)
    ));
}
