//! Route a private child CLI's stdio to the already authenticated host.
//! A child cannot choose a different target, participant or grant.

use super::{Link, Participant, Reference, Rights};
use crate::owner::{Error, Managed};
use hugr_fabric::{CancellationToken, Command, Data, Exit, PipeChild, Stdin, Stream};
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWrite, AsyncWriteExt, duplex, split};

/// Only stderr is user-visible. Stdout is consumed exclusively as control data.
pub struct ChildReply {
    /// Native exit of the short-lived CLI, not of the managed task.
    pub exit: Exit,
    /// Bounded diagnostics from the CLI.
    pub stderr: Vec<u8>,
    /// At least some diagnostic bytes were not retained.
    pub truncated: bool,
}

/// Start a trusted, host-selected CLI through the Core supervisor. The host
/// determines the command, validated executable, arguments and deadline. Never
/// use an untrusted command as the recipient of this private channel.
pub async fn serve_child(
    owner: Arc<Managed>,
    target: Reference,
    actor: Participant,
    rights: Rights,
    command: Command,
    revoked: CancellationToken,
) -> Result<ChildReply, Error> {
    let (server, client) = duplex(64 * 1024);
    let service = Link::authorized(owner, target, actor, rights, server, revoked)?;
    bridge(command, client, service.serve()).await
}

pub(super) async fn bridge(
    mut command: Command,
    client: tokio::io::DuplexStream,
    service: impl std::future::Future<Output = Result<(), Error>>,
) -> Result<ChildReply, Error> {
    command
        .stdin(Stdin::Pipe)
        .merge_stderr(false)
        .text(false)
        .backpressure(true);
    let child = tokio::task::spawn_blocking(move || command.spawn())
        .await
        .map_err(|_| Error::Unavailable)?
        .map_err(core)?;
    let (mut read, mut write) = split(client);
    let input = async {
        let mut bytes = [0; 8192];
        loop {
            let n = read.read(&mut bytes).await?;
            if n == 0 {
                break;
            }
            child.write(&bytes[..n]).await.map_err(core)?;
        }
        // A client that already exited may have closed its input.
        let _ = child.close_stdin().await;
        Ok::<_, Error>(())
    };
    let output = copy_output(&child, &mut write);
    let transfer = tokio::try_join!(service, input, output);
    if let Err(error) = transfer {
        let _ = child.stop(Some(Duration::ZERO)).await;
        return Err(error);
    }
    let (_, _, (stderr, truncated)) = transfer?;
    let exit = child.wait().await.map_err(core)?;
    // Stop only the observer tree. Managed work belongs to the owner.
    child.stop(Some(Duration::ZERO)).await.map_err(core)?;
    Ok(ChildReply {
        exit,
        stderr,
        truncated,
    })
}

fn core(error: hugr_fabric::Error) -> Error {
    Error::Io(std::io::Error::other(error))
}

async fn copy_output(child: &PipeChild, writer: &mut (impl AsyncWrite + Unpin)) -> Result<(Vec<u8>, bool), Error> {
    let mut chunks = child.output().map_err(core)?;
    let mut stderr = Vec::new();
    let mut truncated = false;
    while let Some(next) = chunks.next().await {
        let chunk = next.map_err(core)?;
        let Data::Bytes(data) = chunk.data else {
            return Err(Error::Incompatible);
        };
        match chunk.stream {
            Stream::Stdout if chunk.lost_before.is_none() => writer.write_all(&data).await?,
            Stream::Stderr => {
                let n = data.len().min((64usize * 1024).saturating_sub(stderr.len()));
                stderr.extend_from_slice(&data[..n]);
                truncated |= n != data.len() || chunk.lost_before.is_some();
            }
            _ => return Err(Error::Unavailable),
        }
    }
    writer.shutdown().await?;
    Ok((stderr, truncated))
}
