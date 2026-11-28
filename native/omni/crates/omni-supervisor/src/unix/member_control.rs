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
pub(super) fn stop(trees: &mut Trees, req: u64, id: u64, members: Vec<ControlMember>, out: &mut Vec<Msg>) {
    use omni_proto::SelectiveStopOutcome;
    use std::os::fd::AsRawFd;

    let admitted = (|| {
        let tree = trees
            .map
            .get(&id)
            .filter(|tree| !tree.released && !tree.gone && tree.exit.is_none() && tree.stop.is_none())?;
        let [identity] = members.as_slice() else { return None };
        let pid = i32::try_from(identity.pid).ok()?;
        if pid != tree.pid || !tree.member.as_ref()?.matches(pid) {
            return None;
        }
        let pin = super::watch::pin_session_member(pid, tree.pid, Some(identity.birth)).ok()??;
        if !tree.member.as_ref()?.matches(pid) {
            return None;
        }
        Some(pin)
    })();
    let Some(pin) = admitted else {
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
    let mut pollfd = libc::pollfd {
        fd: pin.as_raw_fd(),
        events: libc::POLLIN,
        revents: 0,
    };
    // SAFETY: pollfd points to one initialized pidfd; the zero timeout does not block the supervisor.
    let observed = unsafe { libc::poll(&raw mut pollfd, 1, 0) } > 0
        && pollfd.revents & libc::POLLIN != 0
        && pollfd.revents & !(libc::POLLIN | libc::POLLHUP) == 0;
    out.push(Msg::ControlResults {
        req,
        id,
        outcomes: vec![if sent && observed {
            SelectiveStopOutcome::Exited
        } else {
            SelectiveStopOutcome::Unknown
        }],
    });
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
    pub(super) fn control_stop(&mut self, req: u64, id: u64, members: Vec<ControlMember>) -> Result<(), super::Closed> {
        #[cfg(target_os = "linux")]
        if self.executable_policy.is_some() {
            stop(&mut self.trees, req, id, members, &mut self.out);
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
        Ok(())
    }
}
