//! VINC1 only. The host supplies an already authenticated, private connection
//! and vouches for both endpoints. A socket path or a local UID cannot do this.
mod child;
mod handover;
pub use handover::{Gesture, TerminalLink, terminal_request};
#[cfg(test)]
mod tests;
mod wire;
pub use child::{ChildReply, serve_child};
pub use wire::{Client, connect_data, read_block};

use super::resume::Reference;
use crate::owner::{Error, Managed};
use crate::state::control::{Participant, Rights};
use hugr_fabric::CancellationToken;
use std::sync::Arc;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

/// Only native host-authenticated channels are supported. Native endpoints
/// can be passed by the host, with no listener exposed to unrelated clients.
#[cfg(unix)]
pub type LocalChannel = tokio::net::UnixStream;
/// On Windows the owner receives a local-only server pipe from its host.
#[cfg(windows)]
pub type LocalChannel = tokio::net::windows::named_pipe::NamedPipeServer;

/// A single host approval tied to the actual stream and specific live owner.
/// Not cloneable. Revocation also interrupts backpressured data delivery.
pub struct Link<S> {
    owner: Arc<Managed>,
    target: Reference,
    participant: Participant,
    rights: Rights,
    channel: S,
    revoked: CancellationToken,
}

impl<S: AsyncRead + AsyncWrite + Unpin> Link<S> {
    /// Trusted host entry only. The host attests this specific private stream,
    /// participant, connection generation, target and rights at issuance.
    pub fn authorized(
        owner: Arc<Managed>,
        target: Reference,
        participant: Participant,
        rights: Rights,
        channel: S,
        revoked: CancellationToken,
    ) -> Result<Self, Error> {
        target.verify(&owner)?;
        if participant.id.is_empty() || participant.connection == 0 || revoked.is_cancelled() {
            return Err(Error::Unavailable);
        }
        Ok(Self {
            owner,
            target,
            participant,
            rights,
            channel,
            revoked,
        })
    }

    /// One request at a time per control stream. No execution, bulk transfers,
    /// or caller-selected target can be smuggled into status requests.
    pub async fn serve(mut self) -> Result<(), Error> {
        let _end = self.revoked.clone().drop_guard();
        tokio::select! {
            biased;
            _=self.revoked.clone().cancelled_owned()=>Ok(()),
            result=self.control()=>result,
        }
    }

    async fn control(&mut self) -> Result<(), Error> {
        wire::negotiate(&mut self.channel, &self.target, self.participant.connection).await?;
        self.commands().await
    }

    async fn commands(&mut self) -> Result<(), Error> {
        loop {
            match self.channel.read_u8().await? {
                0 => return Ok(()),
                1 if self.rights.observe => {
                    let report = self.owner.lookup(&self.target.key).await?;
                    if self.revoked.is_cancelled() {
                        return Err(Error::Unavailable);
                    }
                    wire::send_report(&mut self.channel, report.as_ref()).await?;
                }
                2 if self.rights.stop => {
                    let stopped = self
                        .owner
                        .owner()
                        .stop_granted(&self.target.key, self.revoked.clone())
                        .await?;
                    self.channel.write_u8(u8::from(stopped)).await?;
                }
                _ => return Err(Error::Unavailable),
            }
            self.channel.flush().await?;
        }
    }

    /// Consume the approved channel and its separately host-bound data stream.
    /// The data channel cannot extend the lifetime of a control connection.
    pub async fn serve_with_data<D: AsyncRead + AsyncWrite + Unpin>(
        mut self,
        mut data: D,
        position: usize,
        offset: u64,
    ) -> Result<(), Error> {
        let _end = self.revoked.clone().drop_guard();
        let revoked = self.revoked.clone();
        let owner = self.owner.clone();
        let target = self.target.clone();
        let connection = self.participant.connection;
        if !self.rights.observe {
            return Err(Error::Unavailable);
        }
        tokio::select! {
            biased;
            _=revoked.cancelled()=>Ok(()),
            result=async {
                wire::negotiate(&mut self.channel,&self.target,self.participant.connection).await?;
                let pump=async move{
                    let mut reader = owner.streams(&target.key, position).await?
                        .and_then(|s| s.resume_cursor(offset))
                        .ok_or(Error::Unavailable)?;
                    wire::negotiate_data(&mut data,&target,connection,position,offset,false).await?;
                    while let Some(block)=reader.next().await {
                        wire::send_block(&mut data,block).await?;
                    }
                    data.shutdown().await?;
                    Ok::<(),Error>(())
                };
                tokio::pin!(pump);
                let control=self.commands();
                tokio::pin!(control);
                tokio::select!{
                    biased;
                    result=&mut control=>result,
                    // A broken data channel cannot withdraw the host's control grant.
                    delivery = &mut pump => control.await.and(delivery),
                }
            }=>result,
        }
    }
}
