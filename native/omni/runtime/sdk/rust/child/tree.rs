//! Snapshot and selective operations scoped to this producer's child handles.
use super::*;

/// Direct information copied while the private child remains borrowed.
#[derive(Debug)]
pub struct Info {
    /// Native root process ID.
    pub pid: u32,
    /// Opaque supervisor generation and tree ID.
    pub tree_id: String,
    /// Whether the child has a terminal.
    pub terminal: bool,
    /// Observed loss on the first stream.
    pub dropped_stdout: u64,
    /// Observed loss on stderr.
    pub dropped_stderr: u64,
}

/// A process observed in one tree sample.
#[derive(Debug)]
pub struct Process {
    /// Process ID at the instant of the sample.
    pub pid: u32,
    /// Parent when known.
    pub parent_pid: Option<u32>,
    /// Observed name when available.
    pub name: Option<String>,
}

/// One native tree snapshot with optional operating system accounting.
#[derive(Debug)]
pub struct Sample {
    /// Membership at the instant of the sample.
    pub processes: Vec<Process>,
    /// Native physical footprint, when available.
    pub physical_footprint_bytes: Option<u64>,
    /// Native footprint identity when available.
    pub footprint_identity: Option<String>,
}

/// An exact PID and birth identity returned by the owning supervisor.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Member {
    /// Native process ID.
    pub pid: u32,
    /// Birth identity scoped to this supervisor.
    pub birth: u64,
}

impl Member {
    fn raw(self) -> c::ControlMember {
        c::ControlMember {
            pid: self.pid,
            birth: self.birth,
        }
    }
}

impl Child {
    /// Copy the current counters, PID and tree identity.
    pub fn info(&self) -> Result<Info, Error> {
        let info = self.context.api.child_info.ok_or(INVALID)?;
        let mut result = c::ChildInfo {
            struct_size: size_of::<c::ChildInfo>() as u32,
            pid: 0,
            mode: 0,
            format: 0,
            tree_id: bytes(&[]),
            dropped_stdout: 0,
            dropped_stderr: 0,
        };
        // SAFETY: result is an exclusive, initialized, full-sized child information record.
        let status = unsafe { info(self.id, &mut result) };
        if status != c::STATUS_OK {
            return Err(Error::Status(status));
        }
        let id = result.tree_id;
        if id.data.is_null()
            || id.len == 0
            || id.len > isize::MAX as usize
            || id.data.addr().checked_add(id.len).is_none()
        {
            return Err(INVALID);
        }
        // SAFETY: the producer holds the immutable ID through release of this borrowed Child.
        let identity = unsafe { std::slice::from_raw_parts(id.data, id.len) };
        Ok(Info {
            pid: result.pid,
            tree_id: std::str::from_utf8(identity).map_err(|_| INVALID)?.to_owned(),
            terminal: result.mode == c::CHILD_MODE_PTY,
            dropped_stdout: result.dropped_stdout,
            dropped_stderr: result.dropped_stderr,
        })
    }

    /// Processes currently supervised in this tree.
    pub async fn processes(&self) -> Result<Vec<Process>, Error> {
        Ok(self.sample(c::TREE_READ_PROCESSES).await?.processes)
    }

    /// Observe membership without turning an observation deadline into a supervisor stop.
    pub async fn observe_processes(&self) -> Result<Vec<Process>, Error> {
        Ok(self.sample(c::TREE_READ_OBSERVE_PROCESSES).await?.processes)
    }

    /// Observe membership and any native physical footprint.
    pub async fn observe_tree(&self) -> Result<Sample, Error> {
        self.sample(c::TREE_READ_OBSERVE_TREE).await
    }

    async fn sample(&self, mode: u32) -> Result<Sample, Error> {
        let read = self.context.api.tree_read_start.ok_or(INVALID)?;
        let options = c::TreeReadOptions {
            struct_size: size_of::<c::TreeReadOptions>() as u32,
            mode,
        };
        let receipt = self
            .context
            .submit(|tag, op, err| {
                // SAFETY: the caller lends the options through submission only.
                unsafe { read(self.context.id, tag, self.id, &options, op, err) }
            })?
            .await?;
        let view = receipt.checked(c::KIND_TREE_SAMPLE)?;
        let sample = receipt.read(view.value.cast::<c::TreeSample>())?;
        let mut processes = Vec::new();
        for p in receipt.slice(sample.members, sample.count)? {
            processes.push(Process {
                pid: p.pid,
                parent_pid: (p.flags & c::PROCESS_HAS_PARENT != 0).then_some(p.parent_pid),
                name: (p.flags & c::PROCESS_HAS_NAME != 0)
                    .then(|| receipt.text(p.name))
                    .transpose()?,
            });
        }
        Ok(Sample {
            processes,
            physical_footprint_bytes: (sample.flags & c::TREE_SAMPLE_HAS_PHYSICAL_FOOTPRINT != 0)
                .then_some(sample.physical_footprint_bytes),
            footprint_identity: (sample.flags & c::TREE_SAMPLE_HAS_FOOTPRINT_IDENTITY != 0)
                .then(|| receipt.text(sample.footprint_identity))
                .transpose()?,
        })
    }

    /// Return native control identities on systems exposing selective control.
    pub async fn control_members(&self) -> Result<Vec<Member>, Error> {
        let members = self.context.api.control_members_start.ok_or(INVALID)?;
        let receipt = self
            .context
            .submit(|tag, op, err| {
                // SAFETY: handle is live and outputs come from this context's submission.
                unsafe { members(self.context.id, tag, self.id, op, err) }
            })?
            .await?;
        let view = receipt.checked(c::KIND_CONTROL_MEMBERS)?;
        let list = receipt.read(view.value.cast::<c::ControlMembers>())?;
        Ok(receipt
            .slice(list.items, list.count)?
            .iter()
            .map(|m| Member {
                pid: m.pid,
                birth: m.birth,
            })
            .collect())
    }

    /// Pause or resume one exact observed identity. Preserve the ABI outcome including unknown.
    pub async fn freeze_member(&self, member: Member, pause: bool) -> Result<u32, Error> {
        let freeze = self.context.api.freeze_member_start.ok_or(INVALID)?;
        let change = c::MemberChange {
            struct_size: size_of::<c::MemberChange>() as u32,
            action: if pause {
                c::MEMBER_ACTION_PAUSE
            } else {
                c::MEMBER_ACTION_RESUME
            },
            member: member.raw(),
        };
        let receipt = self
            .context
            .submit(|tag, op, err| {
                // SAFETY: the native identity and action are copied during submission.
                unsafe { freeze(self.context.id, tag, self.id, &change, op, err) }
            })?
            .await?;
        let view = receipt.checked(c::KIND_FREEZE_OUTCOME)?;
        Ok(receipt.read(view.value.cast::<c::FreezeOutcome>())?.outcome)
    }

    /// Stop a selected set in this tree. Unknown remains separate from a confirmed exit.
    pub async fn stop_selected(&self, members: &[Member]) -> Result<Vec<u32>, Error> {
        let targets: Vec<_> = members.iter().map(|&member| (self, member)).collect();
        self.select(&targets, c::SELECTION_SINGLE_TREE).await
    }

    /// Submit a batch belonging to one isolated supervisor and ABI context.
    pub async fn stop_selected_batch(targets: &[(&Child, Member)]) -> Result<Vec<u32>, Error> {
        let &(first, _) = targets.first().ok_or(Error::Status(c::STATUS_INVALID_ARGUMENT))?;
        first.select(targets, c::SELECTION_ISOLATED_BATCH).await
    }

    async fn select(&self, targets: &[(&Child, Member)], mode: u32) -> Result<Vec<u32>, Error> {
        if targets.is_empty()
            || targets
                .iter()
                .any(|(child, _)| !Arc::ptr_eq(&self.context, &child.context))
        {
            return Err(Error::Status(c::STATUS_INVALID_ARGUMENT));
        }
        let stop = self.context.api.stop_selected_start.ok_or(INVALID)?;
        let operation = {
            let list: Vec<_> = targets
                .iter()
                .map(|(child, member)| c::SelectedTarget {
                    child: child.id,
                    member: member.raw(),
                })
                .collect();
            let selection = c::SelectedStop {
                struct_size: size_of::<c::SelectedStop>() as u32,
                mode,
                targets: list.as_ptr(),
                count: list.len(),
            };
            self.context.submit(|tag, op, err| {
                // SAFETY: all selected child handles and the complete array are borrowed through return.
                unsafe { stop(self.context.id, tag, &selection, op, err) }
            })?
        };
        let receipt = operation.await?;
        let view = receipt.checked(c::KIND_SELECTIVE_OUTCOMES)?;
        let outcomes = receipt.read(view.value.cast::<c::SelectiveOutcomes>())?;
        if outcomes.count != targets.len() {
            return Err(INVALID);
        }
        Ok(receipt.slice(outcomes.items, outcomes.count)?.to_vec())
    }
}
