//! One spare root watcher, started after the preceding `Spawned` is queued to the independent pipe writer.

use std::io;
use std::os::windows::io::OwnedHandle;
use std::sync::{Arc, mpsc};

use super::boot::{wait_and_publish, watch};
use super::queues::{Event, Inbox};
use super::{channel, tree};

#[derive(Default)]
pub(super) struct RootWatch {
    /// The owner consumes the sender when it assigns a root. At most one handoff can wait in its channel.
    spare: Option<mpsc::Sender<(Arc<OwnedHandle>, u64)>>,
}

impl RootWatch {
    #[cfg(test)]
    pub(super) fn has_spare(&self) -> bool {
        self.spare.is_some()
    }

    pub(super) fn arm(&mut self, process: Arc<OwnedHandle>, id: u64, inbox: &Arc<Inbox>) -> io::Result<()> {
        let process = match self.spare.take() {
            Some(spare) => match spare.send((process, id)) {
                Ok(()) => return Ok(()),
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

    pub(super) fn replenish(&mut self, inbox: &Arc<Inbox>) {
        if self.spare.is_some() {
            return;
        }
        let (send, recv) = mpsc::channel::<(Arc<OwnedHandle>, u64)>();
        let inbox = inbox.clone();
        if channel::helper("watch", move || {
            if let Ok((process, id)) = recv.recv() {
                wait_and_publish(process, &inbox, |h| Event::Exited {
                    id,
                    code: tree::exit_code(h),
                });
            }
        })
        .is_ok()
        {
            self.spare = Some(send);
        }
    }
}
