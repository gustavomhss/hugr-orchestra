//! Typed C calls. All foreign inputs are borrowed only until the entrypoint returns.

use crate::{
    Call, guard,
    input::{Inputs, region},
    queue, raw as c,
    reply::Reply,
};
use fabric_runtime::execution::private;
use hugr_fabric::binding;

pub(crate) fn table() -> c::ApiV1 {
    c::ApiV1 {
        context_open: Some(context_open),
        context_close: Some(context_close),
        wait: Some(wait),
        take: Some(take),
        operation_cancel: Some(operation_cancel),
        result_view: Some(result_view),
        result_claim: Some(crate::access::claim),
        origin_connect_start: Some(crate::access::connect),
        mission_create_start: Some(crate::sessions::mission),
        session_create_start: Some(crate::sessions::session),
        session_mission_start: Some(crate::sessions::bind),
        session_end_start: Some(crate::sessions::end),
        mission_complete_start: Some(crate::sessions::complete),
        mission_cancel_start: Some(crate::sessions::cancel),
        link_approve_start: Some(crate::access::approve),
        link_wait_start: Some(crate::access::wait),
        link_confirm_start: Some(crate::access::confirm),
        access_grant_start: Some(crate::access::grant),
        access_revoke_start: Some(crate::access::revoke),
        release: Some(release),
        run_start: Some(run_start),
        spawn: Some(crate::child::spawn),
        child_info: Some(crate::child::info),
        child_output: Some(crate::child::output),
        read_start: Some(crate::child::read),
        write_start: Some(crate::child::write),
        stdin_close_start: Some(crate::child::stdin_close),
        pty_resize: Some(crate::child::resize),
        root_wait_start: Some(crate::tree::wait),
        tree_stop_start: Some(crate::tree::stop),
        tree_read_start: Some(crate::tree::read),
        control_members_start: Some(crate::tree::members),
        stop_selected_start: Some(crate::tree::selected),
        freeze_member_start: Some(crate::tree::freeze),
        pipeline_start: Some(crate::pipeline::start),
        request_cancel_start: Some(crate::requests::cancel),
        state_read_start: Some(crate::state::read),
        output_open_start: Some(crate::child::open),
        terminal_start: Some(crate::terminal::launch),
        control_take_start: Some(crate::terminal::take),
        control_transfer_start: Some(crate::terminal::transfer),
        attention_start: Some(crate::terminal::notice),
        service_up_start: Some(crate::services::up),
        service_stop_start: Some(crate::services::stop),
    }
}

pub(crate) fn direct_error(error: *mut u64, reply: Reply) -> Call<()> {
    let handle = queue::store(reply)?;
    // SAFETY: each caller checks the output pointer before resolving a domain error.
    unsafe { error.write(handle) };
    Err(c::STATUS_DOMAIN_ERROR)
}

pub(crate) fn initialize(out: *mut u64, error: *mut u64) -> Call<()> {
    region(out, 1)?;
    region(error, 1)?;
    if out == error {
        return Err(c::STATUS_INVALID_ARGUMENT);
    }
    // SAFETY: the caller supplies two writable, separate scalar outputs for this call.
    unsafe {
        out.write(0);
        error.write(0);
    }
    Ok(())
}

pub(crate) fn start<F: Future<Output = Reply> + Send + 'static>(
    context: u64,
    correlation: u64,
    operation: *mut u64,
    prepare: impl FnOnce(hugr_fabric::CancellationToken) -> F,
) -> Call<()> {
    let id = queue::submit(context, correlation, prepare)?;
    // SAFETY: all entrypoints initialize the operation output before calling start.
    unsafe {
        operation.write(id);
    }
    Ok(())
}

unsafe extern "C" fn context_open(options: *const c::ContextOptions, out: *mut u64, error: *mut u64) -> u32 {
    guard(|| {
        initialize(out, error)?;
        // SAFETY: nested option buffers are borrowed under the context_open contract.
        let inputs = unsafe { Inputs::new() };
        if let Some((path, fallback)) = inputs.supervisor(options)? {
            let configured = if fallback {
                binding::supervisor_default(path)
            } else {
                binding::supervisor(path)
            };
            if let Err(cause) = configured {
                return direct_error(error, Reply::from_error(cause));
            }
        }
        let context = queue::open()?;
        // SAFETY: initialize checked the writable Context slot.
        unsafe {
            out.write(context);
        }
        Ok(())
    })
}

unsafe extern "C" fn context_close(context: u64) -> u32 {
    guard(|| queue::close(context, false))
}

unsafe extern "C" fn wait(context: u64) -> u32 {
    guard(|| queue::wait(context))
}

unsafe extern "C" fn take(
    context: u64,
    items: *mut c::Completion,
    capacity: usize,
    budget: usize,
    count: *mut usize,
    required: *mut usize,
) -> u32 {
    guard(|| {
        region(count, 1)?;
        region(required, 1)?;
        region(items, capacity)?;
        if count == required || capacity == 0 {
            return Err(c::STATUS_INVALID_ARGUMENT);
        }
        let mut index = 0;
        let bytes = queue::take(context, capacity, budget, |item| {
            // SAFETY: the ABI caller supplies capacity consecutive writable records.
            // queue::take invokes this closure at most capacity times.
            unsafe {
                items.add(index).write(item);
            }
            index += 1;
        })?;
        // SAFETY: both scalar outputs are valid for this call and separate from the batch.
        unsafe {
            count.write(index);
            required.write(bytes);
        }
        Ok(())
    })
}

unsafe extern "C" fn operation_cancel(context: u64, operation: u64) -> u32 {
    guard(|| queue::cancel(context, operation))
}

unsafe extern "C" fn result_view(result: u64, view: *mut c::ResultView) -> u32 {
    guard(|| {
        region(view.cast::<u32>(), 1)?;
        // SAFETY: the capacity field alone is initialized by the caller.
        if unsafe { view.cast::<u32>().read() } < size_of::<c::ResultView>() as u32 {
            return Err(c::STATUS_INSUFFICIENT_SPACE);
        }
        region(view, 1)?;
        let result = queue::view(result)?;
        // SAFETY: the full output fits. The caller must retain result during all reads.
        unsafe {
            view.write(result);
        }
        Ok(())
    })
}

unsafe extern "C" fn release(id: u64) -> u32 {
    guard(|| queue::release(id))
}

unsafe extern "C" fn run_start(
    context: u64,
    correlation: u64,
    request: *const c::RunRequest,
    operation: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(operation, error)?;
        // SAFETY: run_start borrows all nested request regions until this call returns.
        let inputs = unsafe { Inputs::new() };
        let request = inputs.prefix(request)?;
        if request.flags & c::RUN_MANAGED != 0 {
            return crate::requests::run(context, correlation, operation, &inputs, request);
        }
        let mut command = inputs.run(request)?;
        let op = queue::submit(context, correlation, |token| async move {
            if token.is_cancelled() {
                return Reply::failure(c::ERROR_ABORTED, "Cancelled before launch.".into());
            }
            command.cancel_on(token);
            match private::run(&command).await {
                Ok(output) => Reply::run(output),
                Err(error) => Reply::from_error(error),
            }
        })?;
        // SAFETY: the operation output was checked and initialized above.
        unsafe {
            operation.write(op);
        }
        Ok(())
    })
}
