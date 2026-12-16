//! Child completion records borrowing memory from their result.
use super::{Reply, c};
use hugr_fabric::{ControlMember, Data, FreezeOutcome, ProcessInfo, SelectiveStopOutcome, Stream};

impl Reply {
    pub(crate) fn positioned(
        stream: u32,
        bytes: Vec<u8>,
        lost_before: u64,
        position: Vec<u8>,
        line: Option<bool>,
    ) -> Self {
        let mut reply = Self::empty(c::KIND_OUTPUT_ITEM);
        let data = reply.buffer(bytes);
        let next_position = reply.buffer(position);
        let mut flags = if lost_before > 0 { c::OUTPUT_HAS_LOST_BEFORE } else { 0 };
        if line == Some(true) {
            flags |= c::OUTPUT_CONTINUES;
        }
        let base = c::OutputItem {
            struct_size: size_of::<c::OutputItemJ6>() as u32,
            stream,
            format: if line.is_some() {
                c::ITEM_FORMAT_UTF8_LINE
            } else {
                c::ITEM_FORMAT_BINARY_CHUNK
            },
            flags,
            lost_before,
            data,
        };
        reply.value(c::OutputItemJ6 { base, next_position });
        reply
    }
    pub(crate) fn exited(exit: hugr_fabric::Exit) -> Self {
        let mut reply = Self::empty(c::KIND_EXIT);
        reply.value = reply.exit(exit).cast();
        reply
    }

    pub(crate) fn chunk(stream: Stream, data: Data, lost_before: Option<u64>, line: Option<bool>) -> Self {
        let mut reply = Self::empty(c::KIND_OUTPUT_ITEM);
        let stream = match stream {
            Stream::Stdout => c::STREAM_STDOUT,
            Stream::Stderr => c::STREAM_STDERR,
            Stream::Pty => c::STREAM_PTY,
        };
        let format = match (&data, line) {
            (_, Some(_)) => c::ITEM_FORMAT_UTF8_LINE,
            (Data::Bytes(_), _) => c::ITEM_FORMAT_BINARY_CHUNK,
            (Data::Text(_), _) => c::ITEM_FORMAT_UTF8_CHUNK,
        };
        let mut flags = 0;
        if lost_before.is_some() {
            flags |= c::OUTPUT_HAS_LOST_BEFORE;
        }
        if line == Some(true) {
            flags |= c::OUTPUT_CONTINUES;
        }
        let data = reply.capture(data);
        reply.value(c::OutputItem {
            struct_size: size_of::<c::OutputItem>() as u32,
            stream,
            format,
            flags,
            lost_before: lost_before.unwrap_or_default(),
            data,
        });
        reply
    }

    pub(crate) fn processes(members: Vec<ProcessInfo>, footprint: Option<u64>, identity: Option<String>) -> Self {
        let mut reply = Self::empty(c::KIND_TREE_SAMPLE);
        let mut flags = 0;
        if footprint.is_some() {
            flags |= c::TREE_SAMPLE_HAS_PHYSICAL_FOOTPRINT;
        }
        if identity.is_some() {
            flags |= c::TREE_SAMPLE_HAS_FOOTPRINT_IDENTITY;
        }
        let footprint_identity = reply.buffer(identity.unwrap_or_default().into_bytes());
        let count = members.len();
        let members = members
            .into_iter()
            .map(|p| {
                let mut flags = 0;
                if p.parent_pid.is_some() {
                    flags |= c::PROCESS_HAS_PARENT;
                }
                if p.name.is_some() {
                    flags |= c::PROCESS_HAS_NAME;
                }
                c::ProcessInfo {
                    pid: p.pid,
                    parent_pid: p.parent_pid.unwrap_or_default(),
                    flags,
                    name: reply.buffer(p.name.unwrap_or_default().into_bytes()),
                }
            })
            .collect();
        let members = reply.list(members);
        reply.value(c::TreeSample {
            struct_size: size_of::<c::TreeSample>() as u32,
            flags,
            members,
            count,
            physical_footprint_bytes: footprint.unwrap_or_default(),
            footprint_identity,
        });
        reply
    }

    pub(crate) fn members(members: Vec<ControlMember>) -> Self {
        let mut reply = Self::empty(c::KIND_CONTROL_MEMBERS);
        let count = members.len();
        let items = reply.list(
            members
                .into_iter()
                .map(|m| c::ControlMember {
                    pid: m.pid,
                    birth: m.birth,
                })
                .collect(),
        );
        reply.value(c::ControlMembers {
            struct_size: size_of::<c::ControlMembers>() as u32,
            items,
            count,
        });
        reply
    }

    pub(crate) fn outcomes(rows: Vec<SelectiveStopOutcome>) -> Self {
        let mut reply = Self::empty(c::KIND_SELECTIVE_OUTCOMES);
        let count = rows.len();
        let items = reply.list(
            rows.into_iter()
                .map(|r| match r {
                    SelectiveStopOutcome::Exited => c::SELECTIVE_OUTCOME_EXITED,
                    SelectiveStopOutcome::Unknown => c::SELECTIVE_OUTCOME_UNKNOWN,
                })
                .collect(),
        );
        reply.value(c::SelectiveOutcomes {
            struct_size: size_of::<c::SelectiveOutcomes>() as u32,
            items,
            count,
        });
        reply
    }

    pub(crate) fn changed(value: FreezeOutcome) -> Self {
        let mut reply = Self::empty(c::KIND_FREEZE_OUTCOME);
        let outcome = match value {
            FreezeOutcome::Unknown => c::FREEZE_OUTCOME_UNKNOWN,
            FreezeOutcome::Refused => c::FREEZE_OUTCOME_REFUSED,
            FreezeOutcome::Changed => c::FREEZE_OUTCOME_CHANGED,
        };
        reply.value(c::FreezeOutcome {
            struct_size: size_of::<c::FreezeOutcome>() as u32,
            outcome,
        });
        reply
    }
}
