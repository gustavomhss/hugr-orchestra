//! Reuse the most recent root watcher after its exit event. One spare covers overlapping launches.

use std::io;
use std::os::windows::io::OwnedHandle;
use std::sync::{Arc, mpsc};

use super::boot::{wait_and_publish, watch};
use super::queues::{Event, Inbox};
use super::{channel, tree};

type Handoff = mpsc::Sender<(Arc<OwnedHandle>, u64)>;

#[derive(Default)]
pub(super) struct RootWatch {
    spare: Option<Handoff>,
    active: Option<(u64, Handoff)>,
    idle: Option<Handoff>,
    #[cfg(test)]
    pub(super) started: usize,
}

impl RootWatch {
    #[cfg(test)]
    pub(super) fn has_spare(&self) -> bool {
        self.spare.is_some()
    }

    pub(super) fn arm(&mut self, process: Arc<OwnedHandle>, id: u64, inbox: &Arc<Inbox>) -> io::Result<()> {
        let process = match self.idle.take().or_else(|| self.spare.take()) {
            Some(spare) => match spare.send((process, id)) {
                Ok(()) => {
                    // Dropping an older sender lets its watcher retire after its own wait and event.
                    self.active = Some((id, spare));
                    return Ok(());
                }
                Err(mpsc::SendError((process, _))) => process,
            },
            None => process,
        };
        // The first root and a missing spare use the existing fallible admission before Spawned.
        watch(process, inbox, move |h| Event::Exited {
            id,
            code: tree::exit_code(h),
        })
    }

    /// Never queue a new root behind a live process. Only the matching exit frees the handoff.
    pub(super) fn exited(&mut self, id: u64) {
        if self.active.as_ref().is_some_and(|(active, _)| *active == id) {
            self.idle = self.active.take().map(|(_, sender)| sender);
        }
    }

    pub(super) fn replenish(&mut self, inbox: &Arc<Inbox>) {
        if self.spare.is_some() {
            return;
        }
        let (send, recv) = mpsc::channel::<(Arc<OwnedHandle>, u64)>();
        let inbox = inbox.clone();
        if channel::helper("watch", move || {
            while let Ok((process, id)) = recv.recv() {
                wait_and_publish(process, &inbox, |h| Event::Exited {
                    id,
                    code: tree::exit_code(h),
                });
            }
        })
        .is_ok()
        {
            self.spare = Some(send);
            #[cfg(test)]
            {
                self.started += 1;
            }
        }
    }
}
