//! Missing data stays absent across recovery. A snapshot never restarts work.
use super::{Answer, Borrowed, c, incompatible};
use napi::Result;
use napi_derive::napi;

#[derive(Default)]
#[napi(object, object_from_js = false)]
pub struct Identity {
    pub origin: String,
    pub id: Option<String>,
    pub name: Option<String>,
    pub version: Option<String>,
    pub mission: Option<String>,
    pub state: Option<u32>,
}

impl Identity {
    pub(super) fn origin(origin: String) -> Self {
        Self {
            origin,
            ..Default::default()
        }
    }
}

#[napi(object, object_from_js = false)]
pub struct State {
    pub services: Option<Vec<ServiceInstance>>,
    pub origin: String,
    pub key: String,
    pub session: String,
    pub mission: Option<String>,
    pub state: u32,
    pub reason: u32,
    pub outcome: u32,
    pub cancel_state: u32,
    pub target: Option<String>,
    pub execution: Option<String>,
}

impl Borrowed<'_> {
    pub(super) fn optional(&self, value: *const c::Bytes) -> Result<Option<String>> {
        (!value.is_null()).then(|| self.text(self.fixed(value)?)).transpose()
    }
    fn request(&self, item: c::RequestState, answer: &mut Answer) -> Result<()> {
        let mut execution = None;
        if !item.execution.is_null() {
            let facts = self.read(item.execution)?;
            execution = Some(self.text(facts.execution_id)?);
            answer.cleanup = Some(facts.cleanup);
            if !facts.root.is_null() {
                answer.root = Some(self.exit(facts.root)?);
            }
            if !facts.outcome.is_null() {
                let result = self.read(facts.outcome)?;
                answer.stdout = Some(self.bytes(result.stdout_data)?);
                answer.stderr = Some(self.bytes(result.stderr_data)?);
            }
        }
        if !item.stages.is_null() {
            self.stages(item.stages, answer)?;
            answer.outcome = Some(item.result);
        }
        answer.request = Some(State {
            services: (!item.services.is_null())
                .then(|| self.services(self.read(item.services)?))
                .transpose()?,
            origin: self.text(item.key.origin_id)?,
            key: self.text(item.key.request_id)?,
            session: self.text(item.session_id)?,
            mission: self.optional(item.mission_id)?,
            state: item.state,
            reason: item.reason,
            outcome: item.result,
            cancel_state: item.cancel_state,
            target: self.optional(item.target_id)?,
            execution,
        });
        Ok(())
    }
    pub(super) fn managed(&self, view: c::ResultView, answer: &mut Answer) -> Result<()> {
        match view.kind {
            c::KIND_SESSION => {
                let value = self.read(view.value.cast::<c::SessionState>())?;
                let binding = self.fixed(value.binding)?;
                answer.identity = Some(Identity {
                    origin: self.text(value.identity.origin_id)?,
                    id: Some(self.text(value.identity.id)?),
                    name: Some(self.text(value.name)?),
                    state: Some(value.state),
                    mission: self.optional(binding.mission_id)?,
                    version: Some(self.text(binding.version)?),
                });
            }
            c::KIND_MISSION => {
                let value = self.read(view.value.cast::<c::MissionState>())?;
                answer.identity = Some(Identity {
                    origin: self.text(value.identity.origin_id)?,
                    id: Some(self.text(value.identity.id)?),
                    name: Some(self.text(value.name)?),
                    state: Some(value.state),
                    ..Default::default()
                });
            }
            c::KIND_CLOSURE => {
                let value = self.read(view.value.cast::<c::ClosureReport>())?;
                answer.cleanup = Some(value.state);
            }
            c::KIND_REQUEST => self.request(self.read(view.value.cast())?, answer)?,
            c::KIND_SNAPSHOT => {
                let snapshot = self.read(view.value.cast::<c::StateSnapshot>())?;
                answer.read_status = Some(snapshot.status);
                answer.gap = Some(snapshot.flags & c::SNAPSHOT_GAP != 0);
                match self.slice(snapshot.rows, snapshot.count)? {
                    [] => (),
                    [row] if row.kind == c::ROW_TERMINAL => {
                        let term = self.read(row.value.cast::<c::TerminalState>())?;
                        if !term.control.is_null() {
                            answer.control = Some(self.control(term.control)?);
                        }
                        if !term.attention.is_null() {
                            answer.attention = Some(self.attention(term.attention)?);
                        }
                    }
                    [row] if row.kind == c::ROW_REQUEST => self.request(self.read(row.value.cast())?, answer)?,
                    _ => return Err(incompatible()),
                }
            }
            _ => return Err(incompatible()),
        }
        Ok(())
    }
}

#[napi(object, object_from_js = false)]
pub struct ServiceInstance {
    pub origin: String,
    pub session: String,
    pub name: String,
    pub target: String,
    pub execution: String,
    pub reused: Option<bool>,
    pub address: Option<String>,
    pub ready: Option<bool>,
    pub healthy: Option<bool>,
}

impl Borrowed<'_> {
    fn services(&self, item: c::ServiceLinks) -> Result<Vec<ServiceInstance>> {
        let mut result = Vec::new();
        for link in self.slice(item.items, item.count)? {
            let instance = self.read(link.instance)?;
            let target = self.read(instance.target)?;
            let address = (!instance.endpoint.is_null())
                .then(|| self.text(self.read(instance.endpoint)?.address))
                .transpose()?;
            result.push(ServiceInstance {
                origin: self.text(target.session.origin_id)?,
                session: self.text(target.session.id)?,
                name: self.text(target.service_id)?,
                target: self.text(target.execution.target_id)?,
                execution: self.text(target.execution.execution_id)?,
                reused: match link.relation {
                    c::RELATION_CREATED => Some(false),
                    c::RELATION_REUSED => Some(true),
                    _ => None,
                },
                address,
                ready: match instance.readiness {
                    c::READINESS_NOT_READY => Some(false),
                    c::READINESS_READY => Some(true),
                    _ => None,
                },
                healthy: match instance.health {
                    c::HEALTH_HEALTHY => Some(true),
                    c::HEALTH_UNHEALTHY => Some(false),
                    _ => None,
                },
            });
        }
        Ok(result)
    }
}
