//! Versioned actions never acquire a fresh version or retry a write on behalf of JS.
use super::{
    Runtime, c,
    command::{Program, Storage, bytes, ns, ptr, text},
    handle::Resource,
    incompatible,
    managed::Association,
};
use napi::{
    Env, Result,
    bindgen_prelude::{Buffer, Object},
};
use napi_derive::napi;
use std::ptr::{from_ref, null};

#[napi(object, object_to_js = false)]
pub struct Open {
    pub owner: Association,
    pub program: Program,
    pub cols: u16,
    pub rows: u16,
}

#[napi(object, object_to_js = false)]
pub struct Recipient {
    pub instance: String,
    pub participant: String,
    pub connection: String,
}

#[napi(object, object_to_js = false)]
pub struct Action {
    pub target: String,
    pub execution: String,
    pub terminal: String,
    pub version: String,
    pub notice: Option<String>,
    pub recipient: Option<Recipient>,
    pub data: Option<Buffer>,
    pub prompt: Option<String>,
    pub decision: Option<String>,
}

#[napi]
impl Runtime {
    /// Open one managed terminal under the current session binding.
    #[napi]
    pub fn terminal<'a>(&self, env: &'a Env, tag: u32, connection: &Resource, open: Open) -> Result<Object<'a>> {
        let launch = self.inner.api.terminal_start.ok_or_else(incompatible)?;
        let data = Storage::new(&open.program);
        let mut command = data.spec(&open.program, None)?;
        let size = c::PtySize {
            cols: open.cols,
            rows: open.rows,
        };
        command.pty = &size;
        command.flags |= c::COMMAND_BINARY_OUTPUT;
        let owner = &open.owner;
        let session = owner.identity();
        let mission = owner.mission.as_deref().map(text);
        let binding = owner.expected(&mission);
        let wait = owner.wait.map(|w| ns(Some(w)));
        let request = c::TerminalRequest {
            struct_size: size_of::<c::TerminalRequest>() as u32,
            priority: owner.priority,
            key: c::RequestKey {
                origin_id: text(&owner.origin),
                request_id: text(&owner.key),
            },
            session: &session,
            expected_binding: &binding,
            target_id: null(),
            initial_wait_ns: ptr(&wait),
            requirements: null(),
            requirement_count: 0,
            external_ref: null(),
            services: null(),
            command: &command,
        };
        // SAFETY: all borrowed storage is retained through the synchronous submission.
        self.submit(env, tag, |id, key, op, error| unsafe {
            launch(id, key, connection.id, &request, op, error)
        })
    }

    /// Submit one exact action with the previously observed version.
    #[napi]
    pub fn control<'a>(
        &self,
        env: &'a Env,
        tag: u32,
        connection: &Resource,
        verb: String,
        a: Action,
    ) -> Result<Object<'a>> {
        let api = self.inner.api;
        let terminal = c::TerminalKey {
            execution: c::ExecutionKey {
                target_id: text(&a.target),
                execution_id: text(&a.execution),
            },
            terminal_id: text(&a.terminal),
        };
        let attention = a.notice.as_ref().map(|notice| c::AttentionKey {
            terminal: &terminal,
            notice_id: text(notice),
        });
        let target = c::ControlTarget {
            struct_size: size_of::<c::ControlTarget>() as u32,
            terminal: &terminal,
            expected_version: text(&a.version),
            attention: ptr(&attention),
        };
        match verb.as_str() {
            "take" => {
                let take = api.control_take_start.ok_or_else(incompatible)?;
                // SAFETY: term, version and optional attention remain live.
                self.submit(env, tag, |id, key, op, err| unsafe {
                    take(id, key, connection.id, &target, op, err)
                })
            }
            "transfer" => {
                let send = api.control_transfer_start.ok_or_else(incompatible)?;
                let to = a.recipient.as_ref().ok_or_else(incompatible)?;
                let recipient = c::EndpointId {
                    instance_id: text(&to.instance),
                    participant_id: text(&to.participant),
                    connection_id: text(&to.connection),
                };
                let request = c::TransferRequest {
                    struct_size: size_of::<c::TransferRequest>() as u32,
                    target: &target,
                    recipient: &recipient,
                };
                // SAFETY: the request borrows the live recipient and control target.
                self.submit(env, tag, |id, key, op, err| unsafe {
                    send(id, key, connection.id, &request, op, err)
                })
            }
            "write" => {
                let write = api.write_start.ok_or_else(incompatible)?;
                let data = bytes(a.data.as_deref().ok_or_else(incompatible)?);
                let controlled = c::ControlledInput {
                    struct_size: size_of::<c::ControlledInput>() as u32,
                    connection: connection.id,
                    target: &target,
                };
                let input = c::InputTarget {
                    struct_size: size_of::<c::InputTarget>() as u32,
                    kind: c::INPUT_TARGET_CONTROLLED_TERMINAL,
                    child: 0,
                    controlled: &controlled,
                };
                // SAFETY: input bytes and target remain borrowed until submission returns.
                self.submit(env, tag, |id, key, op, err| unsafe {
                    write(id, key, &input, &data, op, err)
                })
            }
            "ask" | "resolve" => {
                let ask = api.attention_start.ok_or_else(incompatible)?;
                let prompt = a.prompt.as_deref().map(text);
                let decision = a.decision.as_deref().map(text);
                let request = c::AttentionNotice {
                    struct_size: size_of::<c::AttentionNotice>() as u32,
                    event: if verb == "ask" {
                        c::ATTENTION_EVENT_OPEN
                    } else {
                        c::ATTENTION_EVENT_RESOLVED
                    },
                    key: from_ref(attention.as_ref().ok_or_else(incompatible)?),
                    item_id: null(),
                    prompt: ptr(&prompt),
                    decision: ptr(&decision),
                };
                // SAFETY: attention, prompt and decision have call-scoped borrows.
                self.submit(env, tag, |id, key, op, err| unsafe {
                    ask(id, key, connection.id, &request, op, err)
                })
            }
            _ => Err(incompatible()),
        }
    }
}
