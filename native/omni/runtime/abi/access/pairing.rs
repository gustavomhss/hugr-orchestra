//! Grant only a scope verified on an existing authenticated channel.
use super::*;
use std::time::{Duration, Instant};
use tokio::sync::watch;
const BAD: u32 = c::STATUS_INVALID_ARGUMENT;

impl Inputs {
    pub(crate) fn session(&self, link: &Link, ptr: *const c::SessionId) -> Call<String> {
        let target = self.fixed(ptr)?;
        if self.text(target.origin_id)? != link.origin() {
            return Err(BAD);
        }
        self.text(target.id)
    }
    pub(crate) fn mission(&self, link: &Link, ptr: *const c::MissionId) -> Call<String> {
        let target = self.fixed(ptr)?;
        if self.text(target.origin_id)? != link.origin() {
            return Err(BAD);
        }
        self.text(target.id)
    }
    pub(crate) fn key(&self, link: &Link, key: c::RequestKey) -> Call<String> {
        if self.text(key.origin_id)? != link.origin() {
            return Err(BAD);
        }
        self.text(key.request_id)
    }
    pub(crate) fn subject(&self, link: &Link, ptr: *const c::StateSubject) -> Call<Subject> {
        let subject = self.prefix(ptr)?;
        let sel = subject.selector;
        match subject.kind {
            c::SUBJECT_ORIGIN if sel.is_null() => Ok(Subject::Origin),
            c::SUBJECT_EXECUTION => {
                let e = self.fixed(sel.cast::<c::ExecutionKey>())?;
                let target = self.text(e.target_id)?;
                if target != link.target() {
                    return Err(BAD);
                }
                Ok(Subject::Execution(target, self.text(e.execution_id)?))
            }
            c::SUBJECT_TARGET => {
                let target = self.text(self.fixed(sel.cast())?)?;
                if target != link.target() {
                    return Err(BAD);
                }
                Ok(Subject::Target(target))
            }
            c::SUBJECT_SESSION => self.session(link, sel.cast()).map(Subject::Session),
            c::SUBJECT_MISSION => self.mission(link, sel.cast()).map(Subject::Mission),
            c::SUBJECT_REQUEST => self.key(link, self.fixed(sel.cast())?).map(Subject::Request),
            c::SUBJECT_TERMINAL => self.terminal(sel.cast()),
            c::SUBJECT_SERVICE => {
                let s = self.prefix(sel.cast::<c::ServiceSubject>())?;
                Ok(Subject::Service(
                    self.session(link, &s.session)?,
                    self.text(s.service_id)?,
                    None,
                ))
            }
            c::SUBJECT_SERVICE_INSTANCE => {
                let (session, name, attempt) = self.service_target(link, sel.cast())?;
                Ok(Subject::Service(session, name, Some(attempt)))
            }
            _ => Err(BAD),
        }
    }
    pub(crate) fn terminal(&self, ptr: *const c::TerminalKey) -> Call<Subject> {
        let target = self.fixed(ptr)?;
        Ok(Subject::Terminal(
            self.text(target.execution.target_id)?,
            self.text(target.execution.execution_id)?,
            self.text(target.terminal_id)?,
        ))
    }
    fn scope(&self, link: &Link, ptr: *const c::AccessScope, actor: String) -> Call<Grant> {
        let spec = self.prefix(ptr)?;
        if spec.actions == 0 || spec.actions & !((c::ACTION_CHANGE_MISSION << 1) - 1) != 0 {
            return Err(BAD);
        }
        let subject = self.subject(link, spec.subject)?;
        Ok(Grant {
            id: format!("g{}", queue::fresh()?),
            participant: actor,
            subject,
            actions: spec.actions,
        })
    }
}

pub(crate) struct Pending {
    link: Arc<Link>,
    expires: Instant,
    approval: watch::Sender<Option<Grant>>,
    resolved: CancellationToken,
}

impl Pending {
    pub(super) fn open(link: Arc<Link>, code: String) -> Reply {
        let pending = Arc::new(Self {
            link: link.clone(),
            expires: Instant::now() + Duration::from_secs(60),
            approval: watch::channel(None).0,
            resolved: link.closed.child_token(),
        });
        let Ok(mut state) = link.host.state.lock() else {
            return denied();
        };
        state.windows.retain(|_, w| w.upgrade().is_some_and(|p| p.valid()));
        if state.windows.contains_key(&code) {
            return denied();
        }
        state.windows.insert(code.clone(), Arc::downgrade(&pending));
        Reply::pending(pending, code)
    }
    fn valid(&self) -> bool {
        !self.resolved.is_cancelled() && Instant::now() < self.expires
    }
    pub(super) fn close(&self) {
        self.resolved.cancel();
    }
}

fn pending(context: u64, id: u64) -> Call<Arc<Pending>> {
    match queue::resource(id)? {
        Resource::Pending(window) if window.link.context == context => Ok(window),
        _ => Err(c::STATUS_INVALID_REFERENCE),
    }
}

pub(crate) unsafe extern "C" fn approve(
    context: u64,
    tag: u64,
    id: u64,
    ptr: *const c::LinkApproval,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(context, id)?;
        // SAFETY: link_approve_start lends the approval and selected scope for this call.
        let inputs = unsafe { Inputs::new() };
        let spec = inputs.prefix(ptr)?;
        let code = inputs.text(spec.verification)?;
        let mut grant = inputs.scope(&link, spec.scope, String::new())?;
        start(context, tag, op, |_| async move {
            if !link.manager() {
                return denied();
            }
            let Ok(state) = link.host.state.lock() else {
                return denied();
            };
            let Some(window) = state.windows.get(&code).and_then(|w| w.upgrade()) else {
                return denied();
            };
            if !window.valid() || window.approval.borrow().is_some() || window.link.actor == link.actor {
                return denied();
            }
            grant.participant = window.link.actor.clone();
            window.approval.send_replace(Some(grant.clone()));
            Reply::ack(link.origin(), code, &grant)
        })
    })
}

pub(crate) unsafe extern "C" fn wait(context: u64, tag: u64, id: u64, op: *mut u64, error: *mut u64) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let window = pending(context, id)?;
        start(context, tag, op, |cancel| async move {
            let mut receiver = window.approval.subscribe();
            let future = receiver.wait_for(Option::is_some);
            let result = tokio::time::timeout_at(
                window.expires.into(),
                cancel.run_until_cancelled(window.resolved.run_until_cancelled(future)),
            )
            .await;
            let Ok(Some(Some(Ok(confirmed)))) = result else {
                return denied();
            };
            let Some(grant) = confirmed.as_ref() else {
                return denied();
            };
            let Ok(state) = window.link.host.state.lock() else {
                return denied();
            };
            let Some((verification, _)) = state.windows.iter().find(|(_, w)| w.ptr_eq(&Arc::downgrade(&window))) else {
                return denied();
            };
            Reply::ack(window.link.origin(), verification.clone(), grant)
        })
    })
}

pub(crate) unsafe extern "C" fn confirm(
    context: u64,
    tag: u64,
    id: u64,
    ptr: *const c::LinkConfirmation,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let window = pending(context, id)?;
        // SAFETY: caller lends the confirmation prefix and acknowledgement bytes.
        let inputs = unsafe { Inputs::new() };
        let confirmation = inputs.prefix(ptr)?;
        let ack = inputs.text(confirmation.ack_id)?;
        let decision = confirmation.decision;
        start(context, tag, op, |_| async move {
            let Ok(mut state) = window.link.host.state.lock() else {
                return denied();
            };
            if !window.valid() {
                return denied();
            }
            window.close();
            let Some(grant) = window.approval.borrow().clone() else {
                return denied();
            };
            if decision != c::LINK_DECISION_CONFIRM || grant.id != ack {
                return denied();
            }
            state.grants.insert(ack, grant);
            crate::terminal::register(&mut state, &window.link);
            Reply::connection(window.link.clone())
        })
    })
}

pub(crate) unsafe extern "C" fn grant(
    context: u64,
    tag: u64,
    id: u64,
    ptr: *const c::GrantSpec,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(context, id)?;
        // SAFETY: caller supplies GrantSpec and the complete selected scope.
        let inputs = unsafe { Inputs::new() };
        let spec = inputs.prefix(ptr)?;
        let actor = inputs.text(spec.participant_id)?;
        if actor.is_empty() {
            return Err(BAD);
        }
        let grant = inputs.scope(&link, spec.scope, actor)?;
        start(context, tag, op, |_| async move {
            if !link.manager() {
                return denied();
            }
            let Ok(mut state) = link.host.state.lock() else {
                return denied();
            };
            state.grants.insert(grant.id.clone(), grant.clone());
            Reply::grant(link.origin(), &grant, c::GRANT_STATE_ACTIVE)
        })
    })
}

pub(crate) unsafe extern "C" fn revoke(
    context: u64,
    tag: u64,
    id: u64,
    ptr: *const c::GrantId,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(context, id)?;
        // SAFETY: caller lends the fixed grant identifier through return.
        let inputs = unsafe { Inputs::new() };
        let grant = inputs.fixed(ptr)?;
        if inputs.text(grant.origin_id)? != link.origin() {
            return Err(BAD);
        }
        let grant = inputs.text(grant.id)?;
        start(context, tag, op, |_| async move {
            if !link.manager() {
                return denied();
            }
            let Ok(mut state) = link.host.state.lock() else {
                return denied();
            };
            let Some(old) = state.grants.remove(&grant) else {
                return denied();
            };
            crate::terminal::revoke(&mut state, &old);
            Reply::grant(link.origin(), &old, c::GRANT_STATE_REVOKED)
        })
    })
}
