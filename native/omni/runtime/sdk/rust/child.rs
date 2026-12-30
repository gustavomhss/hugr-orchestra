//! Private children and terminal custody. Each child can grant one output cursor.
mod stream;
mod tree;
pub use stream::{Chunk, Cursor};
pub use tree::{Info, Member, Process, Sample};
#[cfg(all(test, feature = "workspace"))]
mod tests;

use crate::{
    Client, Error, MemoryLimit, bytes,
    driver::{Context, Operation, Receipt},
    ns,
    output::{INVALID, decode, release},
    raw as c,
};
use std::{
    ptr::{from_ref, null},
    sync::Arc,
    time::Duration,
};

/// The initial mode of the private child.
#[derive(Clone, Copy, Debug, Default)]
pub enum Mode {
    /// Stdin is closed.
    #[default]
    Closed,
    /// Keep stdin open until close_stdin.
    Pipe,
    /// Create a terminal with the supplied initial dimensions.
    Terminal {
        /// Columns, greater than zero.
        cols: u16,
        /// Rows, greater than zero.
        rows: u16,
    },
}

/// Private spawn settings.
#[derive(Default)]
pub struct SpawnOptions<'a> {
    /// Defaults to closed stdin and independent output pipes.
    pub mode: Mode,
    /// Working directory.
    pub cwd: Option<&'a str>,
    /// Preserve bytes in chunk mode.
    pub binary: bool,
    /// Combine pipe stderr into stdout.
    pub merge_stderr: bool,
    /// Apply output backpressure to the producer.
    pub backpressure: bool,
    /// Request an isolated supervisor for selective member actions.
    pub member_isolation: bool,
    /// Root execution deadline.
    pub timeout: Option<Duration>,
    /// Shutdown interval.
    pub grace: Option<Duration>,
    /// Resident memory monitor across this child tree.
    pub max_rss_bytes: Option<u64>,
}

/// Root status, distinct from a receipt for the whole tree.
#[derive(Debug)]
pub struct Exit {
    /// Native exit code.
    pub code: Option<u32>,
    /// Native terminating signal.
    pub signal: Option<String>,
    /// ABI exit reason.
    pub reason: u32,
    /// Sample that caused a monitored stop.
    pub memory_limit: Option<MemoryLimit>,
}

impl Exit {
    /// Success requires a normal exit with a zero code.
    pub fn success(&self) -> bool {
        self.reason == c::EXIT_REASON_EXIT && self.code == Some(0)
    }
}

pub(crate) fn exit(receipt: &Receipt, p: *const c::ExitView) -> Result<Exit, Error> {
    let value = receipt.read(p)?;
    let (code, signal) = match value.native_kind {
        c::NATIVE_KIND_EXIT_CODE => (Some(value.exit_code), None),
        c::NATIVE_KIND_SIGNAL => (None, Some(receipt.text(value.signal)?)),
        _ => return Err(INVALID),
    };
    let memory_limit = if value.memory_limit.is_null() {
        None
    } else {
        let m = receipt.read(value.memory_limit)?;
        Some(MemoryLimit {
            tree_id: receipt.text(m.tree_id)?,
            rss_bytes: m.rss_bytes,
            limit_bytes: m.limit_bytes,
            sampled_at_ms: m.sampled_at_ms,
        })
    };
    Ok(Exit {
        code,
        signal,
        reason: value.reason,
        memory_limit,
    })
}

fn direct(ctx: &Context, status: u32, diagnostic: u64) -> Result<(), Error> {
    if diagnostic != 0 {
        return Err(decode(ctx.api, diagnostic, None).err().unwrap_or(INVALID));
    }
    if status == c::STATUS_OK {
        Ok(())
    } else {
        Err(Error::Status(status))
    }
}

async fn completion(operation: Operation, kind: u32) -> Result<(), Error> {
    let receipt = operation.await?;
    if receipt.item.kind == kind && receipt.item.code == 0 && receipt.item.result == 0 {
        return Ok(());
    }
    receipt.checked(kind).map(|_| ())
}

/// One owning handle. Dropping it releases the child and requests private cleanup.
pub struct Child {
    context: Arc<Context>,
    id: u64,
}

impl Drop for Child {
    fn drop(&mut self) {
        release(self.context.api, self.id);
    }
}

impl Client {
    /// Open a private pipe or terminal by one bounded submission. All strings
    /// are copied before returning. No process or signal hook is installed by this SDK.
    pub fn spawn(&self, program: &str, args: &[&str], options: SpawnOptions<'_>) -> Result<Child, Error> {
        let spawn = self.0.api.spawn.ok_or(INVALID)?;
        let terminal = match options.mode {
            Mode::Terminal { cols, rows } => Some(c::PtySize { cols, rows }),
            _ => None,
        };
        let mut flags = 0;
        if options.member_isolation {
            flags |= c::COMMAND_MEMBER_ISOLATION;
        }
        if options.binary {
            flags |= c::COMMAND_BINARY_OUTPUT;
        }
        if options.merge_stderr {
            flags |= c::COMMAND_MERGE_STDERR;
        }
        if options.timeout.is_some() {
            flags |= c::COMMAND_HAS_TIMEOUT;
        }
        if options.grace.is_some() {
            flags |= c::COMMAND_HAS_GRACE;
        }
        if options.max_rss_bytes.is_some() {
            flags |= c::COMMAND_HAS_MAX_RSS;
        }
        let arguments: Vec<_> = args.iter().map(|a| bytes(a.as_bytes())).collect();
        let cwd = options.cwd.map(|s| bytes(s.as_bytes()));
        let command = c::CommandSpec {
            struct_size: size_of::<c::CommandSpec>() as u32,
            flags,
            program: bytes(program.as_bytes()),
            args: arguments.as_ptr(),
            arg_count: arguments.len(),
            cwd: cwd.as_ref().map_or(null(), from_ref),
            environment: null(),
            windows_verbatim_args: null(),
            pty: terminal.as_ref().map_or(null(), from_ref),
            timeout_ns: ns(options.timeout)?,
            grace_ns: ns(options.grace)?,
            max_rss_bytes: options.max_rss_bytes.unwrap_or_default(),
        };
        let mut flags = 0;
        if matches!(options.mode, Mode::Pipe) {
            flags |= c::SPAWN_PIPE_STDIN;
        }
        if options.backpressure {
            flags |= c::SPAWN_BACKPRESSURE;
        }
        let spec = c::SpawnOptions {
            struct_size: size_of::<c::SpawnOptions>() as u32,
            flags,
            command: &command,
        };
        let (mut id, mut diagnostic) = (0, 0);
        // SAFETY: both handles are writable and the complete command remains borrowed through return.
        let status = unsafe { spawn(self.0.id, &spec, &mut id, &mut diagnostic) };
        direct(&self.0, status, diagnostic)?;
        if id == 0 {
            return Err(INVALID);
        }
        Ok(Child {
            context: self.0.clone(),
            id,
        })
    }
}

impl Child {
    /// Wait for the root. The child can still have live descendants.
    pub async fn wait(&self) -> Result<Exit, Error> {
        let wait = self.context.api.root_wait_start.ok_or(INVALID)?;
        let receipt = self
            .context
            .submit(|tag, op, err| {
                // SAFETY: child and context have one producer. Outputs are owned by submit.
                unsafe { wait(self.context.id, tag, self.id, op, err) }
            })?
            .await?;
        exit(&receipt, receipt.checked(c::KIND_EXIT)?.value.cast())
    }

    /// Stop the complete private tree, with an optional single shutdown interval.
    pub async fn stop(&self, grace: Option<Duration>) -> Result<Exit, Error> {
        let receipt = self.shutdown(grace, false)?.await?;
        exit(&receipt, receipt.checked(c::KIND_EXIT)?.value.cast())
    }

    /// Request cancellation of this private tree and await the resulting root status.
    pub async fn cancel(&self) -> Result<Exit, Error> {
        let receipt = self.shutdown(None, true)?.await?;
        exit(&receipt, receipt.checked(c::KIND_EXIT)?.value.cast())
    }

    fn shutdown(&self, grace: Option<Duration>, cancel: bool) -> Result<Operation, Error> {
        let stop = self.context.api.tree_stop_start.ok_or(INVALID)?;
        let target = c::TreeTarget {
            struct_size: size_of::<c::TreeTarget>() as u32,
            kind: c::TREE_TARGET_PRIVATE_CHILD,
            child: self.id,
            managed: null(),
        };
        let flags = if cancel {
            c::STOP_CANCEL_PRIVATE
        } else if grace.is_some() {
            c::STOP_HAS_GRACE
        } else {
            0
        };
        let options = c::StopOptions {
            struct_size: size_of::<c::StopOptions>() as u32,
            flags,
            grace_ns: ns(grace)?,
        };
        self.context.submit(|tag, op, err| {
            // SAFETY: both structures are valid until the producer has copied the submission.
            unsafe { stop(self.context.id, tag, &target, &options, op, err) }
        })
    }

    /// Write a binary block to the terminal or pipe.
    pub async fn write(&self, data: &[u8]) -> Result<(), Error> {
        let operation = {
            let write = self.context.api.write_start.ok_or(INVALID)?;
            let target = c::InputTarget {
                struct_size: size_of::<c::InputTarget>() as u32,
                kind: c::INPUT_TARGET_PRIVATE_CHILD,
                child: self.id,
                controlled: null(),
            };
            let input = bytes(data);
            self.context.submit(|tag, op, err| {
                // SAFETY: the write call copies the input before this borrow expires.
                unsafe { write(self.context.id, tag, &target, &input, op, err) }
            })?
        };
        completion(operation, c::KIND_WRITE_RECEIPT).await
    }

    /// Close the private pipe after the preceding writes.
    pub async fn close_stdin(&self) -> Result<(), Error> {
        let close = self.context.api.stdin_close_start.ok_or(INVALID)?;
        let operation = self.context.submit(|tag, op, err| {
            // SAFETY: this child belongs to the context and outputs are initialized by the producer.
            unsafe { close(self.context.id, tag, self.id, op, err) }
        })?;
        completion(operation, c::KIND_NONE).await
    }

    /// Set the dimensions of a live terminal.
    pub fn resize(&self, cols: u16, rows: u16) -> Result<(), Error> {
        let resize = self.context.api.pty_resize.ok_or(INVALID)?;
        let mut diagnostic = 0;
        // SAFETY: the live child is borrowed and diagnostic points to a writable scalar.
        let status = unsafe { resize(self.id, cols, rows, &mut diagnostic) };
        direct(&self.context, status, diagnostic)
    }
}
