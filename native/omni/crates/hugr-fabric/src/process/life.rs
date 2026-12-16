//! The tree of one child, apart from its I/O: the cause the library commits, the one stop with one deadline for the
//! whole tree, the root's `Exit`, and the live members (contract §5, §7). W07.

use std::future::Future;
use std::pin::pin;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::task::{Context, Poll, Waker};
use std::time::Duration;

use super::exit;
use crate::client::{InventoryFailure, Tree};
use crate::error::Error;
use crate::types::{Exit, MemoryLimit, ProcessInfo, Reason};

/// The largest grace (contract §3: the protocol carries it as u32 milliseconds).
const MAX_GRACE_MS: u128 = u32::MAX as u128;

/// One tree of the supervisor and the termination cause this library committed for it.
///
/// In a forked copy of the host (`std::process::id() != home`) it touches no lock and sends nothing; the client
/// refuses that copy's calls (ADR-0005 §9).
#[derive(Debug)]
pub(super) struct Life {
    tree: Tree,
    cause: Mutex<Cause>,
    memory_settled: tokio::sync::watch::Sender<bool>,
    home: u32,
}

/// The cause of contract §7, decided once: at the library's first termination of the tree.
#[derive(Debug, Clone)]
enum Cause {
    /// The library has not acted yet.
    Open,
    /// The root's exit was observed before the library acted: the root's own status is the reason.
    Root,
    /// The library acted first, for this reason (`Killed`, `Timeout`, `Aborted` or `MemoryExceeded`).
    Acted(Reason, Option<MemoryLimit>, bool),
}

impl Life {
    pub(super) fn tree_id(&self) -> String {
        self.tree.tree_id()
    }

    pub(super) fn new(tree: Tree) -> Life {
        Life {
            tree,
            cause: Mutex::new(Cause::Open),
            memory_settled: tokio::sync::watch::channel(false).0,
            home: std::process::id(),
        }
    }

    /// False in a forked copy of the host process that created this tree.
    pub(super) fn at_home(&self) -> bool {
        std::process::id() == self.home
    }

    /// Resolves at root exit; every call returns the same `Exit`. The root's status has one source, the supervisor's
    /// report (`Tree::exited`); the reason is the committed cause.
    pub(super) async fn wait(&self) -> Result<Exit, Error> {
        let root = self.tree.exited().await?;
        let mut settled = self.memory_settled.subscribe();
        if matches!(
            &*lock(&self.cause),
            Cause::Acted(Reason::MemoryExceeded, Some(_), false)
        ) {
            // Root exit can precede the supervisor's tree-gone receipt. Never wait indefinitely for telemetry.
            let wait = crate::client::runtime()?.spawn(async move {
                let _ = tokio::time::timeout(Duration::from_secs(2), settled.wait_for(|done| *done)).await;
            });
            let _ = wait.await;
            let mut cause = lock(&self.cause);
            if let Cause::Acted(Reason::MemoryExceeded, sample, false) = &mut *cause {
                *sample = None;
            }
        }
        let cause = lock(&self.cause).clone();
        let mut result = exit::of(
            root,
            match &cause {
                Cause::Acted(reason, _, _) => Some(*reason),
                Cause::Open | Cause::Root => None,
            },
        );
        if let Cause::Acted(Reason::MemoryExceeded, sample, true) = cause {
            result.memory_limit = sample;
        }
        Ok(result)
    }

    /// Commits `cause` unless one is committed already, then ends the whole tree with one deadline: graceful now,
    /// forced at `grace` (whole milliseconds, see `grace`). Resolves with the root's `Exit` once the supervisor
    /// confirmed the tree gone, at once if it is gone already. After the root exited, only its descendants are left to
    /// stop, and the root's `Exit` is unchanged. Overlapping calls share the earliest deadline (the supervisor's rule).
    /// In a forked copy, the client's refusal comes back before any lock is taken.
    pub(super) async fn stop(&self, cause: Reason, grace: Duration) -> Result<Exit, Error> {
        if self.at_home() {
            self.commit(cause, None);
        }
        self.tree.stop(grace).await?;
        let exited = self.wait().await;
        #[cfg(windows)]
        if exited.is_ok() {
            self.tree.release_stopped();
        }
        exited
    }

    /// Commits the exact sample with the memory cause before requesting the existing zero-grace stop.
    pub(super) async fn stop_memory(&self, sample: Option<MemoryLimit>) -> Result<Exit, Error> {
        if self.at_home() {
            self.commit(Reason::MemoryExceeded, sample);
        }
        let stopped = self.tree.stop(Duration::ZERO).await;
        if stopped.is_ok() {
            let mut cause = lock(&self.cause);
            if let Cause::Acted(Reason::MemoryExceeded, _, confirmed) = &mut *cause {
                *confirmed = true;
            }
        }
        self.memory_settled.send_replace(true);
        stopped?;
        self.wait().await
    }

    /// A held or failed Unix terminal may never report Exited. Only a wire receipt resolves its custody.
    pub(super) async fn stop_unstarted(&self) -> Result<(), Error> {
        self.tree.stop_unstarted().await
    }

    pub(super) async fn wait_stopped(&self) -> Result<(), Error> {
        self.tree.wait_stopped().await
    }

    /// A successfully started tree may have a stop receipt despite losing its root status.
    pub(super) fn stopped(&self) -> bool {
        self.tree.stopped()
    }

    /// Only return a status that is already cached by the client.
    pub(super) async fn observed_exit(&self) -> Option<Result<Exit, Error>> {
        if self.root_exited() {
            Some(self.wait().await)
        } else {
            None
        }
    }

    /// Force-kills the tree without waiting for it (drop): never blocks. Does nothing in a forked copy.
    pub(super) fn kill(&self) {
        if self.at_home() {
            self.commit(Reason::Killed, None);
            self.tree.stop_detached(Duration::ZERO);
        }
    }

    /// A held Unix PTY root may exec now: call it once the terminal's reader runs (ADR-0005 R9). Returns when the exec
    /// succeeded or failed; a no-op for every other tree.
    pub(super) fn go(&self) -> Result<(), Error> {
        self.tree.go()
    }

    /// Resizes the terminal without waiting; `Closed` once the root's exit is known.
    pub(super) fn resize(&self, cols: u16, rows: u16) -> Result<(), Error> {
        self.tree.resize(cols, rows)
    }

    /// The live members `stop` would end now (the supervisor sets `parent_pid` only when the parent is listed).
    pub(super) async fn processes(&self) -> Result<Vec<ProcessInfo>, Error> {
        self.inventory().await.map_err(InventoryFailure::into_error)
    }

    pub(super) async fn control_members(&self) -> Result<Vec<fabric_proto::ControlMember>, Error> {
        self.tree.control_members().await
    }

    pub(super) async fn stop_selected(
        &self,
        members: Vec<fabric_proto::ControlMember>,
    ) -> Result<Vec<crate::SelectiveStopOutcome>, Error> {
        self.tree.stop_selected(members).await
    }

    pub(super) async fn stop_selected_batch(
        targets: &[(&Life, fabric_proto::ControlMember)],
    ) -> Result<Vec<crate::SelectiveStopOutcome>, Error> {
        let trees = targets
            .iter()
            .map(|(life, member)| (&life.tree, *member))
            .collect::<Vec<_>>();
        Tree::stop_selected_batch(&trees).await
    }

    pub(super) async fn freeze_member(
        &self,
        member: fabric_proto::ControlMember,
        paused: bool,
    ) -> Result<crate::FreezeOutcome, Error> {
        self.tree.freeze_member(member, paused).await
    }

    pub(super) async fn observe_processes(&self) -> Result<Vec<ProcessInfo>, Error> {
        Ok(Self::process_info(self.tree.observe_processes().await?))
    }

    pub(super) async fn observe_tree(&self) -> Result<(Vec<ProcessInfo>, Option<u64>, Option<String>), Error> {
        let (list, footprint, identity) = self.tree.observe_tree().await?;
        Ok((Self::process_info(list), footprint, identity))
    }

    /// The same member mapping, retaining the private recoverable/terminal distinction for resource watches.
    pub(super) async fn inventory(&self) -> Result<Vec<ProcessInfo>, InventoryFailure> {
        Ok(Self::process_info(self.tree.inventory().await?))
    }

    fn process_info(list: Vec<fabric_proto::ProcEntry>) -> Vec<ProcessInfo> {
        list.into_iter()
            .map(|p| ProcessInfo {
                pid: p.pid,
                parent_pid: p.ppid,
                name: p.name,
            })
            .collect()
    }

    #[cfg(all(test, target_os = "linux"))]
    pub(super) fn inventory_probe(&self) -> Result<crate::client::inventory_probe::Watch, Error> {
        self.tree.inventory_probe()
    }

    /// Contract §7: the cause is committed when the library acts, before the termination is sent.
    fn commit(&self, cause: Reason, sample: Option<MemoryLimit>) {
        let mut committed = lock(&self.cause);
        if let Cause::Open = *committed {
            *committed = if self.root_exited() {
                Cause::Root
            } else {
                Cause::Acted(cause, sample, false)
            };
        }
    }

    /// Whether the client has already observed the root's exit, without waiting: `Tree::exited` is ready on its
    /// first poll once the exit is known. Polled outside tokio's cooperative budget, which could otherwise make a
    /// known exit look pending.
    fn root_exited(&self) -> bool {
        let mut cx = Context::from_waker(Waker::noop());
        let exited = pin!(tokio::task::unconstrained(self.tree.exited()));
        matches!(exited.poll(&mut cx), Poll::Ready(Ok(_)))
    }
}

/// A grace for `stop`: whole milliseconds, a fraction rounding up (contract §3); `InvalidArgument` above
/// 4294967295 ms.
pub(super) fn grace(grace: Duration) -> Result<Duration, Error> {
    let ms = grace.as_nanos().div_ceil(1_000_000);
    match u64::try_from(ms) {
        Ok(whole) if ms <= MAX_GRACE_MS => Ok(Duration::from_millis(whole)),
        _ => Err(Error::duration_out_of_range("graceMs", ms)),
    }
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}
