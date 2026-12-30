//! Direct private-child custody and a single cursor per child.

use crate::{
    Call,
    entries::{direct_error, initialize, start},
    guard,
    input::{Inputs, region},
    queue, raw as c,
    reply::Reply,
};
use fabric_runtime::execution::private::{self, PrivateChild};
use hugr_fabric::{CancellationToken, Data, Stdin};
use std::sync::{Arc, Mutex};
use tokio::sync::{Mutex as AsyncMutex, oneshot};

const INVALID: u32 = c::STATUS_INVALID_ARGUMENT;
mod managed;
use managed::ManagedReader;
pub(crate) use managed::open;

pub(crate) struct Live {
    pub(crate) context: u64,
    pub(crate) child: PrivateChild,
    pub(crate) cancel: CancellationToken,
    tree_id: String,
    binary: bool,
    tail: Mutex<Option<oneshot::Receiver<()>>>,
}

enum Reader {
    Managed(Box<ManagedReader>),
    Chunks(hugr_fabric::Output),
    Lines(hugr_fabric::Lines),
}

pub(crate) struct Cursor {
    pub(crate) context: u64,
    pub(crate) closed: CancellationToken,
    reader: Arc<AsyncMutex<Reader>>,
}

pub(crate) unsafe extern "C" fn spawn(
    context: u64,
    options: *const c::SpawnOptions,
    out: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(out, error)?;
        // SAFETY: spawn borrows the options and all nested buffers until return.
        let inputs = unsafe { Inputs::new() };
        let spec = inputs.prefix(options)?;
        if spec.flags & !(c::SPAWN_PIPE_STDIN | c::SPAWN_BACKPRESSURE) != 0 {
            return Err(INVALID);
        }
        let launch = inputs.prefix(spec.command)?;
        let mut command = inputs.command(launch)?;
        let terminal = !launch.pty.is_null();
        if !terminal && spec.flags & c::SPAWN_PIPE_STDIN != 0 {
            command.stdin(Stdin::Pipe);
        }
        let cancel = queue::shutdown(context)?;
        command
            .cancel_on(cancel.clone())
            .backpressure(spec.flags & c::SPAWN_BACKPRESSURE != 0);
        let child = match private::spawn(&command, terminal) {
            Ok(child) => child,
            Err(cause) => return direct_error(error, Reply::from_error(cause)),
        };
        let tree_id = child.tree_id();
        let id = queue::insert_child(Live {
            context,
            child,
            cancel,
            tree_id,
            binary: launch.flags & c::COMMAND_BINARY_OUTPUT != 0,
            tail: Mutex::default(),
        })?;
        // SAFETY: initialize validated the scalar output.
        unsafe {
            out.write(id);
        }
        Ok(())
    })
}

pub(crate) unsafe extern "C" fn info(id: u64, out: *mut c::ChildInfo) -> u32 {
    guard(|| {
        region(out.cast::<u32>(), 1)?;
        // SAFETY: the client initialized the capacity before the call.
        if unsafe { out.cast::<u32>().read() } < size_of::<c::ChildInfo>() as u32 {
            return Err(c::STATUS_INSUFFICIENT_SPACE);
        }
        region(out, 1)?;
        let live = queue::child(id, None)?;
        let dropped = live.child.dropped_bytes();
        let value = c::ChildInfo {
            struct_size: size_of::<c::ChildInfo>() as u32,
            pid: live.child.pid(),
            mode: match &live.child {
                PrivateChild::Terminal(_) => c::CHILD_MODE_PTY,
                PrivateChild::Pipe(_) => c::CHILD_MODE_PIPE,
            },
            format: if live.binary { c::FORMAT_BYTES } else { c::FORMAT_UTF8 },
            tree_id: c::Bytes {
                data: live.tree_id.as_ptr(),
                len: live.tree_id.len(),
            },
            dropped_stdout: dropped.stdout,
            dropped_stderr: dropped.stderr,
        };
        // SAFETY: the full record fits and tree_id lives until release of this Child.
        unsafe {
            out.write(value);
        }
        Ok(())
    })
}

pub(crate) unsafe extern "C" fn output(
    id: u64,
    options: *const c::OutputOptions,
    out: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(out, error)?;
        let live = queue::child(id, None)?;
        let closed = queue::shutdown(live.context)?;
        // SAFETY: the optional output options prefix remains readable for this call.
        let inputs = unsafe { Inputs::new() };
        let view = if options.is_null() {
            c::VIEW_CHUNKS
        } else {
            inputs.prefix(options)?.view
        };
        let reader = match view {
            c::VIEW_CHUNKS => live.child.output().map(Reader::Chunks),
            c::VIEW_LINES => live.child.lines().map(Reader::Lines),
            _ => return Err(INVALID),
        };
        let reader = match reader {
            Ok(r) => r,
            Err(cause) => return direct_error(error, Reply::from_error(cause)),
        };
        let cursor = queue::insert_cursor(Cursor {
            context: live.context,
            closed,
            reader: Arc::new(AsyncMutex::new(reader)),
        })?;
        // SAFETY: initialize checked the separate cursor output.
        unsafe {
            out.write(cursor);
        }
        Ok(())
    })
}

async fn next(reader: &mut Reader) -> Reply {
    match reader {
        Reader::Managed(owned) => owned.next().await,
        Reader::Chunks(chunks) => match chunks.next().await {
            None => Reply::empty(c::KIND_END),
            Some(Ok(chunk)) => Reply::chunk(chunk.stream, chunk.data, chunk.lost_before, None),
            Some(Err(e)) => Reply::from_error(e),
        },
        Reader::Lines(lines) => match lines.next().await {
            None => Reply::empty(c::KIND_END),
            Some(Ok(line)) => Reply::chunk(
                line.stream,
                Data::Text(line.text),
                line.lost_before,
                Some(line.continues),
            ),
            Some(Err(e)) => Reply::from_error(e),
        },
    }
}

pub(crate) unsafe extern "C" fn read(
    context: u64,
    tag: u64,
    cursor: u64,
    options: *const c::ReadOptions,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        if !options.is_null() {
            // SAFETY: caller provides the read options prefix if present.
            unsafe { Inputs::new() }.prefix(options)?;
        }
        let cursor = queue::cursor(cursor, context)?;
        let mut reader = cursor.reader.clone().try_lock_owned().map_err(|_| c::STATUS_BUSY)?;
        start(context, tag, op, |cancel| async move {
            cancel
                .run_until_cancelled(cursor.closed.run_until_cancelled(next(&mut reader)))
                .await
                .flatten()
                .unwrap_or_else(|| Reply::failure(c::ERROR_ABORTED, "Read cancelled.".into()))
        })
    })
}

fn send(context: u64, tag: u64, child: u64, data: Option<Vec<u8>>, op: *mut u64) -> Call<()> {
    let live = queue::child(child, Some(context))?;
    if data.is_none() && matches!(live.child, PrivateChild::Terminal(_)) {
        return Err(INVALID);
    }
    let mut tail = live.tail.lock().map_err(|_| c::STATUS_BRIDGE_FAILURE)?;
    let (done, completion) = oneshot::channel();
    let writer = live.clone();
    start(context, tag, op, |_| {
        let prior = tail.replace(completion);
        async move {
            if let Some(previous) = prior {
                let _ = previous.await;
            }
            let outcome = if let Some(bytes) = data {
                writer.child.write(bytes).await.map(|_| c::KIND_WRITE_RECEIPT)
            } else if let PrivateChild::Pipe(pipe) = &writer.child {
                pipe.close_stdin().await.map(|_| c::KIND_NONE)
            } else {
                return Reply::failure(c::ERROR_INVALID_ARGUMENT, "Terminal has no separate stdin.".into());
            };
            let _ = done.send(());
            outcome.map_or_else(Reply::from_error, Reply::empty)
        }
    })
}

pub(crate) unsafe extern "C" fn write(
    context: u64,
    tag: u64,
    target: *const c::InputTarget,
    data: *const c::Bytes,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        // SAFETY: the client borrows the target and byte buffer until write_start returns.
        let inputs = unsafe { Inputs::new() };
        let target = inputs.prefix(target)?;
        if target.kind == c::INPUT_TARGET_CONTROLLED_TERMINAL && target.child == 0 {
            let bytes = inputs.bytes(inputs.fixed(data)?)?.to_vec();
            return crate::terminal::write(context, tag, op, &inputs, target.controlled, bytes);
        }
        if target.kind != c::INPUT_TARGET_PRIVATE_CHILD || !target.controlled.is_null() {
            return Err(INVALID);
        }
        let bytes = inputs.bytes(inputs.fixed(data)?)?.to_vec();
        send(context, tag, target.child, Some(bytes), op)
    })
}

pub(crate) unsafe extern "C" fn stdin_close(context: u64, tag: u64, child: u64, op: *mut u64, error: *mut u64) -> u32 {
    guard(|| {
        initialize(op, error)?;
        send(context, tag, child, None, op)
    })
}

pub(crate) unsafe extern "C" fn resize(child: u64, cols: u16, rows: u16, error: *mut u64) -> u32 {
    guard(|| {
        region(error, 1)?;
        // SAFETY: pty_resize supplies a writable diagnostic slot.
        unsafe {
            error.write(0);
        }
        let live = queue::child(child, None)?;
        let PrivateChild::Terminal(terminal) = &live.child else {
            return Err(INVALID);
        };
        match terminal.resize(hugr_fabric::PtySize { cols, rows }) {
            Ok(()) => Ok(()),
            Err(cause) => direct_error(error, Reply::from_error(cause)),
        }
    })
}
