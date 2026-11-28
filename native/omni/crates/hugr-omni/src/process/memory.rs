//! The memory cap of a tree (`max_rss_bytes`): while the tree lives, its resident memory is sampled every
//! `PERIOD`, and above the cap the supervisor stops the tree with the cause `MemoryExceeded`. The sample
//! counts only the supervisor's inventory: Unix session members or Windows Job members. A descendant that
//! leaves that boundary is neither charged to the tree nor included in its stop.

use std::collections::HashMap;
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
        let Ok(sample) = tokio::task::spawn_blocking(move || resident(&pids))
        .await
        else {
            continue;
        };
        let Some(sample) = sample else {
            continue;
        };
        let rss = sample.values().map(|(_, rss)| rss).sum::<u64>();
        if rss > cap {
            // A member may leave or a PID may be recycled while the OS tables are read. Do not act on an
            // incomplete or changed inventory, or on readings belonging to a different process identity.
            let Ok(confirmed) = inner.life.inventory().await else {
                continue;
            };
            let confirmed: Vec<Pid> = confirmed.iter().map(|member| Pid::from_u32(member.pid)).collect();
            let Ok(Some(again)) = tokio::task::spawn_blocking(move || resident(&confirmed)).await else {
                continue;
            };
            if sample.len() != again.len()
                || sample.iter().any(|(pid, (birth, _))| again.get(pid).is_none_or(|(other, _)| birth != other))
            {
                continue;
            }
            let rss = again.values().map(|(_, rss)| rss).sum::<u64>();
            if rss <= cap {
                continue;
            }
            let sampled_at = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .ok()
                .and_then(|time| u64::try_from(time.as_millis()).ok());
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

/// The resident bytes and start time of exactly the inventoried processes. Missing readings invalidate the sample.
fn resident(members: &[Pid]) -> Option<HashMap<Pid, ((u64, u64), u64)>> {
    #[cfg(target_os = "linux")]
    let before: HashMap<_, _> = members.iter().map(|pid| Some((*pid, linux_identity(*pid)?))).collect::<Option<_>>()?;
    let mut system = System::new();
    // Tasks off: on Linux each thread would be listed with its process' whole RSS.
    system.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().without_tasks().with_memory(),
    );
    members
        .iter()
        .map(|pid| {
            let process = system.processes().get(pid)?;
            let birth = identity(*pid, process)?;
            #[cfg(target_os = "linux")]
            if before.get(pid) != Some(&birth) {
                return None;
            }
            Some((*pid, (birth, process.memory())))
        })
        .collect()
}

// Linux start ticks and session come from one stat, so a recycled PID or a departure cannot retain identity.
#[cfg(target_os = "linux")]
fn identity(pid: Pid, _: &sysinfo::Process) -> Option<(u64, u64)> {
    linux_identity(pid)
}

#[cfg(target_os = "linux")]
fn linux_identity(pid: Pid) -> Option<(u64, u64)> {
    let stat = std::fs::read_to_string(format!("/proc/{}/stat", pid.as_u32())).ok()?;
    let fields: Vec<_> = stat.rsplit_once(')')?.1.split_ascii_whitespace().collect();
    Some((fields.get(3)?.parse().ok()?, fields.get(19)?.parse().ok()?))
}

#[cfg(not(target_os = "linux"))]
fn identity(_: Pid, process: &sysinfo::Process) -> Option<(u64, u64)> {
    Some((process.start_time(), 0))
}
