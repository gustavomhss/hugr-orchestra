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
pub(super) fn arm(rt: &Handle, inner: &Arc<Inner>, root: u32, cap: Option<u64>) {
    if let Some(cap) = cap {
        rt.spawn(watch(Arc::downgrade(inner), root, cap));
    }
}

/// Holds the child only while it samples, so a dropped child (whose drop kills the tree) ends the watch. It ends
/// too once the tree lists nothing or its inventory is terminal. A recoverable failure retries next period.
async fn watch(child: Weak<Inner>, root: u32, cap: u64) {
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
        let Ok((rss, members_rss, sampled_at)) = tokio::task::spawn_blocking(move || {
            let (rss, members_rss) = resident(&pids, root);
            let sampled_at = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .ok()
                .and_then(|time| u64::try_from(time.as_millis()).ok());
            (rss, members_rss, sampled_at)
        })
        .await
        else {
            continue;
        };
        if rss > cap {
            // Forced at once (no grace): a tree growing past its cap gets no time to grow further. A failure here
            // (the supervisor is gone) also reaches every waiter of the child on its own.
            let sample = members_rss
                .filter(|rss| *rss > cap)
                .zip(sampled_at)
                .map(|(rss, sampled_at)| MemoryLimit {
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
fn resident(roots: &[Pid], root: u32) -> (u64, Option<u64>) {
    // Bracket the OS snapshot with session and birth checks for receipt attribution. This does not affect
    // the legacy total or whether the watchdog stops the tree.
    #[cfg(target_os = "linux")]
    let before: Option<HashMap<_, _>> = roots
        .iter()
        .map(|pid| Some((*pid, member_identity(*pid, root)?)))
        .collect();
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
    let total = counted
        .iter()
        .filter_map(|pid| processes.get(pid))
        .map(sysinfo::Process::memory)
        .sum();
    #[cfg(target_os = "linux")]
    let members = before.and_then(|before| {
        roots.iter().try_fold(0u64, |sum, pid| {
            let process = processes.get(pid)?;
            if before.get(pid) != Some(&member_identity(*pid, root)?) {
                return None;
            }
            sum.checked_add(process.memory())
        })
    });
    // The non-Linux watchdog and receipt retain their existing behavior.
    #[cfg(not(target_os = "linux"))]
    let members = {
        let _ = root;
        Some(total)
    };
    (total, members)
}

#[cfg(target_os = "linux")]
fn member_identity(pid: Pid, root: u32) -> Option<(u64, u64)> {
    let stat = std::fs::read_to_string(format!("/proc/{}/stat", pid.as_u32())).ok()?;
    let fields: Vec<_> = stat.rsplit_once(')')?.1.split_ascii_whitespace().collect();
    let session: u32 = fields.get(3)?.parse().ok()?;
    if session != root {
        return None;
    }
    Some((fields.get(19)?.parse().ok()?, 0))
}

/// A complete membership sample on both sides of the OS query. Never use physical footprint as RSS.
pub(crate) async fn tree_rss(child: &super::Child) -> Result<Option<(u64, u64)>, crate::error::Error> {
    let members = child.observe_processes().await?;
    if members.is_empty() {
        return Ok(None);
    }
    let mut ids: Vec<_> = members.into_iter().map(|member| member.pid).collect();
    ids.sort_unstable();
    let query: Vec<_> = ids.iter().copied().map(Pid::from_u32).collect();
    let sample = crate::client::runtime()?
        .spawn_blocking(move || {
            let mut system = System::new();
            system.refresh_processes_specifics(
                ProcessesToUpdate::Some(&query),
                true,
                ProcessRefreshKind::nothing().without_tasks().with_memory(),
            );
            let bytes = query.iter().try_fold(0u64, |sum, id| {
                let resident = system.process(*id)?.memory();
                // A missing per-process read can appear as zero. This API has no proof of a real zero.
                if resident == 0 { None } else { sum.checked_add(resident) }
            })?;
            let time = SystemTime::now().duration_since(UNIX_EPOCH).ok()?;
            Some((bytes, u64::try_from(time.as_millis()).ok()?))
        })
        .await
        .ok()
        .flatten();
    let mut after: Vec<_> = child
        .observe_processes()
        .await?
        .into_iter()
        .map(|member| member.pid)
        .collect();
    after.sort_unstable();
    Ok(if after == ids { sample } else { None })
}
