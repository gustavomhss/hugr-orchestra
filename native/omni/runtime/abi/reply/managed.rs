//! One Result owns all views, plus at most one separately claimable resource.
use super::{Reply, c, ptr};
use crate::access::{Grant, Link, Pending, Resource, Subject};
use fabric_runtime::{
    owner::Error,
    state::identity::{Mission, Session},
};
use std::sync::Arc;

impl Reply {
    pub(crate) fn unsupported() -> Self {
        Self::failure(
            c::ERROR_UNSUPPORTED,
            "The origin cannot provide the requested behavior.".into(),
        )
    }
    pub(crate) fn stale() -> Self {
        Self::failure(
            c::ERROR_STALE_STATE,
            "State changed. Read the original identity again.".into(),
        )
    }
    pub(super) fn text(&mut self, value: &str) -> c::Bytes {
        self.buffer(value.as_bytes().to_vec())
    }
    pub(super) fn string_ptr(&mut self, value: Option<&str>) -> *const c::Bytes {
        value.map_or(ptr::null(), |s| {
            let bytes = self.text(s);
            self.keep(bytes)
        })
    }

    pub(crate) fn unavailable() -> Self {
        Self::failure(
            c::ERROR_UNAVAILABLE,
            "Insufficient evidence. Query the original origin.".into(),
        )
    }

    pub(crate) fn owner_error(error: Error) -> Self {
        let (code, message) = match error {
            Error::Conflict => (c::ERROR_CONFLICT, "The identity belongs to a different request."),
            Error::Denied(fabric_runtime::admission::budget::Denial::UnsupportedLimit) => return Self::unsupported(),
            Error::Denied(_) => (
                c::ERROR_STALE_STATE,
                "Admission refused. Check policy and session membership.",
            ),
            Error::InvalidPipeline(_) => (c::ERROR_INVALID_ARGUMENT, "Invalid pipeline."),
            Error::Incompatible => (c::ERROR_INCOMPATIBLE, "Origin incompatible with this request."),
            _ => return Self::unavailable(),
        };
        Self::failure(code, message.into())
    }

    pub(crate) fn connection(link: Arc<Link>) -> Self {
        let mut reply = Self::empty(c::KIND_CONNECTION);
        let origin_id = reply.text(link.origin());
        let target_id = reply.text(&link.target());
        reply.value(c::OriginInfo {
            struct_size: size_of::<c::OriginInfo>() as u32,
            flags: c::ORIGIN_HAS_TARGET,
            origin_id,
            retention_ms: 86_400_000,
            target_id,
        });
        reply.resource_kind = c::RESOURCE_CONNECTION;
        reply.resource = Some(Resource::Connection(link));
        reply
    }

    pub(crate) fn pending(link: Arc<Pending>, code: String) -> Self {
        let mut reply = Self::empty(c::KIND_PENDING_LINK);
        let verification = reply.text(&code);
        reply.value(c::LinkPendingInfo {
            struct_size: size_of::<c::LinkPendingInfo>() as u32,
            verification,
        });
        reply.resource_kind = c::RESOURCE_PENDING_LINK;
        reply.resource = Some(Resource::Pending(link));
        reply
    }

    pub(crate) fn cursor(cursor: crate::child::Cursor) -> Self {
        let mut reply = Self::empty(c::KIND_CURSOR);
        reply.resource_kind = c::RESOURCE_CURSOR;
        reply.resource = Some(Resource::Cursor(Arc::new(cursor)));
        reply
    }

    pub(super) fn term_key(&mut self, target: &str, execution: &str, terminal: &str) -> *const c::TerminalKey {
        let execution = c::ExecutionKey {
            target_id: self.text(target),
            execution_id: self.text(execution),
        };
        let terminal_id = self.text(terminal);
        self.keep(c::TerminalKey { execution, terminal_id })
    }

    fn scope(&mut self, origin: &str, grant: &Grant) -> *const c::AccessScope {
        let origin_id = self.text(origin);
        let (kind, selector) = match &grant.subject {
            Subject::Origin => (c::SUBJECT_ORIGIN, ptr::null::<core::ffi::c_void>()),
            Subject::Session(name) => {
                let id = self.text(name);
                (c::SUBJECT_SESSION, self.keep(c::SessionId { origin_id, id }).cast())
            }
            Subject::Mission(name) => {
                let id = self.text(name);
                (c::SUBJECT_MISSION, self.keep(c::MissionId { origin_id, id }).cast())
            }
            Subject::Request(key) => {
                let request_id = self.text(key);
                (
                    c::SUBJECT_REQUEST,
                    self.keep(c::RequestKey { origin_id, request_id }).cast(),
                )
            }
            Subject::Terminal(t, e, k) => (c::SUBJECT_TERMINAL, self.term_key(t, e, k).cast()),
            Subject::Execution(t, e) => {
                let key = c::ExecutionKey {
                    target_id: self.text(t),
                    execution_id: self.text(e),
                };
                (c::SUBJECT_EXECUTION, self.keep(key).cast())
            }
            Subject::Target(t) => {
                let id = self.text(t);
                (c::SUBJECT_TARGET, self.keep(id).cast())
            }
            Subject::Service(session, name, attempt) => self.service_selector(origin, session, name, *attempt),
        };
        let subject = self.keep(c::StateSubject {
            struct_size: size_of::<c::StateSubject>() as u32,
            kind,
            selector,
        });
        self.keep(c::AccessScope {
            struct_size: size_of::<c::AccessScope>() as u32,
            actions: grant.actions,
            subject,
        })
    }

    pub(crate) fn ack(origin: &str, code: String, grant: &Grant) -> Self {
        let mut reply = Self::empty(c::KIND_LINK_ACK);
        let verification = reply.text(&code);
        let ack_id = reply.text(&grant.id);
        let scope = reply.scope(origin, grant);
        reply.value(c::LinkAcknowledgement {
            struct_size: size_of::<c::LinkAcknowledgement>() as u32,
            verification,
            ack_id,
            scope,
        });
        reply
    }

    pub(crate) fn grant(origin: &str, value: &Grant, state: u32) -> Self {
        let mut reply = Self::empty(c::KIND_GRANT);
        let grant = c::GrantId {
            origin_id: reply.text(origin),
            id: reply.text(&value.id),
        };
        let participant_id = reply.text(&value.participant);
        let scope = reply.scope(origin, value);
        let spec = reply.keep(c::GrantSpec {
            struct_size: size_of::<c::GrantSpec>() as u32,
            participant_id,
            scope,
        });
        reply.value(c::GrantState {
            struct_size: size_of::<c::GrantState>() as u32,
            grant,
            state,
            spec,
        });
        reply
    }

    fn budget(&mut self, b: Option<fabric_runtime::admission::budget::Budget>) -> *const c::BudgetSpec {
        let Some(b) = b else { return ptr::null() };
        let mut flags = c::BUDGET_HAS_SLOTS | c::BUDGET_HAS_RESERVED_INTERACTIVE;
        if b.cpu_units.is_some() {
            flags |= c::BUDGET_HAS_CPU_UNITS;
        }
        if b.memory_bytes.is_some() {
            flags |= c::BUDGET_HAS_MEMORY_BYTES;
        }
        self.keep(c::BudgetSpec {
            struct_size: size_of::<c::BudgetSpec>() as u32,
            flags,
            slots: b.slots,
            reserved_interactive: b.reserved_interactive,
            cpu_units: b.cpu_units.unwrap_or_default(),
            memory_bytes: b.memory_bytes.unwrap_or_default(),
        })
    }
    pub(super) fn mission_view(&mut self, origin: &str, mission: &Mission) -> c::MissionState {
        c::MissionState {
            struct_size: size_of::<c::MissionState>() as u32,
            state: if mission.completed {
                c::MISSION_STATE_COMPLETED
            } else {
                c::MISSION_STATE_ACTIVE
            },
            identity: c::MissionId {
                origin_id: self.text(origin),
                id: self.text(&mission.id),
            },
            name: self.text(&mission.name),
            budget: self.budget(mission.budget),
        }
    }

    pub(super) fn session_view(&mut self, origin: &str, session: &Session) -> c::SessionState {
        let mission_id = self.string_ptr(session.mission.as_deref());
        let version = self.text(&session.version);
        let binding = self.keep(c::MissionBinding { mission_id, version });
        c::SessionState {
            struct_size: size_of::<c::SessionState>() as u32,
            state: if session.open {
                c::SESSION_STATE_ACTIVE
            } else {
                c::SESSION_STATE_ENDED
            },
            identity: c::SessionId {
                origin_id: self.text(origin),
                id: self.text(&session.id),
            },
            name: self.text(&session.name),
            binding,
            lifetime: if session.policy.independent {
                c::LIFETIME_INDEPENDENT
            } else {
                c::LIFETIME_HOST
            },
            priority: match session.policy.interactive {
                Some(true) => c::PRIORITY_INTERACTIVE,
                Some(false) => c::PRIORITY_BACKGROUND,
                None => c::PRIORITY_DEFAULT,
            },
            owner: ptr::null(),
            budget: self.budget(session.policy.budget),
        }
    }

    pub(crate) fn mission(origin: &str, result: Result<Mission, Error>) -> Self {
        let mission = match result {
            Ok(m) => m,
            Err(error) => return Self::owner_error(error),
        };
        let mut reply = Self::empty(c::KIND_MISSION);
        let data = reply.mission_view(origin, &mission);
        reply.value(data);
        reply
    }

    pub(crate) fn session(origin: &str, result: Result<Session, Error>) -> Self {
        let session = match result {
            Ok(s) => s,
            Err(error) => return Self::owner_error(error),
        };
        let mut reply = Self::empty(c::KIND_SESSION);
        let data = reply.session_view(origin, &session);
        reply.value(data);
        reply
    }

    pub(crate) fn closing() -> Self {
        let mut reply = Self::empty(c::KIND_CLOSURE);
        reply.value(c::ClosureReport {
            struct_size: size_of::<c::ClosureReport>() as u32,
            state: c::CLEANUP_PENDING,
            entries: ptr::null(),
            count: 0,
        });
        reply
    }
}
