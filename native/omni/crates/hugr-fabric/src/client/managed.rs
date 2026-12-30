//! Creation evidence for the internal managed owner. Private spawn does not allocate a record.

use super::{Answer, Class, Msg, Spawned, Spec, Tree, Want, generation, start};
use crate::error::Error;

/// Phase at the error boundary, independent of the public error code.
pub(crate) enum SpawnFailure {
    NotSent,
    Unknown,
    Rejected,
    Assembly(Box<Tree>),
}

pub(crate) fn spawn_managed(
    spec: Spec,
    link: Link,
    failure: &mut SpawnFailure,
    cancelled: impl FnOnce() -> bool,
) -> Result<Spawned, Error> {
    let supervisor = generation(&spec)?;
    // Opening a generation may have blocked. Check again before handing over the child ends.
    if cancelled() {
        return Err(Error::cancelled_before_start());
    }
    start::spawn_linked(&supervisor, spec, Some(failure), link)
}

impl Tree {
    /// Only for a terminal whose Go has not succeeded. A failed Go marks the regular watch gone
    /// because there is no Exited to wait for. Ask for Stopped explicitly, bypassing that shortcut.
    pub(crate) async fn stop_unstarted(&self) -> Result<(), Error> {
        self.sup.home()?;
        // The child input watcher must not wait for an Exited the protocol omits.
        self.life.send_modify(|state| state.lost = true);
        let id = self.id;
        let stop = |req| Msg::Stop { req, id, grace_ms: 0 };
        match self.sup.ask(Want::Stop, id, Class::Cleanup, stop).await? {
            Answer::Stopped => Ok(()),
            other => Err(self.refused("Stop", &other)),
        }
    }

    /// A normal child may lose its output or its root while still owing a receipt.
    /// The only writer of gone after a successful start is the Stopped route.
    pub(crate) async fn wait_stopped(&self) -> Result<(), Error> {
        self.sup.home()?;
        let mut watch = self.life.subscribe();
        let state = match watch.wait_for(|state| state.gone || state.lost).await {
            Ok(state) => *state,
            Err(_) => *self.life.borrow(),
        };
        if state.gone { Ok(()) } else { Err(self.lost()) }
    }

    /// Valid for a successfully started tree only (never after failed Go).
    pub(crate) fn stopped(&self) -> bool {
        self.life.borrow().gone
    }
}

/// Transferred by ownership, never duplicated in the host. Interior stages expose only stderr.
#[derive(Default)]
pub(crate) struct Link {
    pub input: Option<super::Pipe>,
    pub output: Option<super::Pipe>,
}

impl Link {
    pub(crate) fn chain(count: usize) -> Result<Vec<Self>, Error> {
        let mut links = Vec::with_capacity(count);
        let mut input = None;
        for position in 0..count {
            let (output, next) = if position + 1 == count {
                (None, None)
            } else {
                let (read, write) =
                    super::sys::pipe().map_err(|error| Error::host_ends("cannot prepare the pipeline", &error))?;
                (Some(write), Some(read))
            };
            links.push(Self { input, output });
            input = next;
        }
        Ok(links)
    }
}
