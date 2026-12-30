//! Borrow every stage while still in the submission, then give ownership to WP1.
use crate::{
    Call,
    entries::{initialize, start as submit},
    guard,
    input::Inputs,
    raw as c,
    reply::Reply,
};
use fabric_runtime::execution::pipeline::{Invalid, Pipeline};
use std::time::Duration;

pub(crate) const ALLOWED: u32 = c::PIPELINE_HAS_TIMEOUT
    | c::PIPELINE_HAS_GRACE
    | c::PIPELINE_HAS_MAX_OUTPUT
    | c::PIPELINE_MANAGED
    | c::PIPELINE_BINARY_OUTPUT;
const BAD: u32 = c::STATUS_INVALID_ARGUMENT;

fn prepare(inputs: &Inputs, request: c::PipelineRequest) -> Call<Pipeline> {
    if request.stage_count == 0 || request.stage_count > u32::MAX as usize {
        return Err(BAD);
    }
    let stages = inputs.array(request.stages, request.stage_count)?;
    let mut commands = Vec::with_capacity(stages.len());
    for &stage in stages {
        let spec = inputs.prefix(stage)?;
        if !spec.pty.is_null()
            || spec.flags
                & (c::COMMAND_HAS_TIMEOUT | c::COMMAND_HAS_GRACE | c::COMMAND_BINARY_OUTPUT | c::COMMAND_MERGE_STDERR)
                != 0
        {
            return Err(BAD);
        }
        commands.push(inputs.command(spec)?);
    }
    let mut pipeline = Pipeline::new(commands);
    if !request.input.is_null() {
        pipeline.input = Some(inputs.bytes(inputs.fixed(request.input)?)?.to_vec());
    }
    if request.flags & c::PIPELINE_HAS_TIMEOUT != 0 {
        pipeline.timeout = Some(Duration::from_nanos(request.timeout_ns));
    }
    if request.flags & c::PIPELINE_HAS_GRACE != 0 {
        pipeline.grace = Duration::from_nanos(request.grace_ns);
    }
    if request.flags & c::PIPELINE_HAS_MAX_OUTPUT != 0 {
        pipeline.max_output_bytes = usize::try_from(request.max_output_bytes).map_err(|_| BAD)?;
    }
    Ok(pipeline)
}

pub(crate) unsafe extern "C" fn start(
    context: u64,
    tag: u64,
    request: *const c::PipelineRequest,
    operation: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(operation, error)?;
        // SAFETY: the caller borrows the entire request, including stage pointers, until this call returns.
        let inputs = unsafe { Inputs::new() };
        let request = inputs.prefix(request)?;
        if request.flags & !ALLOWED != 0 || (request.flags & c::PIPELINE_MANAGED == 0) != request.managed.is_null() {
            return Err(BAD);
        }
        if !request.managed.is_null() {
            return crate::requests::pipeline(context, tag, operation, &inputs, request);
        }
        let mut pipeline = prepare(&inputs, request)?;
        let binary = request.flags & c::PIPELINE_BINARY_OUTPUT != 0;
        submit(context, tag, operation, |cancel| async move {
            pipeline.cancel = cancel;
            match pipeline.run().await {
                Ok(report) => Reply::pipeline(report, binary),
                Err(Invalid::Pipe(cause) | Invalid::Command { error: cause, .. }) => Reply::from_error(cause),
                Err(Invalid::Options(i)) => {
                    Reply::failure(c::ERROR_INVALID_ARGUMENT, format!("Invalid options at stage {}", i + 1))
                }
                Err(Invalid::Positions | Invalid::Duration) => {
                    Reply::failure(c::ERROR_INVALID_ARGUMENT, "Invalid pipeline length or duration.".into())
                }
            }
        })
    })
}
