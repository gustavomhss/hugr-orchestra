//! Versioned terminal control. No keyboard write is retried automatically.
use super::*;

/// The exact participant instance and connection observed by the host.
#[derive(Debug, Clone)]
pub struct Endpoint {
    /// Host instance identity.
    pub instance: String,
    /// Authenticated participant identity.
    pub participant: String,
    /// This connection only. A reconnect produces a different value.
    pub connection: String,
}

/// A terminal observation. Re-read after a transition or reconnection.
#[derive(Debug, Clone)]
pub struct Terminal {
    /// The execution that created the terminal.
    pub execution: String,
    /// Current controller if disclosed.
    pub holder: Option<Endpoint>,
    /// Prior controller if disclosed.
    pub return_to: Option<Endpoint>,
    /// Explicit pending intervention. Silence never creates one.
    pub pending: Option<String>,
    /// Application prompt for this notice.
    pub prompt: Option<String>,
    /// Observed control version.
    pub version: String,
    id: String,
    target: String,
}

impl Terminal {
    pub(super) fn key(&self) -> c::TerminalKey {
        c::TerminalKey {
            terminal_id: text(&self.id),
            execution: c::ExecutionKey {
                target_id: text(&self.target),
                execution_id: text(&self.execution),
            },
        }
    }
    fn act(&self, submit: impl FnOnce(&c::ControlTarget) -> Result<Operation, Error>) -> Result<Operation, Error> {
        let key = self.key();
        let notice = self.pending.as_deref().map(|id| c::AttentionKey {
            terminal: &key,
            notice_id: text(id),
        });
        submit(&c::ControlTarget {
            struct_size: size_of::<c::ControlTarget>() as u32,
            terminal: &key,
            expected_version: text(&self.version),
            attention: optional(&notice),
        })
    }
}

impl Receipt {
    fn endpoint(&self, p: *const c::EndpointId) -> Result<Option<Endpoint>, Error> {
        if p.is_null() {
            return Ok(None);
        }
        let e = self.fixed(p)?;
        Ok(Some(Endpoint {
            instance: self.text(e.instance_id)?,
            participant: self.text(e.participant_id)?,
            connection: self.text(e.connection_id)?,
        }))
    }
    fn version(&self) -> Result<String, Error> {
        let view = self.checked(c::KIND_CONTROL)?;
        let control = self.read(view.value.cast::<c::ControlState>())?;
        self.optional_text(control.version)?.ok_or(INVALID)
    }
}

impl Origin {
    /// Submit one managed PTY request. Opening does not imply keyboard ownership.
    pub async fn terminal(
        &self,
        session: &Session,
        key: &str,
        program: &str,
        args: &[&str],
        size: (u16, u16),
    ) -> Result<Request, Error> {
        let op = Client::run_request(program, args, Options::default(), |run| {
            let id = self.session_id(session)?;
            let mission = session.mission.as_deref().map(text);
            let binding = c::MissionBinding {
                mission_id: optional(&mission),
                version: text(&session.version),
            };
            let pty = c::PtySize {
                cols: size.0,
                rows: size.1,
            };
            // SAFETY: run_request keeps the local command and all nested buffers live for this closure.
            let mut command = unsafe { run.command.read() };
            command.pty = &pty;
            self.send(
                self.handle.context.api.terminal_start,
                &c::TerminalRequest {
                    struct_size: size_of::<c::TerminalRequest>() as u32,
                    command: &command,
                    key: self.key(key),
                    session: &id,
                    expected_binding: &binding,
                    priority: c::PRIORITY_DEFAULT,
                    target_id: ptr::null(),
                    initial_wait_ns: ptr::null(),
                    requirements: ptr::null(),
                    requirement_count: 0,
                    services: ptr::null(),
                    external_ref: ptr::null(),
                },
            )
        })?;
        op.await?.request()
    }

    /// Observe keyboard and attention from one snapshot, without taking control.
    pub async fn inspect_terminal(&self, key: &str) -> Result<Option<Terminal>, Error> {
        let receipt = self.query(key, c::PROJECTION_TERMINAL)?.await?;
        let Some(row) = receipt.row(c::ROW_TERMINAL)? else {
            return Ok(None);
        };
        let value = receipt.read(row.value.cast::<c::TerminalState>())?;
        let key = receipt.fixed(value.terminal)?;
        let control = receipt.read(value.control)?;
        let mut terminal = Terminal {
            target: receipt.text(key.execution.target_id)?,
            execution: receipt.text(key.execution.execution_id)?,
            id: receipt.text(key.terminal_id)?,
            version: receipt.optional_text(control.version)?.ok_or(INVALID)?,
            holder: receipt.endpoint(control.holder)?,
            return_to: receipt.endpoint(control.return_to)?,
            pending: None,
            prompt: None,
        };
        if value.attention_status == c::ATTENTION_STATUS_PRESENT {
            let notice = receipt.read(value.attention)?;
            terminal.pending = Some(receipt.text(receipt.fixed(notice.key)?.notice_id)?);
            terminal.prompt = receipt.optional_text(notice.prompt)?;
        }
        Ok(Some(terminal))
    }

    /// Explicitly request control at this version. Returns the new version if accepted.
    pub async fn take(&self, terminal: &Terminal) -> Result<String, Error> {
        let op = terminal.act(|target| self.send(self.handle.context.api.control_take_start, target))?;
        op.await?.version()
    }

    /// Hand the keyboard to the exact eligible recipient connection.
    pub async fn transfer(&self, terminal: &Terminal, to: &Endpoint) -> Result<String, Error> {
        let op = terminal.act(|target| {
            let recipient = c::EndpointId {
                instance_id: text(&to.instance),
                participant_id: text(&to.participant),
                connection_id: text(&to.connection),
            };
            self.send(
                self.handle.context.api.control_transfer_start,
                &c::TransferRequest {
                    struct_size: size_of::<c::TransferRequest>() as u32,
                    target,
                    recipient: &recipient,
                },
            )
        })?;
        op.await?.version()
    }

    /// Deliver bytes once under the observed control version and attention key.
    pub async fn write(&self, terminal: &Terminal, data: &[u8]) -> Result<(), Error> {
        let ctx = &self.handle.context;
        let start = ctx.api.write_start.ok_or(INVALID)?;
        let op = terminal.act(|target| {
            let controlled = c::ControlledInput {
                struct_size: size_of::<c::ControlledInput>() as u32,
                connection: self.handle.id,
                target,
            };
            let request = c::InputTarget {
                struct_size: size_of::<c::InputTarget>() as u32,
                kind: c::INPUT_TARGET_CONTROLLED_TERMINAL,
                child: 0,
                controlled: &controlled,
            };
            ctx.submit(|tag, op, error| {
                // SAFETY: bytes and all nested control records remain borrowed through return.
                unsafe { start(ctx.id, tag, &request, &bytes(data), op, error) }
            })
        })?;
        let receipt = op.await?;
        if receipt.item.kind == c::KIND_WRITE_RECEIPT && receipt.item.code == c::ERROR_OK {
            return Ok(());
        }
        receipt.checked(c::KIND_WRITE_RECEIPT).map(|_| ())
    }

    /// Open an explicit intervention. Delivery of a write never resolves this notice.
    pub async fn request_attention(&self, terminal: &Terminal, id: &str, prompt: &str) -> Result<(), Error> {
        self.notice(terminal, id, Some(prompt), None)?
            .await?
            .checked(c::KIND_ATTENTION)
            .map(|_| ())
    }

    /// Record an independent application observation resolving a pending intervention.
    pub async fn resolve_attention(&self, terminal: &Terminal, decision: &str) -> Result<(), Error> {
        let id = terminal
            .pending
            .as_deref()
            .ok_or(Error::Status(c::STATUS_INVALID_ARGUMENT))?;
        self.notice(terminal, id, None, Some(decision))?
            .await?
            .checked(c::KIND_ATTENTION)
            .map(|_| ())
    }

    fn notice(
        &self,
        terminal: &Terminal,
        id: &str,
        prompt: Option<&str>,
        decision: Option<&str>,
    ) -> Result<Operation, Error> {
        let key = terminal.key();
        let attention = c::AttentionKey {
            terminal: &key,
            notice_id: text(id),
        };
        let prompt = prompt.map(text);
        let decision = decision.map(text);
        self.send(
            self.handle.context.api.attention_start,
            &c::AttentionNotice {
                struct_size: size_of::<c::AttentionNotice>() as u32,
                event: if decision.is_some() {
                    c::ATTENTION_EVENT_RESOLVED
                } else {
                    c::ATTENTION_EVENT_OPEN
                },
                key: &attention,
                item_id: ptr::null(),
                prompt: optional(&prompt),
                decision: optional(&decision),
            },
        )
    }
}
