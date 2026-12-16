//! Authorized work. Keep the caller's request key before the first submission.
use crate::{
    Client, Error, Options, bytes,
    driver::{Context, Operation, Receipt},
    output::{INVALID, release},
    raw as c,
};
use std::{ptr, sync::Arc};

type SendCall<T> = unsafe extern "C" fn(u64, u64, u64, *const T, *mut u64, *mut u64) -> u32;

struct Handle {
    context: Arc<Context>,
    id: u64,
}

impl Drop for Handle {
    fn drop(&mut self) {
        release(self.context.api, self.id);
    }
}

/// Authenticated connection. Clones share the same connection instance.
#[derive(Clone)]
pub struct Origin {
    handle: Arc<Handle>,
    name: String,
}

/// A mission may outlive all of its sessions.
#[derive(Debug, Clone)]
pub struct Mission {
    /// Origin-local stable identity.
    pub id: String,
    /// Name supplied at creation.
    pub name: String,
    /// Explicit completion by an authorized actor.
    pub completed: bool,
    origin: String,
}

/// Session identity and the last observed binding, including a detached binding.
#[derive(Debug, Clone)]
pub struct Session {
    /// Stable identity within this origin.
    pub id: String,
    /// Display name. This never selects a target.
    pub name: String,
    /// Mission observed with this version.
    pub mission: Option<String>,
    /// Compare against the original binding before launch.
    pub version: String,
    origin: String,
}

/// One request observation. A missing exit or receipt is inconclusive.
#[derive(Debug)]
pub struct Request {
    /// Caller-assigned key.
    pub key: String,
    /// Numeric ABI request state.
    pub state: u32,
    /// Confirmed result when available.
    pub result: Option<u32>,
    /// Confirmed attempt when available.
    pub execution: Option<String>,
    /// Native exit code, when observed.
    pub code: Option<u32>,
    /// Preserved stdout bytes, distinct from an unavailable capture.
    pub stdout: Option<Vec<u8>>,
    /// Preserved diagnostic bytes.
    pub stderr: Option<Vec<u8>>,
    /// Services attached to this request.
    pub services: Vec<Service>,
}

fn text(s: &str) -> c::Bytes {
    bytes(s.as_bytes())
}

fn optional<T>(v: &Option<T>) -> *const T {
    v.as_ref().map_or(ptr::null(), ptr::from_ref)
}

impl Client {
    /// Attach to a host already authenticated by the embedder. Origin names confer no access.
    pub async fn origin(&self, name: &str) -> Result<Origin, Error> {
        let context = self.0.clone();
        let start = context.api.origin_connect_start.ok_or(INVALID)?;
        let op = context.submit(|tag, op, error| {
            let request = c::ConnectOptions {
                struct_size: size_of::<c::ConnectOptions>() as u32,
                purpose: c::PURPOSE_WORK,
                origin_id: text(name),
                binding: ptr::null(),
            };
            // SAFETY: all borrows end at submission. The driver supplies dedicated outputs.
            unsafe { start(context.id, tag, &request, op, error) }
        })?;
        let receipt = op.await?;
        let view = receipt.checked(c::KIND_CONNECTION)?;
        let info = receipt.read(view.value.cast::<c::OriginInfo>())?;
        if receipt.text(info.origin_id)? != name || view.resource_kind != c::RESOURCE_CONNECTION {
            return Err(INVALID);
        }
        let id = receipt.claim(c::RESOURCE_CONNECTION)?;
        Ok(Origin {
            handle: Arc::new(Handle { context, id }),
            name: name.into(),
        })
    }

    /// For a trusted Rust host which already authenticated the exact participant.
    #[cfg(feature = "workspace")]
    pub fn authorize(
        &self,
        host: &fabric_runtime_abi::Host,
        participant: String,
        administrator: bool,
    ) -> Result<(), Error> {
        host.authorize(self.0.id, participant, administrator)
            .map_err(Error::Status)
    }
}

impl Origin {
    /// Read a live request without replaying it. Pass the prior block's opaque position to resume.
    pub async fn output(&self, key: &str, after: Option<&[u8]>) -> Result<crate::child::Cursor, Error> {
        let op = {
            let key = self.key(key);
            let subject = c::StateSubject {
                struct_size: size_of::<c::StateSubject>() as u32,
                kind: c::SUBJECT_REQUEST,
                selector: ptr::from_ref(&key).cast(),
            };
            let after = after.map(bytes);
            self.send(
                self.handle.context.api.output_open_start,
                &c::OutputQuery {
                    struct_size: size_of::<c::OutputQuery>() as u32,
                    stream: c::STREAM_ABSENT,
                    subject: &subject,
                    after: optional(&after),
                    options: ptr::null(),
                },
            )?
        };
        let receipt = op.await?;
        let view = receipt.checked(c::KIND_CURSOR)?;
        if view.resource_kind != c::RESOURCE_CURSOR {
            return Err(INVALID);
        }
        Ok(crate::child::Cursor {
            context: self.handle.context.clone(),
            id: receipt.claim(c::RESOURCE_CURSOR)?,
        })
    }

    fn send<T>(&self, entry: Option<SendCall<T>>, request: &T) -> Result<Operation, Error> {
        let send = entry.ok_or(INVALID)?;
        let ctx = &self.handle.context;
        ctx.submit(|tag, op, error| {
            // SAFETY: typed request and nested buffers are alive through immediate submission.
            unsafe { send(ctx.id, tag, self.handle.id, request, op, error) }
        })
    }

    fn session_id(&self, s: &Session) -> Result<c::SessionId, Error> {
        if s.origin != self.name {
            return Err(Error::Status(c::STATUS_INVALID_ARGUMENT));
        }
        Ok(c::SessionId {
            origin_id: text(&s.origin),
            id: text(&s.id),
        })
    }

    fn key(&self, key: &str) -> c::RequestKey {
        c::RequestKey {
            origin_id: text(&self.name),
            request_id: text(key),
        }
    }

    /// Create an independent mission, initially active.
    pub async fn mission(&self, name: &str) -> Result<Mission, Error> {
        let op = self.send(
            self.handle.context.api.mission_create_start,
            &c::MissionSpec {
                struct_size: size_of::<c::MissionSpec>() as u32,
                name: text(name),
                budget: ptr::null(),
            },
        )?;
        let receipt = op.await?;
        let view = receipt.checked(c::KIND_MISSION)?;
        let m = receipt.read(view.value.cast::<c::MissionState>())?;
        Ok(Mission {
            id: receipt.text(m.identity.id)?,
            name: receipt.text(m.name)?,
            origin: receipt.text(m.identity.origin_id)?,
            completed: m.state == c::MISSION_STATE_COMPLETED,
        })
    }

    /// Create a host-owned session with an optional existing mission.
    pub async fn session(&self, name: &str, mission: Option<&Mission>) -> Result<Session, Error> {
        let op = {
            let mission = mission.map(|m| c::MissionId {
                origin_id: text(&m.origin),
                id: text(&m.id),
            });
            self.send(
                self.handle.context.api.session_create_start,
                &c::SessionSpec {
                    struct_size: size_of::<c::SessionSpec>() as u32,
                    lifetime: c::LIFETIME_HOST,
                    name: text(name),
                    mission: optional(&mission),
                    budget: ptr::null(),
                    priority: c::PRIORITY_DEFAULT,
                },
            )?
        };
        let receipt = op.await?;
        let view = receipt.checked(c::KIND_SESSION)?;
        let s = receipt.read(view.value.cast::<c::SessionState>())?;
        let binding = receipt.fixed(s.binding)?;
        Ok(Session {
            id: receipt.text(s.identity.id)?,
            name: receipt.text(s.name)?,
            origin: receipt.text(s.identity.origin_id)?,
            mission: receipt.optional_text(binding.mission_id)?,
            version: receipt.text(binding.version)?,
        })
    }

    /// Start work under the observed session binding. Dropping this future only abandons delivery.
    pub async fn run(
        &self,
        session: &Session,
        key: &str,
        program: &str,
        args: &[&str],
        options: Options<'_>,
    ) -> Result<Request, Error> {
        let ctx = &self.handle.context;
        let start = ctx.api.run_start.ok_or(INVALID)?;
        let operation = Client::run_request(program, args, options, |mut request| {
            let id = self.session_id(session)?;
            let mission = session.mission.as_deref().map(text);
            let binding = c::MissionBinding {
                mission_id: optional(&mission),
                version: text(&session.version),
            };
            let managed = c::ManagedRun {
                struct_size: size_of::<c::ManagedRun>() as u32,
                connection: self.handle.id,
                priority: c::PRIORITY_DEFAULT,
                key: self.key(key),
                session: &id,
                expected_binding: &binding,
                target_id: ptr::null(),
                initial_wait_ns: ptr::null(),
                requirements: ptr::null(),
                requirement_count: 0,
                external_ref: ptr::null(),
                services: ptr::null(),
            };
            request.flags |= c::RUN_MANAGED;
            request.managed = &managed;
            ctx.submit(|tag, op, error| {
                // SAFETY: complete immutable request graph and two distinct output slots.
                unsafe { start(ctx.id, tag, &request, op, error) }
            })
        })?;
        operation.await?.request()
    }

    /// Explicitly request cancellation of this key at the original owner.
    pub async fn cancel(&self, key: &str) -> Result<Request, Error> {
        let op = self.send(self.handle.context.api.request_cancel_start, &self.key(key))?;
        op.await?.request()
    }

    fn query(&self, key: &str, projection: u32) -> Result<Operation, Error> {
        let key = self.key(key);
        let subject = c::StateSubject {
            struct_size: size_of::<c::StateSubject>() as u32,
            kind: c::SUBJECT_REQUEST,
            selector: ptr::from_ref(&key).cast(),
        };
        self.send(
            self.handle.context.api.state_read_start,
            &c::StateQuery {
                struct_size: size_of::<c::StateQuery>() as u32,
                mode: c::QUERY_MODE_NOW,
                subject: &subject,
                projection,
                condition: c::CONDITION_ABSENT,
                after: ptr::null(),
                wait_ns: ptr::null(),
                conditions: ptr::null(),
                condition_count: 0,
            },
        )
    }

    /// Read the current observation without resubmitting the work.
    pub async fn lookup(&self, key: &str) -> Result<Option<Request>, Error> {
        let receipt = self.query(key, c::PROJECTION_DETAILS)?.await?;
        let Some(row) = receipt.row(c::ROW_REQUEST)? else {
            return Ok(None);
        };
        receipt
            .request_view(receipt.read(row.value.cast::<c::RequestState>())?)
            .map(Some)
    }
}

impl Receipt {
    fn row(&self, kind: u32) -> Result<Option<c::StateRow>, Error> {
        let view = self.checked(c::KIND_SNAPSHOT)?;
        let snapshot = self.read(view.value.cast::<c::StateSnapshot>())?;
        if snapshot.status != c::READ_STATUS_OBSERVED {
            return Ok(None);
        }
        Ok(self
            .slice(snapshot.rows, snapshot.count)?
            .iter()
            .find(|r| r.kind == kind)
            .copied())
    }

    fn request(&self) -> Result<Request, Error> {
        let view = self.checked(c::KIND_REQUEST)?;
        self.request_view(self.read(view.value.cast::<c::RequestState>())?)
    }

    fn request_view(&self, state: c::RequestState) -> Result<Request, Error> {
        let mut r = Request {
            key: self.text(state.key.request_id)?,
            state: state.state,
            execution: None,
            code: None,
            stdout: None,
            stderr: None,
            result: (state.result != c::REQUEST_RESULT_ABSENT).then_some(state.result),
            services: self.services(state.services)?,
        };
        if !state.execution.is_null() {
            let facts = self.read(state.execution)?;
            r.execution = Some(self.text(facts.execution_id)?);
            if !facts.root.is_null() {
                let exit = self.read(facts.root)?;
                if exit.native_kind == c::NATIVE_KIND_EXIT_CODE {
                    r.code = Some(exit.exit_code);
                }
            }
            if !facts.outcome.is_null() {
                let out = self.read(facts.outcome)?;
                r.stdout = Some(self.copy(out.stdout_data)?);
                r.stderr = Some(self.copy(out.stderr_data)?);
            }
        }
        Ok(r)
    }
}

mod services;
pub use services::Service;
mod terminal;
pub use terminal::{Endpoint, Terminal};
