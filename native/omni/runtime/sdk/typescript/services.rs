//! Service graphs retain their command, probe and dependency storage for one call.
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
pub struct Probe {
    pub kind: u32,
    pub criterion: Buffer,
    pub status: u32,
    pub stream: u32,
}

impl Probe {
    fn spec(&self) -> c::ServiceCheck {
        c::ServiceCheck {
            struct_size: size_of::<c::ServiceCheck>() as u32,
            kind: self.kind,
            criterion: bytes(&self.criterion),
            expected_status: self.status,
            stream: self.stream,
        }
    }
}

#[napi(object, object_to_js = false)]
pub struct Service {
    pub name: String,
    pub program: Program,
    pub ready: Option<Probe>,
    pub health: Option<Probe>,
    pub dependencies: Vec<String>,
    pub port: Option<u16>,
    pub port_env: Option<String>,
    pub http: bool,
    pub restarts: Option<u32>,
}

#[napi(object, object_to_js = false)]
pub struct Plan {
    pub owner: Association,
    pub definitions: Vec<Service>,
    pub timeout: Option<u32>,
}

struct Data {
    command: Storage,
    ready: Option<c::ServiceCheck>,
    health: Option<c::ServiceCheck>,
    dependencies: Vec<c::ServiceUse>,
    port_env: Option<c::Bytes>,
    restart: Option<c::RestartPolicy>,
}

fn dependency(name: &str, ready: bool) -> c::ServiceUse {
    c::ServiceUse {
        service_id: text(name),
        condition: if ready {
            c::SERVICE_USE_READY
        } else {
            c::SERVICE_USE_RUNNING
        },
        address_env: null(),
        expected: null(),
    }
}

impl Data {
    fn new(s: &Service) -> Self {
        Self {
            command: Storage::new(&s.program),
            ready: s.ready.as_ref().map(Probe::spec),
            health: s.health.as_ref().map(Probe::spec),
            dependencies: s.dependencies.iter().map(|v| dependency(v, true)).collect(),
            port_env: s.port_env.as_deref().map(text),
            restart: s.restarts.map(|max_restarts| c::RestartPolicy {
                struct_size: size_of::<c::RestartPolicy>() as u32,
                max_restarts,
            }),
        }
    }
    fn port(&self, s: &Service) -> Option<c::PortSpec> {
        s.port.map(|port| c::PortSpec {
            struct_size: size_of::<c::PortSpec>() as u32,
            delivery: if self.port_env.is_some() {
                c::PORT_DELIVERY_ENV
            } else {
                c::PORT_DELIVERY_FIXED
            },
            port,
            address_kind: if s.http {
                c::ADDRESS_KIND_HTTP_URL
            } else {
                c::ADDRESS_KIND_HOST_PORT
            },
            env_key: ptr(&self.port_env),
            arg_index: 0,
        })
    }
}

#[napi(object, object_to_js = false)]
pub struct Target {
    pub origin: String,
    pub session: String,
    pub name: String,
    pub target: String,
    pub execution: String,
}

#[napi]
impl Runtime {
    /// Install one or more service definitions under the current session binding.
    #[napi]
    pub fn up<'a>(&self, env: &'a Env, tag: u32, link: &Resource, plan: Plan) -> Result<Object<'a>> {
        let up = self.inner.api.service_up_start.ok_or_else(incompatible)?;
        let storage: Vec<_> = plan.definitions.iter().map(Data::new).collect();
        let commands = storage
            .iter()
            .zip(&plan.definitions)
            .map(|(d, s)| d.command.spec(&s.program, None))
            .collect::<Result<Vec<_>>>()?;
        let ports: Vec<_> = storage.iter().zip(&plan.definitions).map(|(d, s)| d.port(s)).collect();
        let definitions: Vec<_> = storage
            .iter()
            .zip(&plan.definitions)
            .zip(&commands)
            .zip(&ports)
            .map(|(((d, s), command), port)| c::ServiceDefinition {
                struct_size: size_of::<c::ServiceDefinition>() as u32,
                service_id: text(&s.name),
                command,
                port: ptr(port),
                uses: d.dependencies.as_ptr(),
                use_count: d.dependencies.len(),
                ready: ptr(&d.ready),
                health: ptr(&d.health),
                restart: ptr(&d.restart),
                requirements: null(),
                requirement_count: 0,
            })
            .collect();
        let pointers: Vec<_> = definitions.iter().map(from_ref).collect();
        let roots: Vec<_> = plan
            .definitions
            .iter()
            .map(|s| dependency(&s.name, s.ready.is_some()))
            .collect();
        let services = c::ServiceRequirements {
            struct_size: size_of::<c::ServiceRequirements>() as u32,
            definitions: pointers.as_ptr(),
            definition_count: pointers.len(),
            uses: roots.as_ptr(),
            use_count: roots.len(),
            ready_timeout_ns: null(),
        };
        let owner = &plan.owner;
        let session = owner.identity();
        let mission = owner.mission.as_deref().map(text);
        let binding = owner.expected(&mission);
        let wait = owner.wait.map(|w| ns(Some(w)));
        let timeout = plan.timeout.map(|t| ns(Some(t)));
        let request = c::ServiceRequest {
            struct_size: size_of::<c::ServiceRequest>() as u32,
            priority: c::PRIORITY_DEFAULT,
            key: c::RequestKey {
                origin_id: text(&owner.origin),
                request_id: text(&owner.key),
            },
            session: &session,
            expected_binding: &binding,
            target_id: null(),
            initial_wait_ns: ptr(&wait),
            timeout_ns: ptr(&timeout),
            external_ref: null(),
            services: &services,
        };
        // SAFETY: the command, dependency, probe and service arenas remain live for this submission.
        self.submit(env, tag, |id, key, op, err| unsafe {
            up(id, key, link.id, &request, op, err)
        })
    }

    /// Only an observed concrete execution may be stopped.
    #[napi]
    pub fn stop_service<'a>(&self, env: &'a Env, tag: u32, link: &Resource, target: Target) -> Result<Object<'a>> {
        let stop = self.inner.api.service_stop_start.ok_or_else(incompatible)?;
        let target_record = c::ServiceTarget {
            struct_size: size_of::<c::ServiceTarget>() as u32,
            session: c::SessionId {
                origin_id: text(&target.origin),
                id: text(&target.session),
            },
            service_id: text(&target.name),
            execution: c::ExecutionKey {
                target_id: text(&target.target),
                execution_id: text(&target.execution),
            },
        };
        // SAFETY: target owns all identity strings until submission returns.
        self.submit(env, tag, |id, key, op, err| unsafe {
            stop(id, key, link.id, &target_record, op, err)
        })
    }
}
