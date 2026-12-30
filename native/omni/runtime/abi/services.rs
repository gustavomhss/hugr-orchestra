//! Validate and copy the whole service graph before handing it to the single owner.
use crate::{
    Call,
    access::{Link, Subject, connection, denied},
    entries::{initialize, start},
    guard,
    input::Inputs,
    raw as c,
    reply::Reply,
    state::Request,
};
use fabric_runtime::services::{Definition, Delivery, Dependency, Failure, Plan, Port, Probe};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::{Duration, Instant},
};

const BAD: u32 = c::STATUS_INVALID_ARGUMENT;

impl Inputs {
    fn probe(&self, ptr: *const c::ServiceCheck) -> Call<Option<Probe>> {
        if ptr.is_null() {
            return Ok(None);
        }
        let check = self.prefix(ptr)?;
        Ok(Some(match check.kind {
            c::CHECK_KIND_HTTP => Probe::Http {
                path: self.text(check.criterion)?,
                status: check.expected_status.try_into().map_err(|_| BAD)?,
            },
            c::CHECK_KIND_TCP if check.criterion.len == 0 => Probe::Tcp,
            c::CHECK_KIND_FILE => Probe::File(self.text(check.criterion)?.into()),
            c::CHECK_KIND_OUTPUT => Probe::Output {
                marker: self.bytes(check.criterion)?.to_vec(),
                stream: match check.stream {
                    c::STREAM_STDOUT => hugr_fabric::Stream::Stdout,
                    c::STREAM_STDERR => hugr_fabric::Stream::Stderr,
                    _ => return Err(BAD),
                },
            },
            _ => return Err(BAD),
        }))
    }

    fn port(&self, ptr: *const c::PortSpec) -> Call<Option<Port>> {
        if ptr.is_null() {
            return Ok(None);
        }
        let port = self.prefix(ptr)?;
        Ok(Some(Port {
            number: port.port,
            http: match port.address_kind {
                c::ADDRESS_KIND_HTTP_URL => true,
                c::ADDRESS_KIND_HOST_PORT => false,
                _ => return Err(BAD),
            },
            delivery: match port.delivery {
                c::PORT_DELIVERY_FIXED => Delivery::Fixed,
                c::PORT_DELIVERY_ARG => Delivery::Arg(port.arg_index),
                c::PORT_DELIVERY_ENV => Delivery::Env(self.text(self.fixed(port.env_key)?)?),
                _ => return Err(BAD),
            },
        }))
    }

    fn definition(&self, s: c::ServiceDefinition) -> Call<Definition> {
        let cmd = self.prefix(s.command)?;
        if cmd.flags & !c::COMMAND_HAS_MAX_RSS != 0 || !cmd.pty.is_null() || !cmd.windows_verbatim_args.is_null() {
            return Err(BAD);
        }
        let args = self
            .array(cmd.args, cmd.arg_count)?
            .iter()
            .map(|a| self.text(*a))
            .collect::<Call<_>>()?;
        let mut def = Definition::new(self.text(s.service_id)?, self.text(cmd.program)?, args);
        self.service_limits(&mut def, s, cmd)?;
        def.cwd = self.optional_text(cmd.cwd)?.map(Into::into);
        if !cmd.environment.is_null() {
            let env = self.prefix(cmd.environment)?;
            if env.base != c::ENV_BASE_HOST || env.entry_count != 0 {
                return Err(BAD);
            }
            for change in self.array(env.changes, env.change_count)? {
                if def
                    .env
                    .insert(self.text(change.key)?, self.text(self.fixed(change.value)?)?)
                    .is_some()
                {
                    return Err(BAD);
                }
            }
        }
        def.port = self.port(s.port)?;
        def.readiness = self.probe(s.ready)?;
        def.health = self.probe(s.health)?;
        if !s.restart.is_null() {
            def.restarts = self.prefix(s.restart)?.max_restarts;
        }
        for d in self.array(s.uses, s.use_count)? {
            if d.condition != c::SERVICE_USE_READY || !d.expected.is_null() {
                return Err(BAD);
            }
            def.dependencies.push(Dependency {
                name: self.text(d.service_id)?,
                ready: true,
                env: self.optional_text(d.address_env)?,
            });
        }
        Ok(def)
    }

    fn plan(&self, s: c::ServiceRequirements) -> Call<Plan> {
        if s.definition_count == 0 {
            return Err(BAD);
        }
        let mut defs = BTreeMap::new();
        for &ptr in self.array(s.definitions, s.definition_count)? {
            let d = self.definition(self.prefix(ptr)?)?;
            if defs.insert(d.name.clone(), d).is_some() {
                return Err(BAD);
            }
        }
        let mut stack = Vec::new();
        for root in self.array(s.uses, s.use_count)? {
            let name = self.text(root.service_id)?;
            let d = defs.get(&name).ok_or(BAD)?;
            if !root.address_env.is_null()
                || !root.expected.is_null()
                || !matches!(root.condition, c::SERVICE_USE_READY | c::SERVICE_USE_RUNNING)
                || (root.condition == c::SERVICE_USE_READY && d.readiness.is_none())
            {
                return Err(BAD);
            }
            stack.push(name);
        }
        let mut reached = BTreeSet::new();
        while let Some(k) = stack.pop() {
            if reached.insert(k.clone()) {
                stack.extend(defs.get(&k).ok_or(BAD)?.dependencies.iter().map(|d| d.name.clone()));
            }
        }
        if defs.len() != reached.len() {
            return Err(BAD);
        }
        Plan::new(defs.into_values().collect()).map_err(|_| BAD)
    }

    fn service_limits(&self, d: &mut Definition, s: c::ServiceDefinition, cmd: c::CommandSpec) -> Call<()> {
        use fabric_runtime::admission::budget::Limit;
        use std::num::NonZeroU64;
        let charge = &mut d.reservation;
        let mut monitor = if cmd.flags & c::COMMAND_HAS_MAX_RSS != 0 {
            Some(NonZeroU64::new(cmd.max_rss_bytes).ok_or(BAD)?)
        } else {
            None
        };
        for r in self.array(s.requirements, s.requirement_count)? {
            let value = NonZeroU64::new(r.value).ok_or(BAD)?;
            if r.mode == c::RESOURCE_MODE_RESERVE
                && matches!(r.scope, c::SCOPE_SESSION | c::SCOPE_MISSION | c::SCOPE_MACHINE)
            {
                let slot = match r.metric {
                    c::METRIC_SLOTS if r.value == 1 => continue,
                    c::METRIC_CPU_UNITS => &mut charge.cpu,
                    c::METRIC_MEMORY_BYTES => &mut charge.memory,
                    _ => return Err(BAD),
                };
                if slot.replace(value).is_some_and(|v| v != value) {
                    return Err(BAD);
                }
            } else if (r.mode, r.metric, r.scope) == (c::RESOURCE_MODE_MONITOR_STOP, c::METRIC_RSS_BYTES, c::SCOPE_TREE)
            {
                if monitor.replace(value).is_some_and(|v| v != value) {
                    return Err(BAD);
                }
            } else {
                return Err(BAD);
            }
        }
        if let Some(limit) = monitor {
            charge.limits.push(Limit::MonitorRss(limit));
        }
        Ok(())
    }

    fn duration(&self, p: *const u64) -> Call<Option<Duration>> {
        (!p.is_null())
            .then(|| self.fixed(p).map(Duration::from_nanos))
            .transpose()
    }

    pub(crate) fn service_target(&self, link: &Link, p: *const c::ServiceTarget) -> Call<(String, String, u64)> {
        let target = self.prefix(p)?;
        if self.text(target.execution.target_id)? != link.target() {
            return Err(BAD);
        }
        let id = self.text(target.execution.execution_id)?;
        let attempt = id.strip_prefix("service-").ok_or(BAD)?.parse().map_err(|_| BAD)?;
        Ok((
            self.session(link, &target.session)?,
            self.text(target.service_id)?,
            attempt,
        ))
    }
}

fn failure(e: Failure) -> Reply {
    let code = match e {
        Failure::Binding => return Reply::stale(),
        Failure::Cancelled => c::ERROR_ABORTED,
        Failure::Conflict(_) | Failure::Occupied(_) => c::ERROR_CONFLICT,
        Failure::Invalid | Failure::Cycle | Failure::NoCheck(_) => c::ERROR_INVALID_ARGUMENT,
        Failure::Expired | Failure::Unavailable => return Reply::unavailable(),
        Failure::Failed(_) => c::ERROR_IO,
        Failure::TooLarge(_) => c::ERROR_UNSUPPORTED,
    };
    Reply::failure(code, format!("Service environment unavailable ({e:?})."))
}

pub(crate) unsafe extern "C" fn up(
    ctx: u64,
    tag: u64,
    id: u64,
    p: *const c::ServiceRequest,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: all definitions, dependencies, commands and probes remain borrowed through return.
        let i = unsafe { Inputs::new() };
        let spec = i.prefix(p)?;
        let key = i.key(&link, spec.key)?;
        let session = i.session(&link, spec.session)?;
        let (mission, version) = i.binding(spec.expected_binding)?;
        let req = i.prefix(spec.services)?;
        let plan = i.plan(req)?;
        let timeout = i
            .duration(spec.timeout_ns)?
            .into_iter()
            .chain(i.duration(req.ready_timeout_ns)?)
            .min()
            .unwrap_or(Duration::from_millis(u64::from(u32::MAX)));
        let deadline = Instant::now().checked_add(timeout).ok_or(BAD)?;
        let wait = i.duration(spec.initial_wait_ns)?;
        let unsupported = spec.priority != c::PRIORITY_DEFAULT
            || !spec.external_ref.is_null()
            || i.optional_text(spec.target_id)?.is_some_and(|t| t != link.target());
        start(ctx, tag, op, |cancel| async move {
            let subject = Subject::Session(session.clone());
            if !link.permits(&subject, c::ACTION_START | c::ACTION_USE_SERVICE) {
                return denied();
            }
            if unsupported {
                return Reply::unsupported();
            }
            let owner = link.host.managed.owner();
            match owner.session(&session).await {
                Ok(Some(s)) if s.open && s.version == version && s.mission == mission => {}
                Err(e) => return Reply::owner_error(e),
                _ => return Reply::stale(),
            }
            if !link.permits(&subject, c::ACTION_START | c::ACTION_USE_SERVICE) {
                return denied();
            }
            let shared = link.host.managed.clone();
            let mut request = Request::service(key.clone(), session.clone(), mission);
            let task =
                tokio::spawn(async move { shared.owner().up_bound(&key, &session, &version, plan, deadline).await });
            let observe = async {
                if let Some(d) = wait {
                    tokio::time::timeout(d, task).await.ok()
                } else {
                    Some(task.await)
                }
            };
            let result = cancel
                .run_until_cancelled(link.closed.run_until_cancelled(observe))
                .await;
            if !link.permits(&subject, c::ACTION_USE_SERVICE) {
                return denied();
            }
            match result {
                Some(Some(Some(Ok(Ok(services))))) => {
                    request.services = services;
                    Reply::request(&link, request)
                }
                Some(Some(Some(Ok(Err(e))))) => failure(e),
                _ => Reply::unavailable(),
            }
        })
    })
}

pub(crate) unsafe extern "C" fn stop(
    ctx: u64,
    tag: u64,
    id: u64,
    p: *const c::ServiceTarget,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: caller lends the exact target, including session and execution, through return.
        let (session, name, attempt) = unsafe { Inputs::new() }.service_target(&link, p)?;
        start(ctx, tag, op, |_| async move {
            let exact = Subject::Service(session.clone(), name.clone(), Some(attempt));
            if !link.permits(&exact, c::ACTION_STOP_SERVICE)
                && !link.permits(&Subject::Session(session.clone()), c::ACTION_STOP_SERVICE)
            {
                return denied();
            }
            match link
                .host
                .managed
                .owner()
                .stop_service_attempt(&session, &name, attempt)
                .await
            {
                Ok(true) => Reply::closing(),
                Ok(false) => Reply::stale(),
                Err(e) => Reply::owner_error(e),
            }
        })
    })
}
