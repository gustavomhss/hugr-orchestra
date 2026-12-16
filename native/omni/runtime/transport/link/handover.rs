//! A host window outlives the supervised CLI that performs one gesture.
//! The keyboard grant belongs to the existing participant. The child never
//! receives an input grant, a credential or a choice of recipient.
use super::{ChildReply, Error, Managed, Participant, Reference, child, wire};
use crate::state::control::Refused;
use crate::transport::terminal::Keyboard;
use hugr_fabric::Command;
use std::path::Path;
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, duplex};

/// Explicit request from a participant that the host has authenticated.
#[derive(Clone, Copy)]
pub enum Gesture {
    /// Take control if the keyboard has not changed since it was observed.
    Take,
    /// Return to the exact receiving connection chosen by the host.
    Return,
}
impl Gesture {
    fn code(self) -> u8 {
        match self {
            Self::Take => 1,
            Self::Return => 2,
        }
    }
    fn name(self) -> &'static str {
        match self {
            Self::Take => "take",
            Self::Return => "return",
        }
    }
}

/// Short-lived CLI endpoint. A disconnected request can have succeeded.
/// Consult the host before trying another action. Never retry automatically.
pub async fn terminal_request<S: AsyncRead + AsyncWrite + Unpin>(
    mut io: S,
    reference: &Reference,
    connection: u64,
    action: Gesture,
    version: u64,
) -> Result<Result<u64, Refused>, Error> {
    wire::negotiate_keyboard(&mut io, reference, connection, action.code(), version, true).await?;
    Ok(match io.read_u8().await? {
        0 => Ok(io.read_u64().await?),
        1 => Err(Refused::Denied),
        2 => Err(Refused::Stale),
        3 => Err(Refused::Closed),
        _ => return Err(Error::Incompatible),
    })
}

/// Trusted host adapter for one existing participant on one live terminal.
/// The host maintains the single shared keyboard and revokes participants
/// there on disconnection. Construction neither grants nor takes control.
pub struct TerminalLink {
    owner: Arc<Managed>,
    target: Reference,
    actor: Participant,
    recipient: Participant,
    keyboard: Arc<Mutex<Keyboard>>,
}

impl TerminalLink {
    /// The host supplies both known participants. Never derive authority
    /// from CLI arguments, a directory, or an origin name.
    pub fn authorized(
        owner: Arc<Managed>,
        target: Reference,
        actor: Participant,
        recipient: Participant,
        keyboard: Arc<Mutex<Keyboard>>,
    ) -> Result<Self, Error> {
        target.verify(&owner)?;
        if actor.id.is_empty()
            || recipient.id.is_empty()
            || actor.connection == 0
            || recipient.connection == 0
            || actor == recipient
        {
            return Err(Error::Incompatible);
        }
        Ok(Self {
            owner,
            target,
            actor,
            recipient,
            keyboard,
        })
    }

    /// Launch the host-selected Fabric executable on private supervisory
    /// pipes. Only control metadata appears in its arguments.
    pub async fn invoke(&self, executable: &Path, action: Gesture, version: u64) -> Result<ChildReply, Error> {
        let mut command = Command::new(executable);
        command
            .args(["host-terminal", action.name(), &self.target.origin, &self.target.key])
            .arg(self.actor.connection.to_string())
            .arg(version.to_string());
        let (mut server, client) = duplex(4096);
        let service = async move {
            wire::negotiate_keyboard(
                &mut server,
                &self.target,
                self.actor.connection,
                action.code(),
                version,
                false,
            )
            .await?;
            let result = self.apply(action, version).await?;
            match result {
                Ok(current) => {
                    server.write_u8(0).await?;
                    server.write_u64(current).await?;
                }
                Err(Refused::Denied) => server.write_u8(1).await?,
                Err(Refused::Stale) => server.write_u8(2).await?,
                Err(Refused::Closed) => server.write_u8(3).await?,
            }
            server.shutdown().await?;
            Ok(())
        };
        child::bridge(command, client, service).await
    }

    async fn apply(&self, action: Gesture, version: u64) -> Result<Result<u64, Refused>, Error> {
        let key = self.target.key.clone();
        let tree = self
            .owner
            .owner()
            .call(move |worker| {
                let Some(receipt) = worker.journal.lookup(&key, None)? else {
                    return Ok(None);
                };
                let Some((_, positions)) = worker.active.get(&receipt.obligation) else {
                    return Ok(None);
                };
                let [terminal] = positions.as_slice() else {
                    return Ok(None);
                };
                let snapshot = terminal.snapshot();
                if snapshot.root.is_some() || snapshot.creation != crate::execution::Creation::Started {
                    return Ok(None);
                }
                Ok(snapshot.tree_id)
            })
            .await?;
        let Some(tree) = tree else {
            return Ok(Err(Refused::Closed));
        };
        let mut keyboard = self.keyboard.lock().map_err(|_| Error::Unavailable)?;
        if keyboard.tree.as_deref() != Some(tree.as_ref()) {
            return Ok(Err(Refused::Denied));
        }
        Ok(match action {
            Gesture::Take => keyboard.take(&self.actor, version),
            Gesture::Return => keyboard.transfer(&self.actor, version, &self.recipient),
        })
    }
}
