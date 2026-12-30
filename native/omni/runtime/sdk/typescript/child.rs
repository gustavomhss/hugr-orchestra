//! Private children and their single-consumer cursors.
use super::{
    Runtime, c,
    command::{Options, Program, Storage, bytes, ns, ptr},
    handle::{Resource, direct},
    incompatible,
    result::Answer,
};
use napi::{
    Env, Result,
    bindgen_prelude::{Buffer, Object},
};
use napi_derive::napi;
use std::ptr::null;

#[napi(object, object_to_js = false)]
pub struct Spawn {
    pub program: Program,
    pub options: Options,
    pub size: Option<Vec<u16>>,
    pub binary: bool,
    pub pipe_stdin: bool,
    pub backpressure: bool,
}

#[napi]
impl Runtime {
    /// Open a private child using the bounded Core creation path.
    #[napi]
    pub fn spawn(&self, config: Spawn) -> Result<Answer> {
        let api = self.inner.api;
        let spawn = api.spawn.ok_or_else(incompatible)?;
        let data = Storage::new(&config.program);
        let mut command = data.spec(&config.program, Some(&config.options))?;
        if !config.binary {
            command.flags &= !c::COMMAND_BINARY_OUTPUT;
        }
        let size = match config.size.as_deref() {
            Some([cols, rows]) => Some(c::PtySize {
                cols: *cols,
                rows: *rows,
            }),
            None => None,
            _ => return Err(napi::Error::from_reason("Invalid PTY size")),
        };
        command.pty = ptr(&size);
        let mut flags = 0;
        if config.pipe_stdin {
            flags |= c::SPAWN_PIPE_STDIN;
        }
        if config.backpressure {
            flags |= c::SPAWN_BACKPRESSURE;
        }
        let options = c::SpawnOptions {
            struct_size: size_of::<c::SpawnOptions>() as u32,
            flags,
            command: &command,
        };
        let (mut child, mut error) = (0, 0);
        // SAFETY: storage, config and options remain alive until this bounded call returns.
        let status = unsafe { spawn(self.inner.id, &options, &mut child, &mut error) };
        direct(api, status, child, error)
    }

    /// Claim the one output consumer.
    #[napi]
    pub fn cursor(&self, child: &Resource, lines: bool) -> Result<Answer> {
        let api = self.inner.api;
        let output = api.child_output.ok_or_else(incompatible)?;
        let options = c::OutputOptions {
            struct_size: size_of::<c::OutputOptions>() as u32,
            view: if lines { c::VIEW_LINES } else { c::VIEW_CHUNKS },
        };
        let (mut cursor, mut error) = (0, 0);
        // SAFETY: the live resource owns the child and both outputs are writable.
        let status = unsafe { output(child.id, &options, &mut cursor, &mut error) };
        direct(api, status, cursor, error)
    }

    /// Resize a PTY synchronously through the direct ABI entry.
    #[napi]
    pub fn resize(&self, child: &Resource, cols: u16, rows: u16) -> Result<Answer> {
        let api = self.inner.api;
        let resize = api.pty_resize.ok_or_else(incompatible)?;
        let mut error = 0;
        // SAFETY: child remains borrowed through return and the scalar output is writable.
        let status = unsafe { resize(child.id, cols, rows, &mut error) };
        direct(api, status, 0, error)
    }

    /// Input bytes are borrowed for the synchronous submission only.
    #[napi]
    pub fn write<'a>(&self, env: &'a Env, tag: u32, child: &Resource, data: Buffer) -> Result<Object<'a>> {
        let send = self.inner.api.write_start.ok_or_else(incompatible)?;
        let target = c::InputTarget {
            struct_size: size_of::<c::InputTarget>() as u32,
            kind: c::INPUT_TARGET_PRIVATE_CHILD,
            child: child.id,
            controlled: null(),
        };
        let input = bytes(&data);
        // SAFETY: the call copies the input before returning. target and handle stay live.
        self.submit(env, tag, |id, key, op, error| unsafe {
            send(id, key, &target, &input, op, error)
        })
    }

    /// Await an independent completion with the same context waiter.
    #[napi]
    pub fn child_call<'a>(
        &self,
        env: &'a Env,
        tag: u32,
        handle: &Resource,
        action: String,
        grace: Option<u32>,
    ) -> Result<Object<'a>> {
        let api = self.inner.api;
        match action.as_str() {
            "wait" | "closeStdin" => {
                let call = if action == "wait" {
                    api.root_wait_start
                } else {
                    api.stdin_close_start
                }
                .ok_or_else(incompatible)?;
                // SAFETY: the handle belongs to the producer and submit supplies two writable outputs.
                self.submit(env, tag, |id, key, op, error| unsafe {
                    call(id, key, handle.id, op, error)
                })
            }
            "stop" | "cancel" => {
                let stop = api.tree_stop_start.ok_or_else(incompatible)?;
                let target = c::TreeTarget {
                    struct_size: size_of::<c::TreeTarget>() as u32,
                    kind: c::TREE_TARGET_PRIVATE_CHILD,
                    child: handle.id,
                    managed: null(),
                };
                let flags = if action == "cancel" {
                    c::STOP_CANCEL_PRIVATE
                } else if grace.is_some() {
                    c::STOP_HAS_GRACE
                } else {
                    0
                };
                let options = c::StopOptions {
                    struct_size: size_of::<c::StopOptions>() as u32,
                    flags,
                    grace_ns: ns(grace),
                };
                // SAFETY: the target and options are borrowed only until submission returns.
                self.submit(env, tag, |id, key, op, error| unsafe {
                    stop(id, key, &target, &options, op, error)
                })
            }
            "read" => {
                let read = api.read_start.ok_or_else(incompatible)?;
                // SAFETY: default read options and a cursor owned by this producer.
                self.submit(env, tag, |id, key, op, error| unsafe {
                    read(id, key, handle.id, null(), op, error)
                })
            }
            _ => Err(incompatible()),
        }
    }
}
