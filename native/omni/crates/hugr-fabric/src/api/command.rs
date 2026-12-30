//! `Command`: the builder behind `run()` and `spawn()` (contract §1, §3, §11).

use std::ffi::{OsStr, OsString};
use std::path::Path;
use std::time::Duration;

use tokio_util::sync::CancellationToken;

use crate::error::Error;
use crate::io::Output;
use crate::process::{self, Options, PipeChild, PtyChild, RunHandle};
use crate::spawn::{Mode, Request};
use crate::types::{PtySize, RunOutput, Stdin};

/// A process to run: program, arguments and options. Nothing is checked until `run()` or `spawn()`,
/// which validate everything before any process exists.
///
/// ```no_run
/// # async fn demo() -> Result<(), hugr_fabric::Error> {
/// let out = hugr_fabric::Command::new("npm").args(["test"]).cwd("app").run().await?;
/// assert!(out.exit.success());
/// # Ok(())
/// # }
/// ```
#[derive(Debug, Clone)]
pub struct Command {
    req: Request,
    opts: Options,
    pty: Option<PtySize>,
}

impl Command {
    /// A command for `program`: a bare name is looked up on the child's final `PATH` (plus `PATHEXT` on
    /// Windows); a path with a separator resolves against `cwd`. No shell is ever involved.
    pub fn new(program: impl AsRef<OsStr>) -> Command {
        Command {
            req: Request::new(program.as_ref().to_os_string()),
            opts: Options::default(),
            pty: None,
        }
    }

    /// Request a Linux isolated member through the provisioned root supervisor.
    /// Fails closed when unavailable; PTYs are unsupported.
    pub fn member_isolation(&mut self, enabled: bool) -> &mut Self {
        self.req.member_isolation = enabled;
        self
    }

    /// Appends one argument, passed literally.
    pub fn arg(&mut self, arg: impl AsRef<OsStr>) -> &mut Self {
        self.req.args.push(arg.as_ref().to_os_string());
        self
    }

    /// Appends arguments, passed literally.
    pub fn args<I, S>(&mut self, args: I) -> &mut Self
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        self.req
            .args
            .extend(args.into_iter().map(|a| a.as_ref().to_os_string()));
        self
    }

    /// Windows only (amendment WP8b): the exact command line after the program, for a program that parses its own
    /// command line (e.g. `cmd.exe` with `/d /s /c "..."`). The child's command line is `argv[0]` in quotes, a space
    /// and `tail`, unchanged: no quoting, no escaping, and the library still adds no shell. It fails with
    /// `InvalidArgument` on other systems, together with `arg`/`args`, with a NUL, or when the program resolves to a
    /// `.cmd`/`.bat` (name `cmd.exe` yourself).
    pub fn windows_verbatim_args(&mut self, tail: impl AsRef<OsStr>) -> &mut Self {
        self.req.verbatim = Some(tail.as_ref().to_os_string());
        self
    }

    /// Working directory of the child (default: the host's). A relative path resolves against the host's.
    pub fn cwd(&mut self, dir: impl AsRef<Path>) -> &mut Self {
        self.req.cwd = Some(dir.as_ref().to_path_buf());
        self
    }

    /// Sets an environment variable, merged over the inherited environment.
    pub fn env(&mut self, key: impl AsRef<OsStr>, value: impl AsRef<OsStr>) -> &mut Self {
        self.req
            .env
            .push((key.as_ref().to_os_string(), Some(value.as_ref().to_os_string())));
        self
    }

    /// Removes an environment variable from what the child gets.
    pub fn env_remove(&mut self, key: impl AsRef<OsStr>) -> &mut Self {
        self.req.env.push((key.as_ref().to_os_string(), None::<OsString>));
        self
    }

    /// `false` starts from an empty environment: only what `env` set (plus the variables Windows requires).
    pub fn inherit_env(&mut self, yes: bool) -> &mut Self {
        self.req.inherit_env = yes;
        self
    }

    /// Deadline for the whole run; on expiry the tree is stopped and the reason is `Timeout`.
    pub fn timeout(&mut self, timeout: Duration) -> &mut Self {
        self.req.timeout = Some(timeout);
        self
    }

    /// Memory cap for the whole tree: its resident set (RSS, summed over every live process of the tree) is sampled
    /// every 250 ms, and above `bytes` the tree is killed at once and the reason is `MemoryExceeded`. No cap by default;
    /// a cap of 0 kills the tree at the first sample.
    pub fn max_rss_bytes(&mut self, bytes: u64) -> &mut Self {
        self.req.max_rss_bytes = Some(bytes);
        self
    }

    /// How long the tree gets to wind down when stopped (default 2 s; contract §5).
    pub fn grace(&mut self, grace: Duration) -> &mut Self {
        self.req.grace = grace;
        self
    }

    /// Cancels the run when `token` is cancelled: the tree is stopped and the reason is `Aborted`.
    pub fn cancel_on(&mut self, token: CancellationToken) -> &mut Self {
        self.opts.cancel = Some(token);
        self
    }

    /// `true` (default): output as UTF-8 text (`Data::Text`); `false`: raw bytes (`Data::Bytes`), lossless.
    pub fn text(&mut self, yes: bool) -> &mut Self {
        self.opts.text = yes;
        self
    }

    /// Sends stderr into the stdout pipe at the OS level: one chronological stream (pipe mode).
    pub fn merge_stderr(&mut self, yes: bool) -> &mut Self {
        self.req.merge_stderr = yes;
        self
    }

    /// stdin of a spawned pipe child (default `Stdin::Closed`).
    pub fn stdin(&mut self, stdin: Stdin) -> &mut Self {
        self.req.stdin = stdin;
        self
    }

    /// `run()` only: written to stdin, which is then closed (pipe mode).
    pub fn input(&mut self, data: impl Into<Vec<u8>>) -> &mut Self {
        self.opts.input = Some(data.into());
        self
    }

    /// `run()` only: per-stream limit (default 16 MiB); above it `run()` fails with `OutputLimit`.
    pub fn max_output_bytes(&mut self, bytes: usize) -> &mut Self {
        self.opts.max_output_bytes = bytes;
        self
    }

    /// `spawn()` with pipes only (default `false`): while a consumer is attached and a stream has 16 MiB waiting
    /// for it, the library stops reading that stream instead of dropping, so the pipe fills and the child blocks
    /// on its writes; nothing is ever lost and no `lost_before` appears. With no consumer attached the usual
    /// budget applies. `wait()` and `stop()` never depend on the consumer: `stop()` still ends the tree, and
    /// detaching or stopping lets the output go. Ignored by `run()` and by terminals.
    pub fn backpressure(&mut self, yes: bool) -> &mut Self {
        self.opts.backpressure = yes;
        self
    }

    /// Runs inside a terminal of `size`: used by `run()` and `spawn_pty()`.
    pub fn pty(&mut self, size: PtySize) -> &mut Self {
        self.pty = Some(size);
        self
    }

    /// Starts the process with pipes. Fails with `InvalidArgument` if `pty()` was set (use `spawn_pty()`).
    pub fn spawn(&self) -> Result<PipeChild, Error> {
        process::spawn_pipe(&self.request(self.pty), &self.opts, None)
    }

    /// Starts a pipe child and reserves its sole binary output consumer with backpressure before either reader
    /// starts. The returned output is already claimed; `output()` and `lines()` cannot claim it again.
    /// Selects binary data and backpressure regardless of `text()` and `backpressure()` builder values.
    /// As with `spawn()`, a terminal is refused before a process starts. Detaching, stopping and ending the
    /// tree still release backpressure under the usual output rules.
    pub fn spawn_with_output(&self) -> Result<(PipeChild, Output), Error> {
        process::spawn_pipe_with_output(&self.request(self.pty), &self.opts)
    }

    /// Starts the process inside a terminal (the `pty()` size, or 80 x 24).
    pub fn spawn_pty(&self) -> Result<PtyChild, Error> {
        process::spawn_pty(&self.request(Some(self.pty.unwrap_or_default())), &self.opts, None)
    }

    /// Runs to completion and returns the exit status with the complete output (contract §6).
    /// A non-zero exit is not an error.
    pub async fn run(&self) -> Result<RunOutput, Error> {
        process::run(&self.request(self.pty), &self.opts).await
    }

    /// The binding's observer sees the actual child before the run first suspends.
    pub(crate) async fn run_owned(&self, on_spawn: impl FnOnce(RunHandle) + Send) -> Result<RunOutput, Error> {
        process::run_owned(&self.request(self.pty), &self.opts, on_spawn).await
    }

    pub(crate) fn stage_options(&self) -> Result<bool, Error> {
        crate::spawn::check_request(&self.req)?;
        Ok(self.pty.is_none()
            && !self.req.merge_stderr
            && self.req.timeout.is_none()
            && self.req.grace == crate::spawn::DEFAULT_GRACE
            && self.req.stdin == Stdin::Closed
            && self.opts.input.is_none()
            && !self.opts.backpressure
            && self.opts.max_output_bytes == process::DEFAULT_MAX_OUTPUT)
    }

    pub(crate) fn terminal_requested(&self) -> bool {
        self.pty.is_some()
    }

    pub(crate) fn spawn_managed(
        &self,
        ports: process::StagePorts,
        observer: impl Fn(process::ManagedEvent) + Send + Sync + 'static,
    ) -> Result<process::ManagedChild, Error> {
        process::spawn_managed(ports, &self.request(self.pty), &self.opts, observer)
    }

    fn request(&self, pty: Option<PtySize>) -> Request {
        let mut req = self.req.clone();
        req.mode = match pty {
            Some(size) => Mode::Pty(size),
            None => Mode::Pipe,
        };
        req
    }
}
