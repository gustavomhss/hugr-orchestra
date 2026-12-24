//! Identity mutations are serialized by the origin owner.
use crate::{
    Call,
    access::{Link, Subject, connection, denied},
    entries::{initialize, start},
    guard,
    input::Inputs,
    queue, raw as c,
    reply::Reply,
};
use fabric_runtime::admission::budget::Budget;
use std::time::{SystemTime, UNIX_EPOCH};

const BAD: u32 = c::STATUS_INVALID_ARGUMENT;
fn identity(prefix: char) -> Call<String> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| c::STATUS_BRIDGE_FAILURE)?;
    Ok(format!("{prefix}{:x}-{:x}", now.as_nanos(), queue::fresh()?))
}

impl Inputs {
    pub(crate) fn binding(&self, ptr: *const c::MissionBinding) -> Call<(Option<String>, String)> {
        let b = self.fixed(ptr)?;
        let mission = (!b.mission_id.is_null())
            .then(|| self.text(self.fixed(b.mission_id)?))
            .transpose()?;
        Ok((mission, self.text(b.version)?))
    }
    fn budget(&self, ptr: *const c::BudgetSpec) -> Call<Option<Budget>> {
        if ptr.is_null() {
            return Ok(None);
        }
        let spec = self.prefix(ptr)?;
        if spec.flags
            & !(c::BUDGET_HAS_SLOTS
                | c::BUDGET_HAS_RESERVED_INTERACTIVE
                | c::BUDGET_HAS_CPU_UNITS
                | c::BUDGET_HAS_MEMORY_BYTES)
            != 0
            || spec.flags & c::BUDGET_HAS_SLOTS == 0
        {
            return Err(BAD);
        }
        Ok(Some(Budget {
            slots: spec.slots,
            reserved_interactive: if spec.flags & c::BUDGET_HAS_RESERVED_INTERACTIVE != 0 {
                spec.reserved_interactive
            } else {
                0
            },
            cpu_units: (spec.flags & c::BUDGET_HAS_CPU_UNITS != 0).then_some(spec.cpu_units),
            memory_bytes: (spec.flags & c::BUDGET_HAS_MEMORY_BYTES != 0).then_some(spec.memory_bytes),
        }))
    }
    fn mission_option(&self, link: &Link, ptr: *const c::MissionId) -> Call<Option<String>> {
        (!ptr.is_null()).then(|| self.mission(link, ptr)).transpose()
    }
}

pub(crate) unsafe extern "C" fn mission(
    ctx: u64,
    tag: u64,
    id: u64,
    ptr: *const c::MissionSpec,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: mission_create_start borrows the spec and all nested inputs.
        let inputs = unsafe { Inputs::new() };
        let spec = inputs.prefix(ptr)?;
        let name = inputs.text(spec.name)?;
        let budget = inputs.budget(spec.budget)?;
        let key = identity('m')?;
        start(ctx, tag, op, |_| async move {
            if !link.permits(&Subject::Origin, c::ACTION_START) {
                return denied();
            }
            let owner = link.host.managed.owner();
            let result = match budget {
                Some(b) => owner.create_mission_with_budget(key, name, b).await,
                None => owner.create_mission(key, name).await,
            };
            Reply::mission(link.origin(), result)
        })
    })
}

pub(crate) unsafe extern "C" fn session(
    ctx: u64,
    tag: u64,
    id: u64,
    ptr: *const c::SessionSpec,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: session_create_start borrows the spec and all nested inputs.
        let inputs = unsafe { Inputs::new() };
        let spec = inputs.prefix(ptr)?;
        let name = inputs.text(spec.name)?;
        let mission = inputs.mission_option(&link, spec.mission)?;
        let policy = fabric_runtime::state::identity::SessionPolicy {
            budget: inputs.budget(spec.budget)?,
            interactive: match spec.priority {
                c::PRIORITY_DEFAULT => None,
                c::PRIORITY_BACKGROUND => Some(false),
                c::PRIORITY_INTERACTIVE => Some(true),
                _ => return Err(BAD),
            },
            independent: match spec.lifetime {
                c::LIFETIME_HOST => false,
                c::LIFETIME_INDEPENDENT => true,
                _ => return Err(BAD),
            },
        };
        let key = identity('s')?;
        start(ctx, tag, op, |_| async move {
            let subject = mission.clone().map_or(Subject::Origin, Subject::Mission);
            if !link.permits(&subject, c::ACTION_START) {
                return denied();
            }
            if policy.independent && !link.host.independent {
                return Reply::unsupported();
            }
            let owner = link.host.managed.owner();
            let result = if policy.independent {
                owner
                    .create_persistent_session_with_policy(key, name, mission, policy)
                    .await
            } else {
                owner.create_session_with_policy(key, name, mission, policy).await
            };
            Reply::session(link.origin(), result)
        })
    })
}

pub(crate) unsafe extern "C" fn bind(
    ctx: u64,
    tag: u64,
    id: u64,
    ptr: *const c::MissionChange,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: the caller lends the requested change and binding until return.
        let inputs = unsafe { Inputs::new() };
        let spec = inputs.prefix(ptr)?;
        let key = inputs.session(&link, spec.session)?;
        let (old, version) = inputs.binding(spec.expected)?;
        let next = inputs.mission_option(&link, spec.next)?;
        start(ctx, tag, op, |_| async move {
            if !link.permits(&Subject::Session(key.clone()), c::ACTION_CHANGE_MISSION)
                || next
                    .as_ref()
                    .is_some_and(|m| !link.permits(&Subject::Mission(m.clone()), c::ACTION_START))
            {
                return denied();
            }
            let owner = link.host.managed.owner();
            match owner.session(&key).await {
                Ok(Some(s)) if s.mission == old && s.version == version => {}
                Err(error) => return Reply::owner_error(error),
                _ => return Reply::stale(),
            }
            Reply::session(link.origin(), owner.bind_session(key, version, next).await)
        })
    })
}

pub(crate) unsafe extern "C" fn end(
    ctx: u64,
    tag: u64,
    id: u64,
    ptr: *const c::SessionId,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: session_end_start borrows the session identifier.
        let key = unsafe { Inputs::new() }.session(&link, ptr)?;
        start(ctx, tag, op, |_| async move {
            if !link.permits(&Subject::Session(key.clone()), c::ACTION_END_SESSION) {
                return denied();
            }
            match link.host.managed.owner().close_session(&key).await {
                Ok(()) => Reply::closing(),
                Err(e) => Reply::owner_error(e),
            }
        })
    })
}

pub(crate) unsafe extern "C" fn complete(
    ctx: u64,
    tag: u64,
    id: u64,
    ptr: *const c::MissionId,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: mission_complete_start borrows the mission identifier.
        let key = unsafe { Inputs::new() }.mission(&link, ptr)?;
        start(ctx, tag, op, |_| async move {
            if !link.permits(&Subject::Mission(key.clone()), c::ACTION_COMPLETE_MISSION) {
                return denied();
            }
            Reply::mission(link.origin(), link.host.managed.owner().complete_mission(&key).await)
        })
    })
}

pub(crate) unsafe extern "C" fn cancel(
    ctx: u64,
    tag: u64,
    id: u64,
    ptr: *const c::MissionId,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: mission_cancel_start borrows the mission identifier.
        let key = unsafe { Inputs::new() }.mission(&link, ptr)?;
        start(ctx, tag, op, |_| async move {
            if !link.permits(&Subject::Mission(key.clone()), c::ACTION_CANCEL_MISSION) {
                return denied();
            }
            match link.host.managed.owner().cancel_mission(&key).await {
                Ok(_) => Reply::closing(),
                Err(e) => Reply::owner_error(e),
            }
        })
    })
}
