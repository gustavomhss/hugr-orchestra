//! Private ownership handoff for the managed runtime. All callbacks belong to exactly one dispatch.

use std::ops::Deref;
use std::sync::Arc;
use std::time::Duration;

use tokio_util::sync::CancellationToken;

use super::life::Life;
use super::{Child, Options, PipeChild, PtyChild, deadline, memory};
use crate::client::{self, SpawnFailure};
use crate::error::Error;
use crate::spawn::{self, Mode, Request};
use crate::types::{Exit, Reason, Stream};

/// A Core fact. None of the root, pump or setup events is proof of tree cleanup.
#[derive(Debug)]
pub enum ManagedEvent {
    /// A child token. Cancelling it cannot revoke another command using the same parent token.
    Armed(CancellationToken),
    /// Proven failure before sending Spawn.
    NotSent,
    /// Explicit SpawnFailed in response to Spawn, never Go.
    Rejected,
    /// No decisive reply. The origin must keep the outstanding obligation.
    Unknown,
    /// A supervisor registration, including its generation. A held PTY still needs Go.
    Spawned {
        /// Qualified host-local identity.
        tree_id: String,
        /// True when the program has not exec'd yet.
        held: bool,
    },
    /// Successful Go for the held terminal.
    Released,
    /// Failure installing host handles, pumps or stdin.
    AssemblyFailed,
    /// Go did not confirm exec. Never interpreted as SpawnFailed for the original Spawn.
    GoFailed,
    /// Root exit, or why that status will not arrive.
    Root(Result<Exit, Error>),
    /// Raw bytes captured before the consumer queue can truncate them.
    Block(Stream, Arc<[u8]>),
    /// This source failed or the bounded drain cut it short.
    Incomplete(Stream),
    /// Readers settled. The output consumer separately determines completeness.
    OutputEnded,
    /// Receipt for this registration, or loss of the observation.
    Cleanup(Result<(), Error>),
}

/// The ordinary Core child after successful managed assembly.
#[derive(Debug)]
pub enum ManagedChild {
    /// Pipe child with its stdin operations.
    Pipe(PipeChild),
    /// Terminal child with its resize operation.
    Terminal(PtyChild),
}

impl Deref for ManagedChild {
    type Target = Child;

    fn deref(&self) -> &Child {
        match self {
            Self::Pipe(child) => child,
            Self::Terminal(child) => child,
        }
    }
}

/// A successful return hands the only owning Child to the runtime. Failed assembly instead
/// hands Life to an internal cleanup task. Both retain the same registration until settlement.
pub(crate) fn spawn_managed(
    ports: StagePorts,
    req: &Request,
    opts: &Options,
    observe: impl Fn(ManagedEvent) + Send + Sync + 'static,
) -> Result<ManagedChild, Error> {
    let cancel = opts
        .cancel
        .as_ref()
        .map_or_else(CancellationToken::new, CancellationToken::child_token);
    observe(ManagedEvent::Armed(cancel.clone()));
    let before = |_: &Error| observe(ManagedEvent::NotSent);
    let spec = spawn::prepare(req).inspect_err(before)?;
    if cancel.is_cancelled() {
        observe(ManagedEvent::NotSent);
        return Err(Error::cancelled_before_start());
    }
    let rt = client::runtime().inspect_err(before)?;
    let grace = spec.grace;
    let terminal = matches!(spec.mode, Mode::Pty(_));
    let held = cfg!(unix) && terminal;
    let diagnostic_only = ports.0.output.is_some();
    let mut failure = SpawnFailure::NotSent;
    let spawned = match client::spawn_managed(spec, ports.0, &mut failure, || cancel.is_cancelled()) {
        Ok(spawned) => spawned,
        Err(error) => {
            match failure {
                SpawnFailure::NotSent => observe(ManagedEvent::NotSent),
                SpawnFailure::Rejected => observe(ManagedEvent::Rejected),
                SpawnFailure::Unknown => observe(ManagedEvent::Unknown),
                SpawnFailure::Assembly(tree) => {
                    observe(ManagedEvent::Spawned {
                        tree_id: tree.tree_id(),
                        held,
                    });
                    observe(ManagedEvent::AssemblyFailed);
                    rt.spawn(rollback(Life::new(*tree), held, observe));
                }
            }
            return Err(error);
        }
    };

    observe(ManagedEvent::Spawned {
        tree_id: spawned.tree.tree_id(),
        held,
    });
    let observe = Arc::new(observe);
    let output = Arc::clone(&observe);
    let tap = crate::io::Tap::new(move |stream, bytes| {
        let stream = if diagnostic_only { Stream::Stderr } else { stream };
        output(match bytes {
            Some(data) => ManagedEvent::Block(stream, data.into()),
            None => ManagedEvent::Incomplete(stream),
        });
    });
    let mut failed_life = None;
    let assembled = Child::assemble(rt.handle(), spawned, opts.text, grace, None, Some(tap), |life| {
        failed_life = Some(life)
    });
    let child = match assembled {
        Ok(child) => child,
        Err(error) => {
            observe(ManagedEvent::AssemblyFailed);
            if let Some(life) = failed_life {
                rt.spawn(rollback(life, held, move |event| observe(event)));
            }
            return Err(error);
        }
    };
    if held {
        if let Err(error) = child.inner.life.go() {
            observe(ManagedEvent::GoFailed);
            rt.spawn(async move {
                observe(ManagedEvent::Cleanup(child.inner.life.stop_unstarted().await));
            });
            return Err(error);
        }
        observe(ManagedEvent::Released);
    }
    if !terminal && opts.backpressure {
        child.inner.pumps.hold();
    }

    // None of these borrows the caller's future. In particular a dropped Child sends Stop, but
    // the registration is not released while the independent receipt waiter needs it.
    let observer = observe;
    let root = Arc::clone(&child.inner);
    let on_root = Arc::clone(&observer);
    rt.spawn(async move { on_root(ManagedEvent::Root(root.life.wait().await)) });
    let streams = Arc::clone(&child.inner);
    let on_output = Arc::clone(&observer);
    rt.spawn(async move {
        crate::io::drained(&streams.pumps).await;
        on_output(ManagedEvent::OutputEnded);
    });
    let receipt = Arc::clone(&child.inner);
    rt.spawn(async move { observer(ManagedEvent::Cleanup(receipt.life.wait_stopped().await)) });
    deadline::arm(rt.handle(), &child.inner, req.timeout, Some(cancel));
    memory::arm(rt.handle(), &child.inner, child.pid(), req.max_rss_bytes);
    if terminal {
        Ok(ManagedChild::Terminal(PtyChild { child }))
    } else {
        Ok(ManagedChild::Pipe(PipeChild { child }))
    }
}

async fn rollback(life: Life, held: bool, observe: impl Fn(ManagedEvent)) {
    if held {
        observe(ManagedEvent::Cleanup(life.stop_unstarted().await));
        return;
    }
    let stopped = life.stop(Reason::Killed, Duration::ZERO).await;
    match stopped {
        Ok(exit) => {
            observe(ManagedEvent::Root(Ok(exit)));
            observe(ManagedEvent::Cleanup(Ok(())));
        }
        Err(error) => {
            let receipt = if life.stopped() { Ok(()) } else { Err(error) };
            observe(ManagedEvent::Cleanup(receipt));
            // A refusal can leave a live root. Preserve a cached exit, but never wait
            // for another event on an unconfirmed tree after cleanup failed.
            if let Some(root) = life.observed_exit().await {
                observe(ManagedEvent::Root(root));
            }
        }
    }
}

/// Opaque ownership of the direct pipe ends required for one position.
#[derive(Default)]
pub struct StagePorts(client::Link);

impl StagePorts {
    /// Transfer a native writer into the last position. The caller drains the reader.
    pub fn redirect(&mut self, writer: std::io::PipeWriter) {
        self.0.output = Some(writer.into());
    }

    /// Prepare N-1 native pipes. Every endpoint is moved into exactly one stage.
    pub fn chain(count: usize) -> Result<Vec<Self>, Error> {
        Ok(client::Link::chain(count)?.into_iter().map(Self).collect())
    }
}
