//! Selective termination of identities captured by the supervisor from its own Job.
//! Requests are confined to identities pinned from the owning Job.

use std::collections::HashSet;
use std::io;
use std::os::windows::io::{AsRawHandle, HandleOrNull, OwnedHandle};
use std::time::{Duration, Instant};

use windows_sys::Win32::Foundation::{FALSE, WAIT_OBJECT_0, WAIT_TIMEOUT};
use windows_sys::Win32::System::JobObjects::IsProcessInJob;
use windows_sys::Win32::System::Threading::{
    OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE, TerminateProcess,
    WaitForSingleObject,
};

use super::{inventory, job};

/// Captured from a supervisor-owned Job snapshot, never from a caller's process number.
#[derive(Clone, Copy, Debug)]
pub(super) struct Member {
    pub pid: u32,
    pub birth: u64,
}

use omni_proto::SelectiveStopOutcome;

const MAX_PENDING_HANDLES: usize = 1024;
const RECEIPT_WINDOW: Duration = Duration::from_millis(100);
const RECEIPT_INTERVAL: Duration = Duration::from_millis(10);

/// Pinned process identities awaiting their one bounded post-request observation window.
pub(super) struct Receipt {
    handles: Vec<Option<OwnedHandle>>,
    outcomes: Vec<Option<SelectiveStopOutcome>>,
    deadline: Instant,
    next_observation: Instant,
}

impl Receipt {
    pub(super) fn start(
        job: &OwnedHandle,
        selected: &[Member],
        already_pending: usize,
    ) -> io::Result<Receipt> {
        validate(selected)?;
        if already_pending.saturating_add(selected.len()) > MAX_PENDING_HANDLES {
            return Err(io::Error::other("selective stop pending handle limit reached"));
        }
        let held = selected
            .iter()
            .map(|member| pin(job, member))
            .collect::<io::Result<Vec<_>>>()?;
        let requested: Vec<_> = held
            .iter()
            .map(|process| {
                // SAFETY: every handle has PROCESS_TERMINATE and stays open through observation.
                unsafe { TerminateProcess(process.as_raw_handle(), 1) != 0 }
            })
            .collect();
        let start = Instant::now();
        Ok(Receipt {
            handles: held
                .into_iter()
                .zip(&requested)
                .map(|(handle, requested)| (*requested).then_some(handle))
                .collect(),
            outcomes: requested
                .into_iter()
                .map(|requested| (!requested).then_some(SelectiveStopOutcome::Unknown))
                .collect(),
            deadline: start + RECEIPT_WINDOW,
            next_observation: start,
        })
    }

    pub(super) fn advance(&mut self, now: Instant) -> Option<Vec<SelectiveStopOutcome>> {
        if self.outcomes.iter().all(Option::is_some) {
            return self.outcomes.iter().copied().collect();
        }
        if now < self.next_observation {
            return None;
        }
        let expired = now >= self.deadline;
        for (handle, outcome) in self.handles.iter_mut().zip(&mut self.outcomes) {
            if outcome.is_some() {
                continue;
            }
            let Some(process) = handle.as_ref() else {
                *outcome = Some(SelectiveStopOutcome::Unknown);
                continue;
            };
            // SAFETY: the original validated process handle remains pinned and synchronized.
            let observed = unsafe { WaitForSingleObject(process.as_raw_handle(), 0) };
            *outcome = match observed {
                WAIT_OBJECT_0 => {
                    *handle = None;
                    Some(SelectiveStopOutcome::Exited)
                }
                WAIT_TIMEOUT if !expired => None,
                _ => {
                    *handle = None;
                    Some(SelectiveStopOutcome::Unknown)
                }
            };
        }
        if !expired {
            self.next_observation = (now + RECEIPT_INTERVAL).min(self.deadline);
        }
        self.outcomes.iter().copied().collect()
    }

    pub(super) fn next_due(&self) -> Instant {
        self.next_observation.min(self.deadline)
    }

    pub(super) fn held_handles(&self) -> usize {
        self.handles.iter().flatten().count()
    }
}

pub(super) struct PendingReceipt {
    req: u64,
    id: u64,
    receipt: Receipt,
}

impl PendingReceipt {
    fn next_due(&self) -> Instant {
        self.receipt.next_due()
    }

    fn held_handles(&self) -> usize {
        self.receipt.held_handles()
    }
}

/// Read a complete bounded snapshot; any uninspectable or exiting member refuses the list.
pub(super) fn list(job: &OwnedHandle) -> io::Result<Vec<Member>> {
    job::bounded_member_pids(job, 256)?
        .into_iter()
        .map(|pid| {
            let job::Probe::Member(handle) = job::probe(job, pid)? else {
                return Err(io::Error::other("Job member changed during control snapshot"));
            };
            // SAFETY: the process handle is valid and has synchronize access.
            if unsafe { WaitForSingleObject(handle.as_raw_handle(), 0) } != windows_sys::Win32::Foundation::WAIT_TIMEOUT
            {
                return Err(io::Error::other("Job member is not known live"));
            }
            Ok(Member {
                pid,
                birth: inventory::created(&handle)?,
            })
        })
        .collect()
}

/// All members are pinned and admitted before the first effect. A failed admission has no effects.
/// An Unknown outcome must be reconciled by observation, never retried automatically.
fn validate(selected: &[Member]) -> io::Result<()> {
    if selected.is_empty() || selected.len() > 256 {
        return Err(io::Error::other("invalid selective stop size"));
    }
    let mut seen = HashSet::new();
    if selected.iter().any(|member| !seen.insert(member.pid)) {
        return Err(io::Error::other("duplicate selective stop member"));
    }
    Ok(())
}

pub(super) fn pin(job: &OwnedHandle, member: &Member) -> io::Result<OwnedHandle> {
    // SAFETY: opens a non-inheritable handle; the result is checked for null.
    let handle = unsafe {
        OpenProcess(
            PROCESS_TERMINATE | PROCESS_SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION,
            FALSE,
            member.pid,
        )
    };
    // SAFETY: the handle is null or a fresh process handle.
    let handle = OwnedHandle::try_from(unsafe { HandleOrNull::from_raw_handle(handle) })
        .map_err(|_| io::Error::last_os_error())?;
    let mut inside = 0;
    // SAFETY: both handles and the output pointer are valid.
    if unsafe { IsProcessInJob(handle.as_raw_handle(), job.as_raw_handle(), &mut inside) } == 0 {
        return Err(io::Error::last_os_error());
    }
    if inside == 0 || inventory::created(&handle)? != member.birth {
        return Err(io::Error::other("selective stop identity does not belong to the Job"));
    }
    // A wait failure is also refusal, not proof that the process is live.
    // SAFETY: the pinned handle remains open and grants synchronize access.
    if unsafe { WaitForSingleObject(handle.as_raw_handle(), 0) } != windows_sys::Win32::Foundation::WAIT_TIMEOUT {
        return Err(io::Error::other("selective stop member is not known live"));
    }
    Ok(handle)
}

impl super::Supervisor {
    pub(super) fn enforce_control_stops(&mut self, now: Instant) {
        let mut completed = Vec::new();
        let mut index = 0;
        while index < self.control_stops.len() {
            let outcomes = self.control_stops[index].receipt.advance(now);
            if let Some(outcomes) = outcomes {
                let pending = self.control_stops.swap_remove(index);
                completed.push(omni_proto::Msg::ControlResults {
                    req: pending.req,
                    id: pending.id,
                    outcomes,
                });
            } else {
                index += 1;
            }
        }
        for reply in completed {
            self.send(&reply);
        }
    }

    pub(super) fn next_control_stop_wake(&self) -> Option<Instant> {
        self.control_stops.iter().map(PendingReceipt::next_due).min()
    }

    pub(super) fn abandon_control_stops(&mut self) {
        self.control_stops.clear();
    }

    pub(super) fn control_list(&mut self, req: u64, id: u64) -> omni_proto::Msg {
        let result = self.live(id).map(|tree| {
            if tree.gone || tree.stop.is_some() {
                return Err(io::Error::other("tree is not available for control"));
            }
            list(tree.inventory_job()?)
        });
        match result {
            None => omni_proto::Msg::Ack {
                req,
                id,
                result: omni_proto::Ack::Unknown,
            },
            Some(Err(_)) => omni_proto::Msg::Ack {
                req,
                id,
                result: omni_proto::Ack::Error,
            },
            Some(Ok(members)) => omni_proto::Msg::ControlMembers {
                req,
                id,
                members: members
                    .into_iter()
                    .map(|member| omni_proto::ControlMember {
                        pid: member.pid,
                        birth: member.birth,
                    })
                    .collect(),
            },
        }
    }

    pub(super) fn control_stop(
        &mut self,
        req: u64,
        id: u64,
        members: Vec<omni_proto::ControlMember>,
    ) {
        let already_pending = self
            .control_stops
            .iter()
            .map(PendingReceipt::held_handles)
            .fold(0usize, usize::saturating_add);
        let result = self.live(id).map(|tree| {
            if tree.gone || tree.stop.is_some() {
                return Err(io::Error::other("tree is not available for control"));
            }
            let selected: Vec<_> = members
                .into_iter()
                .map(|member| Member {
                    pid: member.pid,
                    birth: member.birth,
                })
                .collect();
            Receipt::start(tree.inventory_job()?, &selected, already_pending)
        });
        match result {
            None => self.send(&omni_proto::Msg::Ack {
                req,
                id,
                result: omni_proto::Ack::Unknown,
            }),
            Some(Err(_)) => self.send(&omni_proto::Msg::Ack {
                req,
                id,
                result: omni_proto::Ack::Error,
            }),
            Some(Ok(mut receipt)) => {
                let now = Instant::now();
                if let Some(outcomes) = receipt.advance(now) {
                    self.send(&omni_proto::Msg::ControlResults { req, id, outcomes });
                } else {
                    self.control_stops.push(PendingReceipt { req, id, receipt });
                }
            }
        }
    }
}
