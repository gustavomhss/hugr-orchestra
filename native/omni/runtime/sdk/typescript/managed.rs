//! The host authenticates the context, the client only names the destination.
use super::{
    Runtime, c,
    command::{ns, ptr, text},
    handle::Resource,
    incompatible,
};
use napi::{Env, Result, bindgen_prelude::Object};
use napi_derive::napi;
use std::ptr::{from_ref, null};

#[napi(object, object_to_js = false)]
pub struct Association {
    pub origin: String,
    pub key: String,
    pub session: String,
    pub version: String,
    pub mission: Option<String>,
    pub wait: Option<u32>,
    pub priority: u32,
}

impl Association {
    pub(super) fn identity(&self) -> c::SessionId {
        c::SessionId {
            origin_id: text(&self.origin),
            id: text(&self.session),
        }
    }
    pub(super) fn expected(&self, mission: &Option<c::Bytes>) -> c::MissionBinding {
        c::MissionBinding {
            mission_id: ptr(mission),
            version: text(&self.version),
        }
    }
    pub(super) fn request(
        &self,
        connection: u64,
        session: *const c::SessionId,
        expected_binding: *const c::MissionBinding,
        initial_wait_ns: *const u64,
    ) -> c::ManagedRun {
        c::ManagedRun {
            struct_size: size_of::<c::ManagedRun>() as u32,
            priority: self.priority,
            connection,
            key: c::RequestKey {
                origin_id: text(&self.origin),
                request_id: text(&self.key),
            },
            session,
            expected_binding,
            target_id: null(),
            initial_wait_ns,
            requirements: null(),
            requirement_count: 0,
            external_ref: null(),
            services: null(),
        }
    }
}

#[napi(object, object_to_js = false)]
pub struct Mutation {
    pub origin: String,
    pub name: String,
    pub mission: Option<String>,
    pub slots: Option<u32>,
    pub reserved: Option<u32>,
}

#[napi(object, object_to_js = false)]
pub struct OutputSource {
    pub target: String,
    pub execution: String,
    pub terminal: Option<String>,
    pub stream: u32,
    pub after: Option<napi::bindgen_prelude::Buffer>,
}

#[napi(object, object_to_js = false)]
pub struct Query {
    pub terminal: bool,
    pub origin: String,
    pub key: String,
    pub cancel: bool,
    pub condition: u32,
    pub wait: Option<u32>,
}

#[napi]
impl Runtime {
    /// Bind an already-authorized host context.
    #[napi]
    pub fn connect<'a>(&self, env: &'a Env, tag: u32, origin: String, query: bool) -> Result<Object<'a>> {
        let connect = self.inner.api.origin_connect_start.ok_or_else(incompatible)?;
        let options = c::ConnectOptions {
            struct_size: size_of::<c::ConnectOptions>() as u32,
            purpose: if query { c::PURPOSE_QUERY } else { c::PURPOSE_WORK },
            origin_id: text(&origin),
            binding: null(),
        };
        // SAFETY: the destination is borrowed only while the client submits.
        self.submit(env, tag, |id, key, op, err| unsafe {
            connect(id, key, &options, op, err)
        })
    }

    /// A real connection reference is mandatory for each owner mutation.
    #[napi]
    pub fn mutate<'a>(
        &self,
        env: &'a Env,
        tag: u32,
        link: &Resource,
        action: String,
        change: Mutation,
    ) -> Result<Object<'a>> {
        let api = self.inner.api;
        let origin_id = text(&change.origin);
        let name = text(&change.name);
        match action.as_str() {
            "mission" => {
                let create = api.mission_create_start.ok_or_else(incompatible)?;
                let budget = change.slots.map(|slots| c::BudgetSpec {
                    struct_size: size_of::<c::BudgetSpec>() as u32,
                    flags: c::BUDGET_HAS_SLOTS | c::BUDGET_HAS_RESERVED_INTERACTIVE,
                    slots: slots.into(),
                    reserved_interactive: change.reserved.unwrap_or_default().into(),
                    cpu_units: 0,
                    memory_bytes: 0,
                });
                let spec = c::MissionSpec {
                    struct_size: size_of::<c::MissionSpec>() as u32,
                    name,
                    budget: ptr(&budget),
                };
                // SAFETY: nested options and name remain borrowed through the call.
                self.submit(env, tag, |id, key, op, err| unsafe {
                    create(id, key, link.id, &spec, op, err)
                })
            }
            "session" => {
                let create = api.session_create_start.ok_or_else(incompatible)?;
                let mission = change.mission.as_ref().map(|m| c::MissionId { origin_id, id: text(m) });
                let spec = c::SessionSpec {
                    struct_size: size_of::<c::SessionSpec>() as u32,
                    name,
                    mission: ptr(&mission),
                    lifetime: c::LIFETIME_HOST,
                    budget: null(),
                    priority: c::PRIORITY_DEFAULT,
                };
                // SAFETY: the session spec and mission are borrowed through submission.
                self.submit(env, tag, |id, key, op, err| unsafe {
                    create(id, key, link.id, &spec, op, err)
                })
            }
            "end" => {
                let end = api.session_end_start.ok_or_else(incompatible)?;
                let identity = c::SessionId { origin_id, id: name };
                // SAFETY: the two strings composing the session ID outlive this call.
                self.submit(env, tag, |id, key, op, err| unsafe {
                    end(id, key, link.id, &identity, op, err)
                })
            }
            "complete" | "cancel" => {
                let action = match action.as_str() {
                    "complete" => api.mission_complete_start,
                    _ => api.mission_cancel_start,
                }
                .ok_or_else(incompatible)?;
                let identity = c::MissionId { origin_id, id: name };
                // SAFETY: both operations borrow the complete mission identity until return.
                self.submit(env, tag, |id, key, op, err| unsafe {
                    action(id, key, link.id, &identity, op, err)
                })
            }
            _ => Err(incompatible()),
        }
    }

    /// Output belongs to the exact observed attempt, never to a request alias.
    #[napi]
    pub fn open_output<'a>(&self, env: &'a Env, tag: u32, link: &Resource, source: OutputSource) -> Result<Object<'a>> {
        let open = self.inner.api.output_open_start.ok_or_else(incompatible)?;
        let execution = c::ExecutionKey {
            target_id: text(&source.target),
            execution_id: text(&source.execution),
        };
        let terminal = source.terminal.as_ref().map(|id| c::TerminalKey {
            execution,
            terminal_id: text(id),
        });
        let (kind, selector) = match (source.stream, &terminal) {
            (c::STREAM_STDOUT | c::STREAM_STDERR, None) => (c::SUBJECT_EXECUTION, from_ref(&execution).cast()),
            (c::STREAM_PTY, Some(key)) => (c::SUBJECT_TERMINAL, from_ref(key).cast()),
            _ => return Err(napi::Error::from_reason("Invalid output source")),
        };
        let subject = c::StateSubject {
            struct_size: size_of::<c::StateSubject>() as u32,
            kind,
            selector,
        };
        let after = source.after.as_deref().map(super::command::bytes);
        let query = c::OutputQuery {
            struct_size: size_of::<c::OutputQuery>() as u32,
            stream: source.stream,
            subject: &subject,
            options: null(),
            after: ptr(&after),
        };
        // SAFETY: both keys and the optional resume position live through submission.
        self.submit(env, tag, |id, cor, op, error| unsafe {
            open(id, cor, link.id, &query, op, error)
        })
    }

    /// Request cancellation is separate from abandonment of the local observer.
    #[napi]
    pub fn inspect<'a>(&self, env: &'a Env, tag: u32, link: &Resource, q: Query) -> Result<Object<'a>> {
        let key = c::RequestKey {
            origin_id: text(&q.origin),
            request_id: text(&q.key),
        };
        if q.cancel {
            let cancel = self.inner.api.request_cancel_start.ok_or_else(incompatible)?;
            // SAFETY: cancellation targets the complete origin-scoped key.
            return self.submit(env, tag, |id, cor, op, err| unsafe {
                cancel(id, cor, link.id, &key, op, err)
            });
        }
        let read = self.inner.api.state_read_start.ok_or_else(incompatible)?;
        let wait = q.wait.map(|w| ns(Some(w)));
        let subject = c::StateSubject {
            struct_size: size_of::<c::StateSubject>() as u32,
            kind: c::SUBJECT_REQUEST,
            selector: from_ref(&key).cast(),
        };
        let query = c::StateQuery {
            struct_size: size_of::<c::StateQuery>() as u32,
            mode: if q.condition == c::CONDITION_ABSENT {
                c::QUERY_MODE_NOW
            } else {
                c::QUERY_MODE_UNTIL
            },
            subject: &subject,
            projection: if q.terminal {
                c::PROJECTION_TERMINAL
            } else {
                c::PROJECTION_DETAILS
            },
            condition: q.condition,
            after: null(),
            wait_ns: ptr(&wait),
            conditions: null(),
            condition_count: 0,
        };
        // SAFETY: selector, key and optional wait budget stay live until read submission returns.
        self.submit(env, tag, |id, cor, op, err| unsafe {
            read(id, cor, link.id, &query, op, err)
        })
    }
}
