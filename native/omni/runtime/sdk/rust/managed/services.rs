//! Service handles always name an exact attempt, including on stop.
use super::*;

/// One observed service attempt.
#[derive(Debug)]
pub struct Service {
    /// Logical name within the session.
    pub name: String,
    /// Original attempt identifier.
    pub execution: String,
    /// Whether this request reused an existing service.
    pub reused: bool,
    /// Positive readiness evidence for this attempt.
    pub ready: bool,
    /// Published loopback address if declared.
    pub address: Option<String>,
    /// Exact target of this service attempt.
    pub target: String,
    session: String,
    origin: String,
}

impl Receipt {
    pub(super) fn services(&self, p: *const c::ServiceLinks) -> Result<Vec<Service>, Error> {
        if p.is_null() {
            return Ok(Vec::new());
        }
        let links = self.read(p)?;
        self.slice(links.items, links.count)?
            .iter()
            .map(|item| {
                let instance = self.read(item.instance)?;
                let target = self.read(instance.target)?;
                let address = if instance.endpoint.is_null() {
                    None
                } else {
                    Some(self.text(self.read(instance.endpoint)?.address)?)
                };
                Ok(Service {
                    name: self.text(target.service_id)?,
                    execution: self.text(target.execution.execution_id)?,
                    reused: item.relation == c::RELATION_REUSED,
                    ready: instance.readiness == c::READINESS_READY,
                    target: self.text(target.execution.target_id)?,
                    session: self.text(target.session.id)?,
                    origin: self.text(target.session.origin_id)?,
                    address,
                })
            })
            .collect()
    }
}

impl Origin {
    /// Start or reuse one foreground service. A marker requires a literal stdout match.
    pub async fn up(
        &self,
        session: &Session,
        key: &str,
        name: &str,
        program: &str,
        args: &[&str],
        marker: Option<&[u8]>,
    ) -> Result<Request, Error> {
        let op = Client::run_request(program, args, Options::default(), |run| {
            let id = self.session_id(session)?;
            let mission = session.mission.as_deref().map(text);
            let binding = c::MissionBinding {
                mission_id: optional(&mission),
                version: text(&session.version),
            };
            let ready = marker.map(|m| c::ServiceCheck {
                struct_size: size_of::<c::ServiceCheck>() as u32,
                kind: c::CHECK_KIND_OUTPUT,
                criterion: bytes(m),
                expected_status: 0,
                stream: c::STREAM_STDOUT,
            });
            let def = c::ServiceDefinition {
                struct_size: size_of::<c::ServiceDefinition>() as u32,
                service_id: text(name),
                command: run.command,
                port: ptr::null(),
                uses: ptr::null(),
                use_count: 0,
                ready: optional(&ready),
                health: ptr::null(),
                restart: ptr::null(),
                requirements: ptr::null(),
                requirement_count: 0,
            };
            let definitions = [ptr::from_ref(&def)];
            let root = c::ServiceUse {
                service_id: text(name),
                condition: if marker.is_some() {
                    c::SERVICE_USE_READY
                } else {
                    c::SERVICE_USE_RUNNING
                },
                address_env: ptr::null(),
                expected: ptr::null(),
            };
            let services = c::ServiceRequirements {
                struct_size: size_of::<c::ServiceRequirements>() as u32,
                definitions: definitions.as_ptr(),
                definition_count: 1,
                uses: &root,
                use_count: 1,
                ready_timeout_ns: ptr::null(),
            };
            self.send(
                self.handle.context.api.service_up_start,
                &c::ServiceRequest {
                    struct_size: size_of::<c::ServiceRequest>() as u32,
                    priority: c::PRIORITY_DEFAULT,
                    key: self.key(key),
                    session: &id,
                    expected_binding: &binding,
                    target_id: ptr::null(),
                    initial_wait_ns: ptr::null(),
                    timeout_ns: ptr::null(),
                    external_ref: ptr::null(),
                    services: &services,
                },
            )
        })?;
        op.await?.request()
    }

    /// Ask to stop only the supplied service attempt. Returns the observed cleanup state.
    pub async fn stop_service(&self, service: &Service) -> Result<u32, Error> {
        let op = self.send(
            self.handle.context.api.service_stop_start,
            &c::ServiceTarget {
                struct_size: size_of::<c::ServiceTarget>() as u32,
                session: c::SessionId {
                    origin_id: text(&service.origin),
                    id: text(&service.session),
                },
                service_id: text(&service.name),
                execution: c::ExecutionKey {
                    target_id: text(&service.target),
                    execution_id: text(&service.execution),
                },
            },
        )?;
        let receipt = op.await?;
        let view = receipt.checked(c::KIND_CLOSURE)?;
        Ok(receipt.read(view.value.cast::<c::ClosureReport>())?.state)
    }
}
