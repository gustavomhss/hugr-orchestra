//! Child operations keep a strong, context-checked reference across the await.
use crate::{
    entries::{initialize, start},
    guard,
    input::Inputs,
    queue, raw as c,
    reply::Reply,
};
use hugr_fabric::{Child, ControlMember};
use std::time::Duration;
const BAD: u32 = c::STATUS_INVALID_ARGUMENT;

pub(crate) unsafe extern "C" fn wait(context: u64, tag: u64, child: u64, op: *mut u64, error: *mut u64) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let live = queue::child(child, Some(context))?;
        start(context, tag, op, |cancel| async move {
            match cancel.run_until_cancelled(live.child.wait()).await {
                Some(result) => result.map_or_else(Reply::from_error, Reply::exited),
                None => Reply::failure(c::ERROR_ABORTED, "Wait cancelled.".into()),
            }
        })
    })
}

pub(crate) unsafe extern "C" fn stop(
    context: u64,
    tag: u64,
    target: *const c::TreeTarget,
    options: *const c::StopOptions,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        // SAFETY: the caller keeps the target and optional stop options live for this invocation.
        let inputs = unsafe { Inputs::new() };
        let target = inputs.prefix(target)?;
        if target.kind != c::TREE_TARGET_PRIVATE_CHILD || !target.managed.is_null() {
            return Err(BAD);
        }
        let live = queue::child(target.child, Some(context))?;
        let mut cancel = false;
        let mut grace = None;
        if !options.is_null() {
            let options = inputs.prefix(options)?;
            match options.flags {
                0 => {}
                c::STOP_HAS_GRACE => grace = Some(Duration::from_nanos(options.grace_ns)),
                c::STOP_CANCEL_PRIVATE => cancel = true,
                _ => return Err(BAD),
            }
        }
        start(context, tag, op, |_| async move {
            if cancel {
                live.cancel.cancel();
                if let Err(error) = live.child.wait().await {
                    return Reply::from_error(error);
                }
            }
            live.child
                .stop(grace)
                .await
                .map_or_else(Reply::from_error, Reply::exited)
        })
    })
}

pub(crate) unsafe extern "C" fn read(
    context: u64,
    tag: u64,
    child: u64,
    options: *const c::TreeReadOptions,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        // SAFETY: the options prefix remains readable until return.
        let mode = unsafe { Inputs::new() }.prefix(options)?.mode;
        if !matches!(
            mode,
            c::TREE_READ_PROCESSES | c::TREE_READ_OBSERVE_TREE | c::TREE_READ_OBSERVE_PROCESSES
        ) {
            return Err(BAD);
        }
        let live = queue::child(child, Some(context))?;
        start(context, tag, op, |_| async move {
            let sample = match mode {
                c::TREE_READ_PROCESSES => live.child.processes().await.map(|rows| (rows, None, None)),
                c::TREE_READ_OBSERVE_PROCESSES => live.child.observe_processes().await.map(|rows| (rows, None, None)),
                _ => live.child.observe_tree().await,
            };
            sample.map_or_else(Reply::from_error, |(rows, footprint, identity)| {
                Reply::processes(rows, footprint, identity)
            })
        })
    })
}

pub(crate) unsafe extern "C" fn members(context: u64, tag: u64, child: u64, op: *mut u64, error: *mut u64) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let live = queue::child(child, Some(context))?;
        start(context, tag, op, |_| async move {
            live.child
                .control_members()
                .await
                .map_or_else(Reply::from_error, Reply::members)
        })
    })
}

fn member(value: c::ControlMember) -> ControlMember {
    ControlMember {
        pid: value.pid,
        birth: value.birth,
    }
}

pub(crate) unsafe extern "C" fn selected(
    context: u64,
    tag: u64,
    options: *const c::SelectedStop,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        // SAFETY: the options and target array remain borrowed until the call returns.
        let inputs = unsafe { Inputs::new() };
        let selection = inputs.prefix(options)?;
        let single = match selection.mode {
            c::SELECTION_SINGLE_TREE if selection.count <= 256 => true,
            c::SELECTION_ISOLATED_BATCH => false,
            _ => return Err(BAD),
        };
        let targets = inputs.array(selection.targets, selection.count)?;
        let first = targets.first().ok_or(BAD)?.child;
        let mut checked = Vec::with_capacity(targets.len());
        for target in targets {
            if single && target.child != first {
                return Err(BAD);
            }
            checked.push((queue::child(target.child, Some(context))?, member(target.member)));
        }
        start(context, tag, op, |_| async move {
            let outcomes = if single {
                checked[0]
                    .0
                    .child
                    .stop_selected(checked.iter().map(|(_, m)| *m).collect())
                    .await
            } else {
                let targets: Vec<(&Child, ControlMember)> =
                    checked.iter().map(|(live, m)| (&*live.child, *m)).collect();
                Child::stop_selected_batch(&targets).await
            };
            match outcomes {
                Ok(rows) if rows.len() == checked.len() => Reply::outcomes(rows),
                Ok(_) => Reply::failure(
                    c::ERROR_IO,
                    "Incomplete selection outcome. Do not repeat automatically.".into(),
                ),
                Err(cause) => Reply::from_error(cause),
            }
        })
    })
}

pub(crate) unsafe extern "C" fn freeze(
    context: u64,
    tag: u64,
    child: u64,
    change: *const c::MemberChange,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        // SAFETY: the caller lends the complete change prefix for this call.
        let change = unsafe { Inputs::new() }.prefix(change)?;
        let pause = match change.action {
            c::MEMBER_ACTION_PAUSE => true,
            c::MEMBER_ACTION_RESUME => false,
            _ => return Err(BAD),
        };
        let live = queue::child(child, Some(context))?;
        start(context, tag, op, |_| async move {
            live.child
                .freeze_member(member(change.member), pause)
                .await
                .map_or_else(Reply::from_error, Reply::changed)
        })
    })
}
