//! `Child`, `PipeChild`, `PtyChild` (contract §1, §5, §9, §10). W07.

use std::ops::Deref;
use std::sync::Arc;
use std::time::Duration;

use tokio::runtime::Handle;

use super::life::{self, Life};
use super::{Options, deadline, memory};
use crate::client::{self, HostStdio, Spawned};
use crate::error::Error;
use crate::io::{Lines, Output, Pumps, Source, Stdin};
use crate::spawn::{self, Mode, Request};
use crate::types::{DroppedBytes, Exit, MemoryLimit, ProcessInfo, PtySize, Reason};

/// A running process and its tree. What pipe and PTY children share.
///
/// Dropping it force-kills the tree at once without blocking; call `stop()` for a graceful end.
#[derive(Debug)]
pub struct Child {
    pid: u32,
    pub(super) inner: Arc<Inner>,
}

/// One child: its tree, its output and its input.
///
/// Hook for W09 (timeout, cancellation, `run`), inside `process` only: `stop_with` stops the tree with a given cause
/// and grace and ends its I/O; `life.wait()` resolves when the root exited; `pumps` is the output to collect. A task
/// that must outlive a borrow of the `Child` clones `Child::inner`; dropping the `Child` still kills the tree at once.
#[derive(Debug)]
pub(super) struct Inner {
    pub(super) life: Life,
    pub(super) pumps: Pumps,
    stdin: Option<Stdin>,
    /// The command's grace, for `stop(None)` and the deadline (`deadline::arm`).
    pub(super) grace: Duration,
}

impl Inner {
    /// Stops the whole tree for `cause` (`Killed`, `Timeout` or `Aborted`) with one deadline `grace`, then ends the
    /// output and settles stdin with `Closed`. An invalid `grace` is refused before anything happens.
    pub(super) async fn stop_with(&self, cause: Reason, grace: Duration) -> Result<Exit, Error> {
        let grace = life::grace(grace)?;
        let stopped = self.life.stop(cause, grace).await;
        if self.life.at_home() {
            self.close_ends();
        }
        stopped
    }

    pub(super) async fn stop_memory(&self, sample: Option<MemoryLimit>) -> Result<Exit, Error> {
        let stopped = self.life.stop_memory(sample).await;
        if self.life.at_home() {
            self.close_ends();
        }
        stopped
    }

    /// The tree is stopped or being killed: the output ends, and queued and later writes get `Closed`.
    fn close_ends(&self) {
        self.pumps.end();
        if let Some(stdin) = &self.stdin {
            stdin.abandon();
        }
    }
}

impl Child {
    /// The root process id.
    pub fn pid(&self) -> u32 {
        self.pid
    }

    /// Opaque host-local tree identity, stable after exit and stop; not a PID or control token.
    pub fn tree_id(&self) -> String {
        self.inner.life.tree_id()
    }

    /// Claims the single output consumer as chunks (contract §4). A second claim, or a claim after the
    /// consumer was dropped, fails with `InvalidArgument`. Dropping the `Output` detaches for good.
    pub fn output(&self) -> Result<Output, Error> {
        self.inner.pumps.output()
    }

    /// Claims the single output consumer as lines (contract §4).
    pub fn lines(&self) -> Result<Lines, Error> {
        self.inner.pumps.lines()
    }

    /// Bytes dropped so far (contract §4).
    pub fn dropped_bytes(&self) -> DroppedBytes {
        self.inner.pumps.dropped()
    }

    /// Writes to stdin or types into the terminal; resolves when the OS accepted the bytes (contract §9).
    pub async fn write(&self, data: impl AsRef<[u8]>) -> Result<(), Error> {
        match &self.inner.stdin {
            Some(stdin) => stdin.write(data.as_ref()).await,
            None => Err(Error::no_stdin_pipe()),
        }
    }

    /// Resolves when the root process exits; every call returns the same `Exit` (contract §5).
    pub async fn wait(&self) -> Result<Exit, Error> {
        self.inner.life.wait().await
    }

    /// Ends the whole tree with one deadline: graceful first, forced after `grace` (default: the command's).
    /// Resolves once the tree is gone; calling it again returns the same `Exit` (contract §5).
    pub async fn stop(&self, grace: Option<Duration>) -> Result<Exit, Error> {
        let grace = grace.unwrap_or(self.inner.grace);
        self.inner.stop_with(Reason::Killed, grace).await
    }

    /// The live processes `stop()` would end right now; `[]` once the tree is gone (contract §5).
    pub async fn processes(&self) -> Result<Vec<ProcessInfo>, Error> {
        self.inner.life.processes().await
    }

    /// Lists the identity-checked members eligible for selective control when supported.
    pub async fn control_members(&self) -> Result<Vec<crate::ControlMember>, Error> {
        self.inner.life.control_members().await
    }

    /// Stops selected members. A timeout means the effect is unknown; do not automatically retry.
    pub async fn stop_selected(
        &self,
        members: Vec<crate::ControlMember>,
    ) -> Result<Vec<crate::SelectiveStopOutcome>, Error> {
        self.inner.life.stop_selected(members).await
    }

    /// Stops exact members from children owned by one live isolated supervisor in one request.
    /// An empty reply is a refusal before effects; a timeout leaves the effects unknown and must not be retried automatically.
    /// Outcomes correspond to targets in order. The batch must be nonempty.
    pub async fn stop_selected_batch(
        targets: &[(&Child, crate::ControlMember)],
    ) -> Result<Vec<crate::SelectiveStopOutcome>, Error> {
        let lives = targets
            .iter()
            .map(|(child, member)| (&child.inner.life, *member))
            .collect::<Vec<_>>();
        Life::stop_selected_batch(&lives).await
    }

    /// Suspends or resumes one exact process identity without affecting its tree.
    pub async fn freeze_member(
        &self,
        member: crate::ControlMember,
        paused: bool,
    ) -> Result<crate::FreezeOutcome, Error> {
        self.inner.life.freeze_member(member, paused).await
    }

    /// A best-effort membership sample. A missed observation deadline leaves the supervisor running.
    pub async fn observe_processes(&self) -> Result<Vec<ProcessInfo>, Error> {
        self.inner.life.observe_processes().await
    }

    /// Samples membership and, on macOS when complete, the sum of physical footprints.
    pub async fn observe_tree(&self) -> Result<(Vec<ProcessInfo>, Option<u64>, Option<String>), Error> {
        self.inner.life.observe_tree().await
    }

    /// Wires a started tree to its output and input; on failure the tree is killed before the error returns. With
    /// an input, a task settles it with `Closed` once the root exited (contract §9).
    fn start(
        rt: &Handle,
        spawned: Spawned,
        text: bool,
        grace: Duration,
        collection_limit: Option<usize>,
    ) -> Result<Child, Error> {
        Self::assemble(rt, spawned, text, grace, collection_limit, None, |life| life.kill())
    }

    pub(super) fn assemble(
        rt: &Handle,
        spawned: Spawned,
        text: bool,
        grace: Duration,
        collection_limit: Option<usize>,
        tap: Option<crate::io::Tap>,
        rollback: impl FnOnce(Life),
    ) -> Result<Child, Error> {
        Self::assemble_with(rt, spawned, grace, rollback, |rt, source| {
            Pumps::start_with(rt, source, text, collection_limit, tap).map(|pumps| (pumps, ()))
        })
        .map(|(child, ())| child)
    }

    fn assemble_with<T>(
        rt: &Handle,
        spawned: Spawned,
        grace: Duration,
        rollback: impl FnOnce(Life),
        start_pumps: impl FnOnce(&Handle, Source) -> Result<(Pumps, T), Error>,
    ) -> Result<(Child, T), Error> {
        let Spawned { tree, pid, stdio } = spawned;
        let life = Life::new(tree);
        let (pumps, stdin, reserved) = match ends(rt, stdio, start_pumps) {
            Ok(ends) => ends,
            Err(e) => {
                rollback(life);
                return Err(e);
            }
        };
        let inner = Arc::new(Inner {
            life,
            pumps,
            stdin,
            grace,
        });
        if inner.stdin.is_some() {
            let watched = Arc::clone(&inner);
            rt.spawn(async move {
                let _ = watched.life.wait().await;
                if let Some(stdin) = &watched.stdin {
                    stdin.abandon();
                }
            });
        }
        Ok((Child { pid, inner }, reserved))
    }
}

impl Drop for Child {
    fn drop(&mut self) {
        // A forked copy touches no lock and commands nothing; its fields just drop.
        if self.inner.life.at_home() {
            self.inner.life.kill();
            self.inner.close_ends();
        }
    }
}

/// Starts draining the output of a started tree and takes its input.
fn ends<T>(
    rt: &Handle,
    stdio: HostStdio,
    start_pumps: impl FnOnce(&Handle, Source) -> Result<(Pumps, T), Error>,
) -> Result<(Pumps, Option<Stdin>, T), Error> {
    #[cfg(test)]
    if super::tests::managed::fail_ends() {
        return Err(Error::host_ends(
            "cannot open child streams",
            &std::io::Error::other("injected assembly failure"),
        ));
    }
    let (source, input) = match stdio {
        HostStdio::Pipes { stdin, stdout, stderr } => (Source::Pipes { stdout, stderr }, stdin),
        HostStdio::Pty { output, input } => (Source::Pty { output }, Some(input)),
    };
    let (pumps, reserved) = start_pumps(rt, source)?;
    match input.map(|sink| Stdin::start(rt, sink)).transpose() {
        Ok(stdin) => Ok((pumps, stdin, reserved)),
        Err(e) => {
            pumps.end();
            Err(e)
        }
    }
}

/// A child with pipes (`Command::spawn`).
#[derive(Debug)]
pub struct PipeChild {
    pub(super) child: Child,
}

impl PipeChild {
    /// Waits for queued writes, then closes stdin; idempotent (contract §9).
    pub async fn close_stdin(&self) -> Result<(), Error> {
        match &self.child.inner.stdin {
            Some(stdin) => stdin.close().await,
            None => Ok(()),
        }
    }
}

impl Deref for PipeChild {
    type Target = Child;
    fn deref(&self) -> &Child {
        &self.child
    }
}

/// A child inside a terminal (`Command::spawn_pty`).
#[derive(Debug)]
pub struct PtyChild {
    pub(super) child: Child,
}

impl PtyChild {
    /// Resizes the terminal; `Closed` after exit, `InvalidArgument` for a zero size (contract §10).
    pub fn resize(&self, size: PtySize) -> Result<(), Error> {
        // The range of contract §3, which `spawn::prepare` checks at the start.
        const MAX_CELLS: u16 = 32767;
        for (field, cells) in [("cols", size.cols), ("rows", size.rows)] {
            if !(1..=MAX_CELLS).contains(&cells) {
                return Err(Error::bad_pty_size(field, cells));
            }
        }
        self.child.inner.life.resize(size.cols, size.rows)
    }
}

impl Deref for PtyChild {
    type Target = Child;
    fn deref(&self) -> &Child {
        &self.child
    }
}

/// Starts a pipe child (`InvalidArgument` if `req.mode` is a terminal).
pub(crate) fn spawn_pipe(req: &Request, opts: &Options, collection_limit: Option<usize>) -> Result<PipeChild, Error> {
    spawn_pipe_using(req, opts, |rt, spawned, grace| {
        let child = Child::start(rt, spawned, opts.text, grace, collection_limit)?;
        if opts.backpressure {
            child.inner.pumps.hold(); // before anyone can claim the output
        }
        Ok((child, ()))
    })
    .map(|(child, ())| child)
}

/// Starts a binary pipe child with its output already reserved under backpressure.
pub(crate) fn spawn_pipe_with_output(req: &Request, opts: &Options) -> Result<(PipeChild, Output), Error> {
    spawn_pipe_using(req, opts, |rt, spawned, grace| {
        Child::assemble_with(rt, spawned, grace, |life| life.kill(), Pumps::start_with_output)
    })
}

fn spawn_pipe_using<T>(
    req: &Request,
    opts: &Options,
    start: impl FnOnce(&Handle, Spawned, Duration) -> Result<(Child, T), Error>,
) -> Result<(PipeChild, T), Error> {
    if let Mode::Pty(_) = req.mode {
        return Err(Error::pty_needs_spawn_pty());
    }
    let spec = spawn::prepare(req)?;
    deadline::refuse_if_cancelled(opts)?;
    let rt = client::runtime()?;
    let grace = spec.grace;
    let spawned = client::spawn(spec)?;
    let (child, reserved) = start(rt.handle(), spawned, grace)?;
    deadline::arm(rt.handle(), &child.inner, req.timeout, opts.cancel.clone());
    memory::arm(rt.handle(), &child.inner, child.pid, req.max_rss_bytes);
    Ok((PipeChild { child }, reserved))
}

/// Starts a terminal child.
pub(crate) fn spawn_pty(req: &Request, opts: &Options, collection_limit: Option<usize>) -> Result<PtyChild, Error> {
    let spec = spawn::prepare(req)?;
    deadline::refuse_if_cancelled(opts)?;
    let rt = client::runtime()?;
    let grace = spec.grace;
    let spawned = client::spawn(spec)?;
    // `start` returns with the terminal's reader running (`io::Pumps::start`); only then may the held Unix root exec
    // (ADR-0005 R9), or a program that prints and exits at once can lose its output on macOS. An exec failure comes
    // back here; dropping `child` then ends the tree and lets the readers go.
    let child = Child::start(rt.handle(), spawned, opts.text, grace, collection_limit)?;
    child.inner.life.go()?;
    deadline::arm(rt.handle(), &child.inner, req.timeout, opts.cancel.clone());
    memory::arm(rt.handle(), &child.inner, child.pid, req.max_rss_bytes);
    Ok(PtyChild { child })
}
