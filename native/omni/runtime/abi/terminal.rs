//! Transport grant, control transition and input acceptance share one decision lock.
use crate::{
    Call,
    access::{Grant, Link, Participants, Subject, connection, denied},
    entries::{initialize, start},
    guard,
    input::Inputs,
    raw as c,
    reply::Reply,
    requests::{Job, Work, execution},
};
use fabric_runtime::{
    execution::terminal::Terminal,
    owner::Receipt,
    state::control::{Participant, Rights},
    transport::terminal::{InputError, Keyboard},
};
use std::sync::Arc;
const BAD: u32 = c::STATUS_INVALID_ARGUMENT;
mod attention;
pub(crate) use attention::notice;

pub(crate) struct Device {
    pub key: String,
    pub subject: Subject,
    pub keyboard: Keyboard,
    pub notice: Option<Notice>,
    pub previous: Option<Participant>,
    handle: Arc<Terminal>,
}

pub(crate) struct Notice {
    pub id: String,
    pub item: Option<String>,
    pub prompt: Option<String>,
    pub decision: Option<String>,
    pub pending: bool,
}

fn participant(link: &Link) -> Participant {
    Participant {
        id: link.actor.clone(),
        connection: link.endpoint,
    }
}

pub(crate) fn register(state: &mut Participants, link: &Arc<Link>) {
    let id = link.endpoint;
    state.endpoints.insert(id, Arc::downgrade(link));
    let weak = Arc::downgrade(&link.host.state);
    let closed = link.closed.clone();
    let actor = participant(link);
    tokio::spawn(async move {
        closed.cancelled().await;
        if let Some(shared) = weak.upgrade()
            && let Ok(mut state) = shared.lock()
        {
            state.endpoints.remove(&id);
            for device in state.terminals.values_mut() {
                let _ = device.keyboard.disconnect(&actor);
            }
        }
    });
}

pub(crate) fn revoke(state: &mut Participants, grant: &Grant) {
    for device in state.terminals.values_mut().filter(|d| d.subject == grant.subject) {
        if let Some(actor) = device.keyboard.holder().cloned()
            && actor.id == grant.participant
        {
            let _ = device.keyboard.disconnect(&actor);
        }
    }
}

pub(crate) fn retain(link: &Link, key: &str, receipt: Receipt, terminal: Arc<Terminal>) {
    let id = execution(receipt);
    let subject = Subject::Terminal(link.target(), id.clone(), format!("t{id}"));
    let value = Device {
        key: key.into(),
        subject,
        keyboard: Keyboard::attach(terminal.clone()),
        notice: None,
        previous: None,
        handle: terminal.clone(),
    };
    let Ok(mut state) = link.host.state.lock() else { return };
    state.terminals.insert(id.clone(), value);
    let weak = Arc::downgrade(&link.host.state);
    tokio::spawn(async move {
        let _ = terminal.child().wait().await;
        if let Some(shared) = weak.upgrade()
            && let Ok(mut state) = shared.lock()
        {
            state.terminals.remove(&id);
        }
    });
}

pub(crate) fn streams(link: &Link, subject: &Subject) -> Option<fabric_runtime::execution::streams::Streams> {
    let state = link.host.state.lock().ok()?;
    state
        .terminals
        .values()
        .find(|d| &d.subject == subject)
        .map(|d| d.handle.streams())
}

pub(crate) fn view(link: &Link, subject: &Subject, gap: bool) -> Reply {
    let Ok(state) = link.host.state.lock() else {
        return denied();
    };
    let Some(device) = state
        .terminals
        .values()
        .find(|d| &d.subject == subject || matches!(subject,Subject::Request(k) if *k==d.key))
    else {
        return Reply::unavailable();
    };
    let actions = link.actions(&state, &device.subject);
    if actions & c::ACTION_READ_STATE == 0 {
        return denied();
    }
    Reply::terminal(link, device, actions, gap)
}

pub(crate) unsafe extern "C" fn launch(
    ctx: u64,
    tag: u64,
    id: u64,
    ptr: *const c::TerminalRequest,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        // SAFETY: the request includes a borrowed command and all managed options.
        let i = unsafe { Inputs::new() };
        let r = i.prefix(ptr)?;
        let mut job = Job::parse(
            ctx,
            &i,
            c::ManagedRun {
                struct_size: size_of::<c::ManagedRun>() as u32,
                connection: id,
                key: r.key,
                priority: r.priority,
                session: r.session,
                expected_binding: r.expected_binding,
                target_id: r.target_id,
                initial_wait_ns: r.initial_wait_ns,
                requirements: r.requirements,
                requirement_count: r.requirement_count,
                external_ref: r.external_ref,
                services: r.services,
            },
        )?;
        let command = job.command(&i, i.prefix(r.command)?, true)?;
        job.submit(tag, op, Work::Terminal(Box::new(command)))
    })
}

struct Target {
    subject: Subject,
    version: u64,
    attention: Option<String>,
}

impl Inputs {
    fn control(&self, p: *const c::ControlTarget) -> Call<Target> {
        let spec = self.prefix(p)?;
        let subject = self.terminal(spec.terminal)?;
        let attention = if spec.attention.is_null() {
            None
        } else {
            let key = self.fixed(spec.attention)?;
            if self.terminal(key.terminal)? != subject {
                return Err(BAD);
            }
            Some(self.text(key.notice_id)?)
        };
        let version = self.text(spec.expected_version)?.parse().map_err(|_| BAD)?;
        Ok(Target {
            subject,
            version,
            attention,
        })
    }
}

fn rights(actions: u32) -> Rights {
    Rights {
        take: actions & c::ACTION_TAKE != 0,
        receive: actions & c::ACTION_RECEIVE != 0,
        write: actions & c::ACTION_WRITE != 0,
        transfer: actions & c::ACTION_TRANSFER != 0,
        ..Rights::default()
    }
}

impl Target {
    fn accept<T>(
        &self,
        link: &Link,
        recipient: Option<&Participant>,
        f: impl FnOnce(&mut Device, &Participant, u32) -> Result<T, Reply>,
    ) -> Result<T, Reply> {
        let mut state = link.host.state.lock().map_err(|_| denied())?;
        let actor = participant(link);
        let actions = link.actions(&state, &self.subject);
        if actions & c::ACTION_WRITE == 0 {
            return Err(denied());
        }
        let other = if let Some(to) = recipient {
            let next = state
                .endpoints
                .get(&to.connection)
                .and_then(|w| w.upgrade())
                .filter(|l| l.actor == to.id)
                .ok_or_else(denied)?;
            let flags = rights(next.actions(&state, &self.subject));
            if !flags.receive || !flags.write {
                return Err(denied());
            }
            Some((to.clone(), flags))
        } else {
            None
        };
        let device = state
            .terminals
            .values_mut()
            .find(|d| d.subject == self.subject)
            .ok_or_else(Reply::stale)?;
        if self
            .attention
            .as_ref()
            .is_some_and(|id| !device.notice.as_ref().is_some_and(|n| n.pending && n.id == *id))
        {
            return Err(Reply::stale());
        }
        device
            .keyboard
            .grant(actor.clone(), rights(actions))
            .map_err(|_| denied())?;
        if let Some((to, flags)) = other {
            device.keyboard.grant(to, flags).map_err(|_| denied())?;
        }
        f(device, &actor, actions)
    }
}

pub(crate) unsafe extern "C" fn take(
    ctx: u64,
    tag: u64,
    id: u64,
    p: *const c::ControlTarget,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: caller lends the target, version and optional attention key.
        let target = unsafe { Inputs::new() }.control(p)?;
        start(ctx, tag, op, |_| async move {
            target
                .accept(&link, None, |d, actor, actions| {
                    let previous = d.keyboard.holder().cloned();
                    d.keyboard.take(actor, target.version).map_err(|_| Reply::stale())?;
                    d.previous = previous;
                    Ok(Reply::control(&link, d, actions))
                })
                .unwrap_or_else(|r| r)
        })
    })
}

pub(crate) unsafe extern "C" fn transfer(
    ctx: u64,
    tag: u64,
    id: u64,
    p: *const c::TransferRequest,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: caller lends recipient and control target until return.
        let i = unsafe { Inputs::new() };
        let spec = i.prefix(p)?;
        let target = i.control(spec.target)?;
        let dest = i.fixed(spec.recipient)?;
        if i.text(dest.instance_id)? != link.origin() {
            return Err(BAD);
        }
        let to = Participant {
            id: i.text(dest.participant_id)?,
            connection: i.text(dest.connection_id)?.parse().map_err(|_| BAD)?,
        };
        start(ctx, tag, op, |_| async move {
            target
                .accept(&link, Some(&to), |d, actor, actions| {
                    d.keyboard
                        .transfer(actor, target.version, &to)
                        .map_err(|_| Reply::stale())?;
                    d.previous = Some(actor.clone());
                    Ok(Reply::control(&link, d, actions))
                })
                .unwrap_or_else(|r| r)
        })
    })
}

pub(crate) fn write(
    ctx: u64,
    tag: u64,
    op: *mut u64,
    i: &Inputs,
    p: *const c::ControlledInput,
    data: Vec<u8>,
) -> Call<()> {
    let spec = i.prefix(p)?;
    let link = connection(ctx, spec.connection)?;
    let target = i.control(spec.target)?;
    start(ctx, tag, op, |_| async move {
        let result = target.accept(&link, None, |d, actor, _| {
            d.keyboard
                .write(actor, target.version, target.attention.as_deref(), data)
                .map_err(|error| match error {
                    InputError::Busy => Reply::failure(c::ERROR_UNAVAILABLE, "Keyboard queue is full.".into()),
                    _ => Reply::stale(),
                })
        });
        match result {
            Ok(delivery) => match delivery.wait().await {
                Ok(()) => Reply::empty(c::KIND_WRITE_RECEIPT),
                Err(_) => Reply::unavailable(),
            },
            Err(r) => r,
        }
    })
}
