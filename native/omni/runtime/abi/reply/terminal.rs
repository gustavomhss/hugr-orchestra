//! Terminal state and attention are projected from the same owner observation.
use super::{Reply, c, ptr};
use crate::{
    access::{Link, Subject},
    terminal::{Device, Notice},
};
use fabric_runtime::state::control::Participant;

impl Reply {
    fn terminal_key(&mut self, subject: &Subject) -> *const c::TerminalKey {
        match subject {
            Subject::Terminal(t, e, k) => self.term_key(t, e, k),
            _ => ptr::null(),
        }
    }
    fn attention_view(&mut self, subject: &Subject, n: &Notice) -> c::AttentionState {
        let terminal = self.terminal_key(subject);
        let notice_id = self.text(&n.id);
        let key = self.keep(c::AttentionKey { terminal, notice_id });
        c::AttentionState {
            struct_size: size_of::<c::AttentionState>() as u32,
            state: if n.pending {
                c::ATTENTION_STATE_PENDING
            } else {
                c::ATTENTION_STATE_RESOLVED
            },
            key,
            item_id: self.string_ptr(n.item.as_deref()),
            prompt: self.string_ptr(n.prompt.as_deref()),
            decision: self.string_ptr(n.decision.as_deref()),
        }
    }
    pub(crate) fn attention(subject: &Subject, n: &Notice) -> Self {
        let mut reply = Self::empty(c::KIND_ATTENTION);
        let value = reply.attention_view(subject, n);
        reply.value(value);
        reply
    }
    fn endpoint(&mut self, link: &Link, user: Option<&Participant>) -> *const c::EndpointId {
        user.map_or(ptr::null(), |user| {
            let instance_id = self.text(link.origin());
            let participant_id = self.text(&user.id);
            let connection_id = self.text(&user.connection.to_string());
            self.keep(c::EndpointId {
                instance_id,
                participant_id,
                connection_id,
            })
        })
    }

    fn control_view(&mut self, link: &Link, d: &Device, actions: u32) -> c::ControlState {
        let holder = self.endpoint(link, d.keyboard.holder());
        c::ControlState {
            struct_size: size_of::<c::ControlState>() as u32,
            terminal: self.terminal_key(&d.subject),
            state: if holder.is_null() {
                c::CONTROL_STATE_UNHELD
            } else {
                c::CONTROL_STATE_HELD
            },
            holder,
            return_to: self.endpoint(link, d.previous.as_ref()),
            version: self.string_ptr(Some(&d.keyboard.version().to_string())),
            actions: actions
                & (c::ACTION_WRITE | c::ACTION_TAKE | c::ACTION_TRANSFER | c::ACTION_RECEIVE | c::ACTION_STOP_TREE),
        }
    }

    pub(crate) fn control(link: &Link, d: &Device, actions: u32) -> Self {
        let mut reply = Self::empty(c::KIND_CONTROL);
        let value = reply.control_view(link, d, actions);
        reply.value(value);
        reply
    }

    pub(crate) fn terminal(link: &Link, d: &Device, actions: u32, gap: bool) -> Self {
        let mut reply = Self::empty(c::KIND_SNAPSHOT);
        let terminal = reply.terminal_key(&d.subject);
        let observation = reply.control_view(link, d, actions);
        let control = reply.keep(observation);
        let attention = d.notice.as_ref().map_or(ptr::null(), |n| {
            let value = reply.attention_view(&d.subject, n);
            reply.keep(value)
        });
        let state = reply.keep(c::TerminalState {
            struct_size: size_of::<c::TerminalState>() as u32,
            state: c::TERMINAL_STATE_ACTIVE,
            terminal,
            control,
            attention,
            attention_status: if d.notice.as_ref().is_some_and(|n| n.pending) {
                c::ATTENTION_STATUS_PRESENT
            } else {
                c::ATTENTION_STATUS_NONE
            },
        });
        let rows = reply.keep(c::StateRow {
            kind: c::ROW_TERMINAL,
            value: state.cast(),
        });
        let origin_id = reply.text(link.origin());
        reply.value(c::StateSnapshot {
            struct_size: size_of::<c::StateSnapshot>() as u32,
            status: c::READ_STATUS_OBSERVED,
            origin_id,
            position: ptr::null(),
            rows,
            count: 1,
            flags: if gap { c::SNAPSHOT_GAP } else { 0 },
        });
        reply
    }
}
