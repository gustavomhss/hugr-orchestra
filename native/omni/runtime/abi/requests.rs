//! Owned managed submissions. A dropped wait detaches from an admitted job.
use crate::{
    Call,
    access::{Link, Subject, connection, denied},
    entries::{initialize, start},
    guard,
    input::Inputs,
    intent::Intent,
    raw as c,
    reply::Reply,
};
use fabric_runtime::{
    execution::pipeline,
    owner::{Error, ExecOptions, Receipt, RunOptions},
};
use hugr_fabric::Command;
use std::{sync::Arc, time::Duration};

const BAD: u32 = c::STATUS_INVALID_ARGUMENT;
mod policy;

pub(crate) fn execution(r: Receipt) -> String {
    format!("{}-{}", r.owner, r.obligation)
}

pub(crate) enum Work {
    Command(Box<Command>),
    Terminal(Box<Command>),
    Chain(Vec<Command>),
}

pub(crate) struct Job {
    link: Arc<Link>,
    key: String,
    mission: Option<String>,
    version: String,
    options: RunOptions,
    limits: ExecOptions,
    wait: Option<Duration>,
    intent: Intent,
    binary: bool,
    unsupported: bool,
    policy: policy::Policy,
}

impl Job {
    pub(crate) fn parse(ctx: u64, i: &Inputs, s: c::ManagedRun) -> Call<Self> {
        let link = connection(ctx, s.connection)?;
        let key = i.key(&link, s.key)?;
        let session = Some(i.session(&link, s.session)?);
        let (mission, version) = i.binding(s.expected_binding)?;
        let wait = (!s.initial_wait_ns.is_null())
            .then(|| i.fixed(s.initial_wait_ns).map(Duration::from_nanos))
            .transpose()?;
        let options = RunOptions {
            session,
            interactive: s.priority == c::PRIORITY_INTERACTIVE,
            timeout: None,
        };
        if !matches!(
            s.priority,
            c::PRIORITY_INTERACTIVE | c::PRIORITY_BACKGROUND | c::PRIORITY_DEFAULT
        ) {
            return Err(BAD);
        }
        let mut intent = Intent::default();
        intent.number(u64::from(s.priority));
        intent.optional(i, s.external_ref)?;
        let unsupported = !s.target_id.is_null() && i.text(i.fixed(s.target_id)?)? != link.target();
        let mut limits = ExecOptions::default();
        let policy = policy::Policy::parse(i, &link, s, &mut intent, &mut limits.reservation)?;
        Ok(Self {
            link,
            key,
            mission,
            version,
            options,
            wait,
            intent,
            limits,
            policy,
            binary: false,
            unsupported,
        })
    }

    pub(crate) fn command(&mut self, i: &Inputs, mut s: c::CommandSpec, pty: bool) -> Call<Command> {
        if pty == s.pty.is_null() {
            return Err(BAD);
        }
        if let Some(rss) = self.policy.monitor {
            if s.flags & c::COMMAND_HAS_MAX_RSS != 0 && s.max_rss_bytes != rss {
                return Err(BAD);
            }
            s.flags |= c::COMMAND_HAS_MAX_RSS;
            s.max_rss_bytes = rss;
        }
        self.intent.command(i, s)?;
        if s.flags & c::COMMAND_HAS_TIMEOUT != 0 {
            self.options.timeout = Some(Duration::from_nanos(s.timeout_ns));
        }
        if s.flags & c::COMMAND_HAS_GRACE != 0 {
            self.limits.grace = Duration::from_nanos(s.grace_ns);
        }
        self.binary = s.flags & c::COMMAND_BINARY_OUTPUT != 0;
        s.flags &= !(c::COMMAND_HAS_TIMEOUT | c::COMMAND_HAS_GRACE | c::COMMAND_BINARY_OUTPUT);
        i.command(s)
    }

    fn payload(&mut self, i: &Inputs, input: *const c::Bytes, max: Option<u64>) -> Call<()> {
        if !input.is_null() {
            self.limits.input = Some(i.bytes(i.fixed(input)?)?.to_vec());
        }
        if let Some(max) = max {
            self.limits.max_output_bytes = usize::try_from(max).map_err(|_| BAD)?;
        }
        Ok(())
    }

    pub(crate) fn submit(self, tag: u64, op: *mut u64, work: Work) -> Call<()> {
        let ctx = self.link.context;
        let wait = self.wait;
        let link = self.link.clone();
        let key = self.key.clone();
        start(ctx, tag, op, |cancel| async move {
            if cancel.is_cancelled() {
                return Reply::failure(c::ERROR_ABORTED, "Submission cancelled.".into());
            }
            let task = tokio::spawn(self.execute(work));
            let observe = async {
                if let Some(wait) = wait {
                    match tokio::time::timeout(wait, task).await {
                        Ok(r) => r.unwrap_or_else(|_| Reply::unavailable()),
                        Err(_) => observe_request(&link, &key, false).await,
                    }
                } else {
                    task.await.unwrap_or_else(|_| Reply::unavailable())
                }
            };
            cancel
                .run_until_cancelled(link.closed.run_until_cancelled(observe))
                .await
                .flatten()
                .unwrap_or_else(|| {
                    Reply::failure(
                        c::ERROR_ABORTED,
                        "Wait cancelled. Query the original request key.".into(),
                    )
                })
        })
    }

    async fn execute(mut self, mut work: Work) -> Reply {
        let Some(session) = self.options.session.clone() else {
            return Reply::stale();
        };
        let link = &self.link;
        let managed = &link.host.managed;
        if !link.permits(&Subject::Session(session.clone()), c::ACTION_START) {
            return denied();
        }
        if self.unsupported {
            return Reply::unsupported();
        }
        let active = match managed.owner().session(&session).await {
            Ok(Some(s)) if s.open && s.version == self.version && s.mission == self.mission => s,
            Err(e) => return Reply::owner_error(e),
            _ => return Reply::stale(),
        };
        if self.policy.priority == c::PRIORITY_DEFAULT {
            self.options.interactive = active.policy.interactive.unwrap_or_default();
        }
        let priority = if self.options.interactive {
            c::PRIORITY_INTERACTIVE
        } else {
            c::PRIORITY_BACKGROUND
        };
        let conditions = self.policy.conditions.clone();
        let services = match self
            .policy
            .bind(link, &active, &mut work, &mut self.intent, &mut self.limits.reservation)
            .await
        {
            Ok(views) => views,
            Err(reply) => return reply,
        };
        if !link.permits(&Subject::Session(session), c::ACTION_START) {
            return denied();
        }
        let key = &self.key;
        let intent = self.intent.bytes();
        let version = Some(self.version);
        let result = match work {
            Work::Terminal(command) => match managed
                .terminal_with(key, *command, intent, self.options, version, self.limits)
                .await
            {
                Ok((receipt, terminal)) => {
                    if let Some(terminal) = terminal {
                        crate::terminal::retain(link, key, receipt, terminal);
                    }
                    lookup(link, key, None).await
                }
                Err(e) => Err(e),
            },
            Work::Command(command) => managed
                .execute_with(key, *command, intent, self.options, version, self.limits)
                .await
                .map(|r| (r, None)),
            Work::Chain(commands) => {
                match managed
                    .pipe_with(key, commands, intent, self.options, version, self.limits)
                    .await
                {
                    Ok((_, stages)) => lookup(link, key, stages).await,
                    Err(e) => Err(e),
                }
            }
        };
        match result {
            Ok((report, stages)) => {
                let Some(mut request) = crate::state::Request::load(link, key, Some(report)).await else {
                    return Reply::unavailable();
                };
                request.stages = stages;
                request.priority = priority;
                request.conditions = conditions;
                request.services = services;
                request.binary = self.binary;
                if !link.permits(&Subject::Request(key.clone()), c::ACTION_READ_OUTPUT) {
                    request.redact();
                }
                Reply::request(link, request)
            }
            Err(Error::Denied(denial)) => {
                if let Some(mut request) = crate::state::Request::load(link, key, None).await {
                    request.priority = priority;
                    request.conditions = conditions;
                    Reply::request(link, request)
                } else {
                    Reply::owner_error(Error::Denied(denial))
                }
            }
            Err(e) => Reply::owner_error(e),
        }
    }
}

async fn lookup(
    link: &Link,
    key: &str,
    stages: Option<pipeline::Report>,
) -> Result<(fabric_runtime::owner::Report, Option<pipeline::Report>), Error> {
    link.host
        .managed
        .lookup(key)
        .await?
        .map(|r| (r, stages))
        .ok_or(Error::Unavailable)
}

pub(crate) fn run(ctx: u64, tag: u64, op: *mut u64, i: &Inputs, r: c::RunRequest) -> Call<()> {
    if r.flags & !(c::RUN_MANAGED | c::RUN_HAS_MAX_OUTPUT) != 0 {
        return Err(BAD);
    }
    let mut job = Job::parse(ctx, i, i.prefix(r.managed)?)?;
    job.payload(
        i,
        r.input,
        (r.flags & c::RUN_HAS_MAX_OUTPUT != 0).then_some(r.max_output_bytes),
    )?;
    let cmd = job.command(i, i.prefix(r.command)?, false)?;
    job.submit(tag, op, Work::Command(Box::new(cmd)))
}

pub(crate) fn pipeline(ctx: u64, tag: u64, op: *mut u64, i: &Inputs, r: c::PipelineRequest) -> Call<()> {
    let mut job = Job::parse(ctx, i, i.prefix(r.managed)?)?;
    if r.stage_count == 0 || r.stage_count > u32::MAX as usize {
        return Err(BAD);
    }
    job.intent.number(r.stage_count as u64);
    job.binary = r.flags & c::PIPELINE_BINARY_OUTPUT != 0;
    job.intent.number(u64::from(job.binary));
    let mut commands = Vec::new();
    for &ptr in i.array(r.stages, r.stage_count)? {
        let stage = i.prefix(ptr)?;
        if !stage.pty.is_null()
            || stage.flags
                & (c::COMMAND_HAS_TIMEOUT | c::COMMAND_HAS_GRACE | c::COMMAND_BINARY_OUTPUT | c::COMMAND_MERGE_STDERR)
                != 0
        {
            return Err(BAD);
        }
        job.intent.command(i, stage)?;
        commands.push(i.command(stage)?);
    }
    job.payload(
        i,
        r.input,
        (r.flags & c::PIPELINE_HAS_MAX_OUTPUT != 0).then_some(r.max_output_bytes),
    )?;
    if r.flags & c::PIPELINE_HAS_TIMEOUT != 0 {
        job.options.timeout = Some(Duration::from_nanos(r.timeout_ns));
    }
    if r.flags & c::PIPELINE_HAS_GRACE != 0 {
        job.limits.grace = Duration::from_nanos(r.grace_ns);
    }
    job.submit(tag, op, Work::Chain(commands))
}

async fn observe_request(link: &Link, key: &str, cancel: bool) -> Reply {
    let subject = Subject::Request(key.into());
    if !link.permits(&subject, c::ACTION_READ_STATE) {
        return denied();
    }
    match crate::state::Request::load(link, key, None).await {
        Some(mut request) => {
            request.cancel = cancel;
            Reply::request(link, request)
        }
        None => Reply::unavailable(),
    }
}

pub(crate) unsafe extern "C" fn cancel(
    ctx: u64,
    tag: u64,
    id: u64,
    ptr: *const c::RequestKey,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: caller lends request identifier until this call returns.
        let i = unsafe { Inputs::new() };
        let key = i.key(&link, i.fixed(ptr)?)?;
        start(ctx, tag, op, |_| async move {
            if !link.permits(
                &Subject::Request(key.clone()),
                c::ACTION_CANCEL_REQUEST | c::ACTION_READ_STATE,
            ) {
                return denied();
            }
            match link.host.managed.stop(&key).await {
                Ok(sent) => observe_request(&link, &key, sent).await,
                Err(e) => Reply::owner_error(e),
            }
        })
    })
}
