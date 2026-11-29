use super::trees::Trees;
#[cfg(target_os = "linux")]
use omni_proto::FreezeOutcome;
use omni_proto::{Ack, ControlMember, Msg};

#[cfg(target_os = "linux")]
pub(super) fn list(trees: &mut Trees, req: u64, id: u64, out: &mut Vec<Msg>) {
    let Some(tree) = trees.map.get(&id).filter(|t| !t.released) else {
        out.push(Msg::Ack {
            req,
            id,
            result: Ack::Unknown,
        });
        return;
    };
    let Some(member) = tree.member.as_ref().filter(|_| !tree.gone) else {
        out.push(Msg::Ack {
            req,
            id,
            result: Ack::Error,
        });
        return;
    };
    let identity = (|| -> std::io::Result<Option<ControlMember>> {
        let Some(birth) = super::procs::member_birth(tree.pid, tree.pid)? else {
            return Ok(None);
        };
        let Some(_pin) = super::watch::pin_session_member(tree.pid, tree.pid, Some(birth))? else {
            return Ok(None);
        };
        if !member.matches(tree.pid) {
            return Ok(None);
        }
        Ok(Some(ControlMember {
            pid: tree.pid.cast_unsigned(),
            birth,
        }))
    })();
    match identity {
        Ok(member) => out.push(Msg::ControlMembers {
            req,
            id,
            members: member.into_iter().collect(),
        }),
        Err(_) => out.push(Msg::Ack {
            req,
            id,
            result: Ack::Error,
        }),
    }
}

#[cfg(target_os = "linux")]
pub(super) fn freeze(trees: &mut Trees, req: u64, id: u64, identity: ControlMember, paused: bool, out: &mut Vec<Msg>) {
    let outcome = (|| {
        let tree = trees.map.get_mut(&id).filter(|t| !t.released && !t.gone)?;
        let pid = i32::try_from(identity.pid).ok()?;
        if pid != tree.pid {
            return None;
        }
        let member = tree.member.as_mut()?;
        let _pin = super::watch::pin_session_member(pid, tree.pid, Some(identity.birth)).ok()??;
        if !member.matches(pid) {
            return None;
        }
        Some(match member.set_paused(paused) {
            super::isolated::PauseResult::Changed => FreezeOutcome::Changed,
            super::isolated::PauseResult::Refused => FreezeOutcome::Refused,
            super::isolated::PauseResult::Unknown => FreezeOutcome::Unknown,
        })
    })()
    .unwrap_or(FreezeOutcome::Unknown);
    out.push(Msg::ControlFreezeResult { req, id, outcome });
}

#[cfg(target_os = "linux")]
pub(super) fn stop(
    trees: &mut Trees,
    pending: &mut PendingStops,
    watch: &super::watch::HostWatch,
    req: u64,
    id: u64,
    members: Vec<ControlMember>,
    out: &mut Vec<Msg>,
) {
    use omni_proto::SelectiveStopOutcome;
    use std::os::fd::AsRawFd;

    let admitted = match members.as_slice() {
        [member] => admit_batch(
            trees,
            pending,
            watch,
            &[BatchTarget {
                tree: id,
                member: *member,
            }],
        ),
        _ => None,
    };
    let Some(mut pins) = admitted else {
        out.push(Msg::Ack {
            req,
            id,
            result: Ack::Error,
        });
        return;
    };
    let Some(pin) = pins.pop() else {
        out.push(Msg::Ack {
            req,
            id,
            result: Ack::Error,
        });
        return;
    };
    // SAFETY: the pidfd pins the identity just admitted from this supervisor's protected single-member cgroup.
    let sent = unsafe {
        libc::syscall(
            libc::SYS_pidfd_send_signal,
            pin.as_raw_fd(),
            libc::SIGKILL,
            std::ptr::null::<libc::siginfo_t>(),
            0,
        )
    } == 0;
    if sent {
        pending.push(req, id, pin);
    } else {
        out.push(Msg::ControlResults {
            req,
            id,
            outcomes: vec![SelectiveStopOutcome::Unknown],
        });
    }
}

/// One exact member of a tree registered with this supervisor.
#[cfg(target_os = "linux")]
#[derive(Clone, Copy)]
pub(super) struct BatchTarget {
    pub tree: u64,
    pub member: ControlMember,
}

/// Pins every target before allowing the caller to signal any of them.
#[cfg(target_os = "linux")]
pub(super) fn admit_batch(
    trees: &Trees,
    pending: &PendingStops,
    watch: &super::watch::HostWatch,
    targets: &[BatchTarget],
) -> Option<Vec<std::os::fd::OwnedFd>> {
    use std::collections::HashSet;
    if targets.is_empty() || targets.len() > 64 || pending.len().checked_add(targets.len())? > 64 {
        return None;
    }
    let mut ids = HashSet::new();
    let mut pids = HashSet::new();
    let mut pins = Vec::with_capacity(targets.len());
    if targets
        .iter()
        .any(|target| !ids.insert(target.tree) || !pids.insert(target.member.pid) || pending.contains(target.tree))
    {
        return None;
    }
    for target in targets {
        let tree = trees
            .map
            .get(&target.tree)
            .filter(|tree| !tree.released && !tree.gone && tree.exit.is_none() && tree.stop.is_none())?;
        let pid = i32::try_from(target.member.pid).ok()?;
        if pid != tree.pid || !tree.member.as_ref()?.matches(pid) {
            return None;
        }
        pins.push(super::watch::pin_session_member(pid, tree.pid, Some(target.member.birth)).ok()??);
    }
    // Recheck every protected leaf after all pidfds are held, before returning any admission.
    for target in targets {
        let tree = trees.map.get(&target.tree)?;
        if !tree.member.as_ref()?.matches(tree.pid) {
            return None;
        }
    }
    watch.live_peer()?;
    Some(pins)
}

#[cfg(target_os = "macos")]
pub(super) fn list(_: &mut Trees, req: u64, id: u64, out: &mut Vec<Msg>) {
    out.push(Msg::Ack {
        req,
        id,
        result: Ack::Error,
    });
}

#[cfg(target_os = "macos")]
pub(super) fn freeze(_: &mut Trees, req: u64, id: u64, _: ControlMember, _: bool, out: &mut Vec<Msg>) {
    out.push(Msg::Ack {
        req,
        id,
        result: Ack::Error,
    });
}

impl super::Sup {
    pub(super) fn control_stop(&mut self, req: u64, id: u64, members: Vec<ControlMember>) {
        #[cfg(target_os = "linux")]
        if self.executable_policy.is_some() {
            stop(
                &mut self.trees,
                &mut self.pending_stop,
                &self.watch,
                req,
                id,
                members,
                &mut self.out,
            );
        } else {
            self.out.push(Msg::Ack {
                req,
                id,
                result: Ack::Error,
            });
        }
        #[cfg(target_os = "macos")]
        {
            let _ = members;
            self.out.push(Msg::Ack {
                req,
                id,
                result: Ack::Error,
            });
        }
    }
}

#[cfg(target_os = "linux")]
#[derive(Default)]
pub(super) struct PendingStops {
    pending: Vec<PendingStop>,
    pub(super) batches: Vec<super::member_control_batch::PendingBatch>,
}

#[cfg(target_os = "linux")]
struct PendingStop {
    req: u64,
    id: u64,
    pidfd: std::os::fd::OwnedFd,
    deadline: std::time::Instant,
}

#[cfg(target_os = "linux")]
impl PendingStops {
    pub(super) fn len(&self) -> usize {
        self.pending.len() + self.batches.iter().map(|batch| batch.len()).sum::<usize>()
    }

    fn contains(&self, id: u64) -> bool {
        self.pending.iter().any(|pending| pending.id == id) || self.batches.iter().any(|batch| batch.contains(id))
    }

    fn push(&mut self, req: u64, id: u64, pidfd: std::os::fd::OwnedFd) {
        self.pending.push(PendingStop {
            req,
            id,
            pidfd,
            deadline: std::time::Instant::now() + std::time::Duration::from_secs(2),
        });
    }

    pub(super) fn clear(&mut self) {
        self.pending.clear();
        self.batches.clear();
    }

    pub(super) fn watch(&self, fds: &mut Vec<libc::pollfd>) -> (usize, Option<std::time::Instant>) {
        use std::os::fd::AsRawFd;
        let start = fds.len();
        fds.extend(
            self.pending
                .iter()
                .map(|pending| super::pollfd(pending.pidfd.as_raw_fd(), libc::POLLIN)),
        );
        for batch in &self.batches {
            batch.watch(fds);
        }
        (start, self.pending.iter().map(|pending| pending.deadline).chain(self.batches.iter().map(|batch| batch.deadline())).min())
    }

    pub(super) fn advance(&mut self, now: std::time::Instant, events: &[i16], out: &mut Vec<Msg>) {
        use omni_proto::SelectiveStopOutcome;
        let single_count = self.pending.len();
        let mut waiting = Vec::new();
        for (index, pending) in self.pending.drain(..).enumerate() {
            let event = events.get(index).copied().unwrap_or(libc::POLLERR);
            let state = if event & !(libc::POLLIN | libc::POLLHUP) != 0 {
                Some(SelectiveStopOutcome::Unknown)
            } else if event & libc::POLLIN != 0 {
                Some(SelectiveStopOutcome::Exited)
            } else if event != 0 || now >= pending.deadline {
                Some(SelectiveStopOutcome::Unknown)
            } else {
                None
            };
            if let Some(state) = state {
                out.push(Msg::ControlResults {
                    req: pending.req,
                    id: pending.id,
                    outcomes: vec![state],
                });
            } else {
                waiting.push(pending);
            }
        }
        self.pending = waiting;
        let mut offset = single_count;
        self.batches.retain_mut(|batch| {
            let end = offset + batch.len();
            let result = batch.advance(now, events.get(offset..end).unwrap_or(&[]));
            offset = end;
            if let Some(result) = result {
                out.push(result);
                return false;
            }
            true
        });
    }
}

#[cfg(all(test, target_os = "linux"))]
mod pending_tests {
    use super::super::trees::Trees;
    use super::{BatchTarget, PendingStops, admit_batch};
    use omni_proto::{ControlMember, Msg, SelectiveStopOutcome};
    use std::os::fd::OwnedFd;
    use std::os::unix::net::UnixStream;
    use std::time::{Duration, Instant};

    fn descriptor() -> std::io::Result<OwnedFd> {
        Ok(UnixStream::pair()?.0.into())
    }

    #[test]
    fn batch_admission_refuses_empty_duplicate_unknown_and_oversized_targets() {
        let trees = Trees::new(true);
        let pending = PendingStops::default();
        let watch = super::super::watch::HostWatch::arm(std::process::id() as i32);
        let target = BatchTarget {
            tree: 1,
            member: ControlMember { pid: 1, birth: 1 },
        };
        assert!(admit_batch(&trees, &pending, &watch, &[]).is_none());
        assert!(admit_batch(&trees, &pending, &watch, &[target]).is_none());
        assert!(admit_batch(&trees, &pending, &watch, &[target, target]).is_none());
        assert!(admit_batch(&trees, &pending, &watch, &[target; 65]).is_none());
    }

    #[test]
    fn stop_receipts_are_bounded_and_emitted_once() -> std::io::Result<()> {
        let mut pending = PendingStops::default();
        let mut out = Vec::new();
        pending.push(11, 1, descriptor()?);
        pending.push(12, 2, descriptor()?);
        pending.push(13, 3, descriptor()?);
        let now = Instant::now();
        pending.pending[2].deadline = now;
        let mut fds = Vec::new();
        let (_, deadline) = pending.watch(&mut fds);
        assert_eq!(fds.len(), 3);
        assert_eq!(deadline, Some(now));
        pending.advance(now, &[libc::POLLIN, libc::POLLERR, 0], &mut out);
        assert!(
            matches!(&out[0], Msg::ControlResults { req: 11, outcomes, .. } if matches!(outcomes.as_slice(), [SelectiveStopOutcome::Exited]))
        );
        assert!(
            matches!(&out[1], Msg::ControlResults { req: 12, outcomes, .. } if matches!(outcomes.as_slice(), [SelectiveStopOutcome::Unknown]))
        );
        assert!(
            matches!(&out[2], Msg::ControlResults { req: 13, outcomes, .. } if matches!(outcomes.as_slice(), [SelectiveStopOutcome::Unknown]))
        );
        pending.advance(now + Duration::from_secs(3), &[], &mut out);
        assert_eq!(out.len(), 3);
        assert_eq!(pending.len(), 0);
        Ok(())
    }
}
