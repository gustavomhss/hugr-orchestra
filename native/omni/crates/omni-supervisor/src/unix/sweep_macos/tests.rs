//! Control-side tests. Inject replies deterministically without scheduling a real scan.

use std::collections::{HashMap, HashSet};
use std::error::Error;
use std::os::fd::{AsFd, OwnedFd};
use std::sync::mpsc::{Receiver, sync_channel};
use std::time::{Duration, Instant};

use omni_proto::Exit;

use super::{Inventory, Job, Root, SWEEP, Scan, Scanner, Trees, sys};
use crate::unix::procs::Member;
use crate::unix::trees::Exec;

const PID: i32 = i32::MAX;

fn harness() -> std::io::Result<(Scanner, Receiver<Job>, OwnedFd)> {
    let (wake, notify) = sys::pipe()?;
    sys::set_nonblock(wake.as_fd())?;
    let (submit, jobs) = sync_channel(1);
    let scanner = Scanner {
        submit,
        wake,
        pending: None,
    };
    Ok((scanner, jobs, notify))
}

fn roots(id: u64) -> HashSet<Root> {
    HashSet::from([Root {
        id,
        pid: PID,
        forced: false,
    }])
}

#[test]
fn replacement_cannot_consume_stale_inventory_or_extend_the_bound() -> Result<(), Box<dyn Error>> {
    let (mut scanner, jobs, _notify) = harness()?;
    let start = Instant::now();
    let mut wake = start;
    let mut trees = HashMap::new();
    let mut poll = |at, id| scanner.collect(at, roots(id), &mut trees, &mut wake);
    assert!(matches!(poll(start, 1), Scan::Waiting));
    let old = jobs.try_recv()?;
    assert!(old.answer.try_send(Some(Inventory::default())).is_ok());
    assert!(matches!(poll(start + SWEEP / 2, 2), Scan::Waiting));
    let new = jobs.try_recv()?;
    assert_eq!(old.until, new.until);
    assert!(matches!(poll(start + SWEEP, 2), Scan::Inline));
    assert!(new.answer.try_send(Some(Inventory::default())).is_err());
    assert!(scanner.wake_fd().is_none());
    Ok(())
}

#[test]
fn unavailable_and_incomplete_scans_always_return_to_the_owner() -> Result<(), Box<dyn Error>> {
    let (mut scanner, jobs, _notify) = harness()?;
    let now = Instant::now();
    let mut wake = now;
    let mut trees = HashMap::new();
    let mut poll = || scanner.collect(now, roots(1), &mut trees, &mut wake);
    assert!(matches!(poll(), Scan::Waiting));
    let job = jobs.try_recv()?;
    assert!(job.answer.try_send(None).is_ok());
    assert!(matches!(poll(), Scan::Inline));
    assert!(matches!(poll(), Scan::Waiting));
    drop(jobs.try_recv()?);
    drop(jobs);
    assert!(matches!(poll(), Scan::Inline));
    assert!(matches!(poll(), Scan::Inline));
    Ok(())
}

#[test]
fn real_worker_publishes_its_result_before_waking_poll() -> Result<(), Box<dyn Error>> {
    use std::os::fd::AsRawFd;

    let scanner = Scanner::start().ok_or("worker did not start")?;
    let (answer, result) = sync_channel(1);
    let job = Job {
        sessions: HashSet::new(),
        until: Instant::now() + Duration::from_secs(5),
        answer,
    };
    assert!(scanner.submit.try_send(job).is_ok());
    let mut fd = sys::pollfd(scanner.wake.as_raw_fd(), libc::POLLIN);
    // SAFETY: fd is a live pollfd for the scanner's read end.
    let ready = unsafe { libc::poll(&raw mut fd, 1, 5000) };
    assert_eq!(ready, 1);
    assert_ne!(fd.revents & libc::POLLIN, 0);
    assert!(result.try_recv()?.is_some());
    Ok(())
}

#[test]
fn only_exited_roots_without_known_members_or_grace_are_eligible() -> Result<(), Box<dyn Error>> {
    let mut trees = Trees::new(false);
    let id = trees.insert(PID, None, 0, Exec::Running);
    let now = Instant::now();
    let tree = trees.map.get_mut(&id).ok_or("missing tree")?;
    assert!(Root::eligible(id, tree, now).is_none());
    tree.exit = Some(Exit::Code(0));
    let passive = Root::eligible(id, tree, now).ok_or("not passive")?;
    tree.known.push((PID - 1, PID));
    assert!(Root::eligible(id, tree, now).is_none());
    tree.known.clear();
    let mut out = Vec::new();
    trees.stop(Some(1), id, 500, now, &mut out);
    assert!(Root::eligible(id, &trees.map[&id], now).is_none());
    trees.stop(Some(2), id, 0, now, &mut out);
    let forced = Root::eligible(id, &trees.map[&id], now).ok_or("not forced")?;
    assert!(forced.forced && forced != passive);
    trees.host_death(now);
    assert!(trees.scanner.is_none());
    assert!(out.is_empty());
    Ok(())
}

#[test]
fn superseded_positive_keeps_an_orphan_in_teardown_visible() -> Result<(), Box<dyn Error>> {
    use crate::unix::procs::Exiting;

    let (mut scanner, jobs, _notify) = harness()?;
    let mut trees = Trees::new(false);
    let id = trees.insert(PID, None, 0, Exec::Running);
    let now = Instant::now();
    let mut wake = now;
    let mut poll = |key| scanner.collect(now, roots(key), &mut trees.map, &mut wake);
    assert!(matches!(poll(id), Scan::Waiting));
    let job = jobs.try_recv()?;
    assert!(matches!(poll(id + 1), Scan::Waiting));
    assert!(job.answer.try_send(Some(with_orphan())).is_ok());
    assert!(matches!(poll(id + 1), Scan::Inline));
    let orphan = Exiting {
        pid: PID - 1,
        ppid: 1,
        pgid: PID - 1,
    };
    let tree = &trees.map[&id];
    assert_eq!(super::dying(tree, &[], &[orphan]), [(PID - 1, PID - 1)]);
    assert_eq!(tree.empty_scans, 0);
    Ok(())
}

fn with_orphan() -> Inventory {
    let mut inv = Inventory::default();
    let member = Member {
        pid: PID - 1,
        ppid: 1,
        pgid: PID - 1,
        live: true,
        name: None,
    };
    inv.members.insert(PID, vec![member]);
    inv
}

#[test]
fn one_empty_scan_does_not_reap_and_a_live_member_resets_confirmation() -> Result<(), Box<dyn Error>> {
    let (scanner, jobs, _notify) = harness()?;
    let mut trees = Trees::new(false);
    trees.scanner = Some(scanner);
    let id = trees.insert(PID, None, 0, Exec::Running);
    trees.map.get_mut(&id).ok_or("missing tree")?.exit = Some(Exit::Code(0));
    let mut out = Vec::new();
    let now = Instant::now();
    trees.sweep(now, &mut out);
    let first = jobs.try_recv()?;
    assert!(first.answer.try_send(Some(Inventory::default())).is_ok());
    trees.sweep(now, &mut out);
    assert_eq!(trees.map[&id].empty_scans, 1);
    assert!(!trees.map[&id].gone);

    let later = now + SWEEP;
    trees.sweep(later, &mut out);
    let second = jobs.try_recv()?;
    assert!(second.answer.try_send(Some(with_orphan())).is_ok());
    trees.sweep(later + Duration::from_micros(1), &mut out);
    assert_eq!(trees.map[&id].empty_scans, 0);
    assert!(!trees.map[&id].gone);
    assert_eq!(trees.map[&id].known, [(PID - 1, PID - 1)]);
    assert!(out.is_empty());
    Ok(())
}

#[test]
fn passive_exit_keeps_the_first_wake_and_needs_a_real_inventory() -> Result<(), Box<dyn Error>> {
    let (scanner, jobs, _notify) = harness()?;
    let mut trees = Trees::new(false);
    trees.scanner = Some(scanner);
    let id = trees.insert(PID, None, 0, Exec::Running);
    let prior = trees.next_wake();
    assert!(prior.is_none());
    trees.map.get_mut(&id).ok_or("missing tree")?.exit = Some(Exit::Code(0));
    let start = Instant::now();
    trees.schedule_exits(prior, false);
    let wake = trees.next_wake().ok_or("missing wake")?;
    assert!(wake >= start + SWEEP && wake <= Instant::now() + SWEEP);
    trees.schedule_exits(Some(wake), false);
    assert_eq!(trees.next_wake(), Some(wake));
    let mut out = Vec::new();
    trees.sweep(start, &mut out);
    assert!(jobs.try_recv().is_err());
    assert_eq!(trees.map[&id].empty_scans, 0);
    trees.sweep(wake, &mut out);
    let job = jobs.try_recv()?;
    assert!(job.answer.try_send(Some(Inventory::default())).is_ok());
    trees.sweep(wake, &mut out);
    assert_eq!(trees.map[&id].empty_scans, 1);
    assert!(!trees.map[&id].gone);
    assert!(out.is_empty());
    Ok(())
}

#[test]
fn stop_and_host_death_preempt_the_passive_wake() -> Result<(), Box<dyn Error>> {
    let (scanner, jobs, _notify) = harness()?;
    let mut trees = Trees::new(false);
    trees.scanner = Some(scanner);
    let id = trees.insert(PID, None, 0, Exec::Running);
    trees.map.get_mut(&id).ok_or("missing tree")?.exit = Some(Exit::Code(0));
    trees.schedule_exits(None, false);
    let at = Instant::now();
    let mut out = Vec::new();
    trees.stop(Some(7), id, 250, at, &mut out);
    assert!(trees.next_scan <= Instant::now());
    let deadline = at + Duration::from_millis(250);
    trees.schedule_exits(Some(deadline), true);
    assert!(trees.next_scan <= Instant::now());
    assert_eq!(trees.last_deadline(), Some(deadline));
    // The loop captured at before observing exits. An already due sweep must run this turn.
    trees.schedule_exits(Some(at), true);
    assert_eq!(trees.next_scan, at);
    trees.host_death(at);
    assert!(trees.scanner.is_none());
    assert!(trees.next_scan <= Instant::now());
    assert!(jobs.try_recv().is_err());
    assert_eq!(trees.map[&id].empty_scans, 0);
    assert!(out.is_empty());
    Ok(())
}
