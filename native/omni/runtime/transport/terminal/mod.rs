//! One keyboard per terminal. Bytes accepted under the current grant are
//! serialized before the handover can advance its version.
use crate::execution::terminal::Terminal;
use crate::state::control::{Control, Participant, Refused, Rights};
use std::sync::Arc;
use tokio::sync::{mpsc, oneshot};

struct Entry {
    bytes: Vec<u8>,
    delivered: oneshot::Sender<bool>,
}

/// Result of one ordered write. Disconnection never implies a program decision.
#[derive(Debug, Eq, PartialEq)]
pub enum InputError {
    /// Refused by the current terminal controller.
    Authorization(Refused),
    /// Backpressure, no bytes accepted.
    Busy,
    /// Accepted, delivery unconfirmed. Do not automatically resend.
    Unconfirmed,
}

/// One host-owned keyboard. Every decision and enqueue takes an exclusive borrow.
pub struct Keyboard {
    pub(super) tree: Option<String>,
    control: Control,
    target: mpsc::Sender<Entry>,
    pending: Option<String>,
}

impl Keyboard {
    /// Monotone control version, required for every input or transfer.
    pub fn version(&self) -> u64 {
        self.control.version()
    }

    /// Current keyboard holder, if connected.
    pub fn holder(&self) -> Option<&Participant> {
        self.control.holder()
    }

    /// Attach to one real terminal. Store this with its owner, never with a reader.
    pub fn attach(terminal: Arc<Terminal>) -> Self {
        let (mut keyboard, mut queue) = Self::open();
        keyboard.tree = Some(terminal.child().tree_id());
        tokio::spawn(async move {
            let ended = terminal.child().wait();
            tokio::pin!(ended);
            loop {
                let next = tokio::select! {
                    biased;
                    _=&mut ended=>None,
                    next=queue.recv()=>next,
                };
                let Some(entry) = next else { break };
                let ok = terminal.write(&entry.bytes).await.is_ok();
                let _ = entry.delivered.send(ok);
                if !ok {
                    break;
                }
            }
        });
        keyboard
    }

    fn open() -> (Self, mpsc::Receiver<Entry>) {
        let (target, queue) = mpsc::channel(16);
        (
            Self {
                tree: None,
                control: Control::default(),
                target,
                pending: None,
            },
            queue,
        )
    }

    /// An explicit application request opens one intervention per pending ID.
    /// Silence, output gaps and loss of contact never call this method.
    pub fn request(&mut self, item: String) -> Result<bool, Refused> {
        if item.is_empty() || self.target.is_closed() {
            return Err(Refused::Closed);
        }
        if self.pending.as_ref() == Some(&item) {
            return Ok(false);
        }
        if self.pending.is_some() {
            return Err(Refused::Stale);
        }
        self.pending = Some(item);
        Ok(true)
    }

    /// Resolve only from a separate application observation, not a write receipt.
    pub fn resolve(&mut self, item: &str) -> Result<(), Refused> {
        if self.pending.as_deref() != Some(item) {
            return Err(Refused::Stale);
        }
        self.pending = None;
        Ok(())
    }

    /// The host supplies rights for this connection to this exact terminal.
    pub fn grant(&mut self, actor: Participant, rights: Rights) -> Result<(), Refused> {
        self.control.grant(actor, rights)
    }

    /// Revoke one connection. A reconnect always receives a new identity.
    pub fn disconnect(&mut self, actor: &Participant) -> Result<(), Refused> {
        self.control.revoke(actor)
    }

    /// Assume or recover a free keyboard with fresh authority.
    pub fn take(&mut self, actor: &Participant, version: u64) -> Result<u64, Refused> {
        if self.target.is_closed() {
            return Err(Refused::Closed);
        }
        self.control.take(actor, version)
    }

    /// Pass or return the keyboard to one specific eligible connection.
    pub fn transfer(&mut self, actor: &Participant, version: u64, to: &Participant) -> Result<u64, Refused> {
        if self.target.is_closed() {
            return Err(Refused::Closed);
        }
        self.control.transfer(actor, version, to)
    }

    /// Enqueue under the checked authority in the same short decision. Discarding
    /// the returned receiver never repeats or withdraws an accepted entry.
    pub fn write(
        &mut self,
        actor: &Participant,
        version: u64,
        item: Option<&str>,
        bytes: Vec<u8>,
    ) -> Result<Delivery, InputError> {
        self.control.accept(actor, version).map_err(InputError::Authorization)?;
        if self.pending.as_deref() != item {
            return Err(InputError::Authorization(Refused::Stale));
        }
        if bytes.len() > 65536 {
            return Err(InputError::Busy);
        }
        let (delivered, receiver) = oneshot::channel();
        self.target.try_send(Entry { bytes, delivered }).map_err(|e| match e {
            mpsc::error::TrySendError::Full(_) => InputError::Busy,
            mpsc::error::TrySendError::Closed(_) => InputError::Authorization(Refused::Closed),
        })?;
        Ok(Delivery(receiver))
    }
}

/// This receipt describes transport only.
pub struct Delivery(oneshot::Receiver<bool>);
impl Delivery {
    /// Failure is inconclusive. Do not repeat the write automatically.
    pub async fn wait(self) -> Result<(), InputError> {
        match self.0.await {
            Ok(true) => Ok(()),
            _ => Err(InputError::Unconfirmed),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn c1_3f_handover() -> Result<(), Refused> {
        let (mut keys, mut rx) = Keyboard::open();
        let a = Participant {
            id: "a".into(),
            connection: 1,
        };
        let b = Participant {
            id: "human".into(),
            connection: 2,
        };
        keys.grant(a.clone(), Rights::all())?;
        keys.grant(b.clone(), Rights::all())?;
        let original = keys.take(&a, 0)?;
        assert!(keys.request("mobile".into())?);
        assert!(!keys.request("mobile".into())?);
        let Ok(delivery) = keys.write(&a, original, Some("mobile"), vec![1]) else {
            return Err(Refused::Denied);
        };
        let human = keys.transfer(&a, original, &b)?;
        assert!(keys.write(&a, original, Some("mobile"), vec![2]).is_err());
        let returned = keys.transfer(&b, human, &a)?;
        assert!(keys.write(&a, original, Some("mobile"), vec![3]).is_err());
        keys.resolve("mobile")?;
        assert!(keys.write(&a, returned, Some("mobile"), vec![4]).is_err());
        let entry = rx.try_recv().map_err(|_| Refused::Denied)?;
        assert_eq!(entry.bytes, vec![1]);
        drop(entry);
        assert_eq!(delivery.wait().await, Err(InputError::Unconfirmed));
        assert!(rx.is_empty());
        Ok(())
    }
}
