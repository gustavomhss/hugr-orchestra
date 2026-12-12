//! Watch controls for a freshly captured PID list and a queue that cannot be drained.

use std::collections::HashSet;
use std::fs::File;
use std::process::{Command, Stdio};

use super::{EXIT_EVENTS, Preexisting, REAP_EVENT};

#[test]
fn an_exit_after_snapshot_keeps_the_pid_eligible_for_inspection() -> std::io::Result<()> {
    let mut child = Command::new("/bin/cat")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .spawn()?;
    let pid = child.id().cast_signed();
    // Exercise the fallback note specifically, even on a normal child that also emits NOTE_EXIT.
    let mut watched = Preexisting::register(vec![pid], REAP_EVENT);
    assert!(watched.is_some(), "canary watch failed");
    let mut live_snapshot = vec![pid];
    Preexisting::prune(&mut watched, &HashSet::new(), &mut live_snapshot);
    assert!(
        live_snapshot.is_empty(),
        "the still watched generation should be excluded"
    );

    let mut snapshot = vec![pid];
    drop(child.stdin.take());
    assert!(child.wait()?.success());
    Preexisting::prune(&mut watched, &HashSet::new(), &mut snapshot);
    assert_eq!(snapshot, [pid], "never exclude a number after its watch observed exit");
    assert!(watched.is_none(), "the last watch is gone");
    Ok(())
}

#[test]
fn failed_drain_retains_the_complete_snapshot() -> std::io::Result<()> {
    let mut watched = Some(Preexisting {
        queue: File::open("/dev/null")?.into(),
        pids: HashSet::from([17]),
    });
    let mut snapshot = vec![17, 18];
    Preexisting::prune(&mut watched, &HashSet::new(), &mut snapshot);
    assert_eq!(snapshot, [17, 18]);
    assert!(watched.is_none());
    Ok(())
}

#[test]
fn a_managed_root_is_never_excluded_even_if_its_watch_is_present() {
    let pid = std::process::id().cast_signed();
    let mut watched = Preexisting::register(vec![pid], EXIT_EVENTS);
    assert!(watched.is_some(), "self watch failed");
    let mut snapshot = vec![pid, pid + 1];
    Preexisting::prune(&mut watched, &HashSet::from([pid]), &mut snapshot);
    assert_eq!(snapshot, [pid, pid + 1]);
    assert!(watched.is_none());
}
