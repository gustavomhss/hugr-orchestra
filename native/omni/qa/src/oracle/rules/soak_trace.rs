//! Ownership evidence from an already completed K1 classification. No additional process query or action.

use std::fs::OpenOptions;
use std::io::{self, Write};
use std::path::Path;

use serde_json::{Value, json};

use super::{Found, History, Id, Probe, Proc, STAMP};

const LIMIT: usize = 32;

pub(in crate::oracle) fn write(
    path: &Path,
    snapshot: &[Proc],
    history: &History,
    probe: &Probe,
    found: &Found,
    snapshot_at: u64,
) -> io::Result<()> {
    let rows = found
        .incomplete
        .iter()
        .take(LIMIT)
        .map(|pid| {
            snapshot
                .iter()
                .find(|p| p.pid == *pid)
                .map_or_else(|| json!({ "pid": pid, "missingSnapshotRow": true }), |p| {
                    evidence(snapshot, history, probe, p)
                })
        })
        .collect::<Vec<_>>();
    let evidence = json!({
        "qualifying": false,
        "snapshotStartedFiletime": snapshot_at,
        "probeSinceFiletime": probe.since,
        "namedRootCount": probe.roots.len(),
        "incompleteTotal": found.incomplete.len(),
        "incompleteTruncated": found.incomplete.len() > LIMIT,
        "incomplete": rows,
    });
    let mut file = OpenOptions::new().create_new(true).write(true).open(path)?;
    writeln!(file, "{evidence:#}")
}

fn evidence(snapshot: &[Proc], history: &History, probe: &Probe, candidate: &Proc) -> Value {
    let mut current = Id::of(candidate);
    let mut chain = Vec::new();
    let mut missing_parent = None;
    for _ in 0..LIMIT {
        let Some(seen) = history.seen.get(&current) else { break };
        let parent = history.parent(current);
        chain.push(json!({
            "identity": id(current),
            "reportedPpid": seen.ppid,
            "lastSnapshotStartedFiletime": seen.last_seen,
            "parent": parent.map(id),
        }));
        let Some(parent) = parent else {
            missing_parent = Some(seen.ppid);
            break;
        };
        current = parent;
    }
    let missing = missing_parent.map(|pid| {
        let live = snapshot.iter().find(|process| process.pid == pid).map(row);
        let known = history.by_pid.get(&pid).map_or(&[][..], Vec::as_slice);
        let generations = known
            .iter()
            .rev()
            .take(LIMIT)
            .map(|identity| {
                let seen = history.seen.get(identity);
                json!({
                    "identity": id(*identity),
                    "reportedPpid": seen.map(|seen| seen.ppid),
                    "lastSnapshotStartedFiletime": seen.map(|seen| seen.last_seen),
                    "anchor": history.anchors.contains(identity),
                })
            })
            .collect::<Vec<_>>();
        let mut matching = probe.roots.iter().filter(|root| root.pid == pid);
        let roots = matching
            .by_ref()
            .take(LIMIT)
            .map(|root| json!({
                "pid": root.pid,
                "fromFiletime": root.from,
                "acceptedFromFiletime": root.from.saturating_sub(STAMP),
                "toFiletime": root.to,
            }))
            .collect::<Vec<_>>();
        json!({
            "reportedPpid": pid,
            "liveGeneration": live,
            "knownGenerations": generations,
            "knownGenerationsTruncated": known.len() > LIMIT,
            "matchingRootWindows": roots,
            "matchingRootWindowsTruncated": matching.next().is_some(),
        })
    });
    json!({
        "candidate": row(candidate),
        "ancestry": chain,
        "ancestryTruncated": missing_parent.is_none() && chain.len() == LIMIT,
        "missingParent": missing,
    })
}

fn id(p: Id) -> Value {
    json!({ "pid": p.pid, "createdFiletime": p.created })
}

fn row(p: &Proc) -> Value {
    json!({ "pid": p.pid, "ppid": p.ppid, "createdFiletime": p.created, "image": p.name })
}
