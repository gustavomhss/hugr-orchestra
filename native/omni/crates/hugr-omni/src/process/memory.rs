//! The memory cap of a tree (`max_rss_bytes`): while the tree lives, its resident memory is sampled every
//! `PERIOD`, and above the cap the whole tree is killed with the cause `MemoryExceeded`, apart from `Timeout` and
//! the root's own `Exit`. The sample counts every descendant of the tree's members, also one that left their session:
//! a jail such as bubblewrap (`--new-session`) runs its workload in a session of its own, and only the jail itself
//! would count otherwise. Killing the tree ends such a workload only through its jail (bubblewrap's
//! `--die-with-parent` and PID namespace); a descendant that escapes on its own is outside the stop, as for a
//! deadline. Like the deadline, it is armed for every child (`spawn()` and `run()` alike), never blocks
//! an executor, and holds nothing once the child is dropped or its tree is gone.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Weak};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
use tokio::runtime::Handle;

use super::child::Inner;
use crate::client::InventoryFailure;
use crate::types::MemoryLimit;

/// How often the tree's resident memory is read.
const PERIOD: Duration = Duration::from_millis(250);

/// Starts watching a started child; nothing without a cap.
pub(super) fn arm(rt: &Handle, inner: &Arc<Inner>, cap: Option<u64>) {
    if let Some(cap) = cap {
        rt.spawn(watch(Arc::downgrade(inner), cap));
    }
}

/// Holds the child only while it samples, so a dropped child (whose drop kills the tree) ends the watch. It ends
/// too once the tree lists nothing or its inventory is terminal. A recoverable failure retries next period.
async fn watch(child: Weak<Inner>, cap: u64) {
    loop {
        tokio::time::sleep(PERIOD).await;
        let Some(inner) = child.upgrade() else {
            return;
        };
        let members = match inner.life.inventory().await {
            Ok(members) => members,
            Err(InventoryFailure::Retryable(_)) => continue,
            Err(InventoryFailure::Terminal(_)) => return,
        };
        if members.is_empty() {
            return;
        }
        let pids: Vec<Pid> = members.iter().map(|m| Pid::from_u32(m.pid)).collect();
        // Reading the OS' tables is blocking work: off the runtime's workers.
        let Ok((rss, sampled_at)) = tokio::task::spawn_blocking(move || {
            let rss = resident(&pids);
            let sampled_at = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .ok()
                .and_then(|time| u64::try_from(time.as_millis()).ok());
            (rss, sampled_at)
        }).await else {
            continue;
        };
        if rss > cap {
            // Forced at once (no grace): a tree growing past its cap gets no time to grow further. A failure here
            // (the supervisor is gone) also reaches every waiter of the child on its own.
            let sample = sampled_at.map(|sampled_at| MemoryLimit {
                    tree_id: inner.life.tree_id(),
                    rss_bytes: rss,
                    limit_bytes: cap,
                    sampled_at,
                });
            let _ = inner.stop_memory(sample).await;
            return;
        }
    }
}

/// The resident bytes of `roots` and every descendant of theirs together; a process gone by now counts 0.
fn resident(roots: &[Pid]) -> u64 {
    let mut system = System::new();
    // Tasks off: on Linux each thread would be listed with its process' whole RSS.
    system.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().without_tasks().with_memory(),
    );
    let processes = system.processes();
    let mut children: HashMap<Pid, Vec<Pid>> = HashMap::new();
    for process in processes.values() {
        if let Some(parent) = process.parent() {
            children.entry(parent).or_default().push(process.pid());
        }
    }
    let mut counted = HashSet::new();
    let mut pending = roots.to_vec();
    while let Some(pid) = pending.pop() {
        if counted.insert(pid) {
            pending.extend(children.get(&pid).into_iter().flatten().copied());
        }
    }
    counted
        .iter()
        .filter_map(|pid| processes.get(pid))
        .map(sysinfo::Process::memory)
        .sum()
}
