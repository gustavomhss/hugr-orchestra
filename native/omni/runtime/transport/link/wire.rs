//! Fixed control messages and bounded byte blocks, exclusively over the private
//! host channel. Negotiation checks version and association, not authentication.
use super::Reference;
use crate::execution::streams::Block;
use crate::owner::{Error, Receipt, Report, Status};
use hugr_fabric::Stream;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

const VERSION: &[u8] = b"HuGR-Fabric/2";
const MAX: usize = 1 << 20;

fn hello(expected: &Reference, connection: u64, data: Option<(u64, u64)>) -> Result<Vec<u8>, Error> {
    let mut bytes = Vec::from(VERSION);
    for s in [&expected.origin, &expected.key] {
        let len = u16::try_from(s.len()).map_err(|_| Error::Incompatible)?;
        if len == 0 || connection == 0 {
            return Err(Error::Incompatible);
        }
        bytes.extend(len.to_be_bytes());
        bytes.extend(s.as_bytes());
    }
    bytes.extend(connection.to_be_bytes());
    bytes.push(u8::from(data.is_some()));
    if let Some((position, offset)) = data {
        bytes.extend(position.to_be_bytes());
        bytes.extend(offset.to_be_bytes());
    }
    Ok(bytes)
}

async fn check<S: AsyncRead + Unpin>(io: &mut S, expected: &[u8]) -> Result<(), Error> {
    if io.read_u32().await? as usize != expected.len() {
        return Err(Error::Incompatible);
    }
    let mut got = vec![0; expected.len()];
    io.read_exact(&mut got).await?;
    if got != expected {
        return Err(Error::Incompatible);
    }
    Ok(())
}

async fn emit<S: AsyncWrite + Unpin>(io: &mut S, expected: &[u8]) -> Result<(), Error> {
    io.write_u32(expected.len() as u32).await?;
    io.write_all(expected).await?;
    io.flush().await?;
    Ok(())
}

async fn exchange<S: AsyncRead + AsyncWrite + Unpin>(io: &mut S, expected: &[u8], client: bool) -> Result<(), Error> {
    // One stalled peer cannot indefinitely retain a half-open association.
    tokio::time::timeout(std::time::Duration::from_secs(10), async {
        if client {
            emit(io, expected).await?;
        }
        check(io, expected).await?;
        if !client {
            emit(io, expected).await?;
        }
        Ok(())
    })
    .await
    .map_err(|_| Error::Unavailable)?
}

pub(super) async fn negotiate_data<S: AsyncRead + AsyncWrite + Unpin>(
    io: &mut S,
    target: &Reference,
    connection: u64,
    position: usize,
    offset: u64,
    client: bool,
) -> Result<(), Error> {
    let expected = hello(target, connection, Some((position as u64, offset)))?;
    exchange(io, &expected, client).await
}

/// Bind a second independently authenticated transport to this control
/// connection and cursor before receiving any application bytes.
pub async fn connect_data<S: AsyncRead + AsyncWrite + Unpin>(
    mut io: S,
    target: &Reference,
    connection: u64,
    position: usize,
    offset: u64,
) -> Result<S, Error> {
    negotiate_data(&mut io, target, connection, position, offset, true).await?;
    Ok(io)
}

pub(super) async fn negotiate<S: AsyncRead + AsyncWrite + Unpin>(
    io: &mut S,
    target: &Reference,
    connection: u64,
) -> Result<(), Error> {
    let expected = hello(target, connection, None)?;
    exchange(io, &expected, false).await
}

pub(super) async fn send_report<S: AsyncWrite + Unpin>(io: &mut S, report: Option<&Report>) -> Result<(), Error> {
    let Some(r) = report else {
        io.write_u8(0).await?;
        return Ok(());
    };
    let status = match r.receipt.status {
        Status::Outstanding => 1,
        Status::Prevented => 2,
        Status::Cleaned => 3,
    };
    io.write_u8(status).await?;
    io.write_u64(r.receipt.obligation).await?;
    io.write_u64(r.receipt.owner).await?;
    io.write_u8(
        u8::from(r.started)
            | u8::from(r.start_known) << 1
            | u8::from(r.cancelled) << 2
            | u8::from(r.timed_out) << 3
            | u8::from(r.exit_code.is_some()) << 4,
    )
    .await?;
    io.write_u32(r.exit_code.unwrap_or_default()).await?;
    io.write_u8(r.outcome_code() | (u8::from(r.live) << 3)).await?;
    Ok(())
}

/// A single verified connection. Interrupted messages permanently discard
/// this stream. Reconnect explicitly and consult the original request.
pub struct Client<S>(Option<S>);

impl<S: AsyncRead + AsyncWrite + Unpin> Client<S> {
    /// Bind an already privately authenticated channel from the trusted host.
    pub async fn connect(mut io: S, target: &Reference, connection: u64) -> Result<Self, Error> {
        let expected = hello(target, connection, None)?;
        exchange(&mut io, &expected, true).await?;
        Ok(Self(Some(io)))
    }

    async fn request(&mut self, op: u8) -> Result<S, Error> {
        let mut io = self.0.take().ok_or(Error::Unavailable)?;
        io.write_u8(op).await?;
        io.flush().await?;
        Ok(io)
    }

    /// Observe the last known facts. No command is ever replayed.
    pub async fn lookup(&mut self) -> Result<Option<Report>, Error> {
        let mut io = self.request(1).await?;
        let status = match io.read_u8().await? {
            0 => {
                self.0 = Some(io);
                return Ok(None);
            }
            1 => Status::Outstanding,
            2 => Status::Prevented,
            3 => Status::Cleaned,
            _ => return Err(Error::Incompatible),
        };
        let mut r = Report::receipt_only(Receipt {
            obligation: io.read_u64().await?,
            owner: io.read_u64().await?,
            status,
        });
        let flags = io.read_u8().await?;
        if flags >= 32 || flags & 3 == 1 {
            return Err(Error::Incompatible);
        }
        r.started = flags & 1 != 0;
        r.start_known = flags & 2 != 0;
        r.cancelled = flags & 4 != 0;
        r.timed_out = flags & 8 != 0;
        r.exit_code = (flags & 16 != 0).then_some(io.read_u32().await?);
        let decision = io.read_u8().await?;
        r.live = decision & 8 != 0;
        if decision >= 16 || (r.live && (!r.started || status != Status::Outstanding)) {
            return Err(Error::Incompatible);
        }
        r.restore_outcome(Some(decision & 7))?;
        self.0 = Some(io);
        Ok(Some(r))
    }

    /// Ask for a stop. A positive request receipt is not a cleanup proof.
    pub async fn stop(&mut self) -> Result<bool, Error> {
        let mut io = self.request(2).await?;
        let accepted = match io.read_u8().await? {
            0 => false,
            1 => true,
            _ => return Err(Error::Incompatible),
        };
        self.0 = Some(io);
        Ok(accepted)
    }

    /// End this observation without affecting the job.
    pub async fn close(mut self) -> Result<(), Error> {
        self.request(0).await?.shutdown().await?;
        Ok(())
    }
}

pub(super) async fn send_block<S: AsyncWrite + Unpin>(io: &mut S, block: Block) -> Result<(), Error> {
    if block.data.len() > MAX {
        return Err(Error::Incompatible);
    }
    io.write_u8(match block.stream {
        Stream::Stdout => 1,
        Stream::Stderr => 2,
        Stream::Pty => 3,
    })
    .await?;
    io.write_u64(block.position).await?;
    io.write_u64(block.missing).await?;
    io.write_u32(block.data.len() as u32).await?;
    io.write_all(&block.data).await?;
    io.flush().await?;
    Ok(())
}

/// Read one block on a separately authorized data channel. EOF or an interrupted
/// read means consult the owner for the actual outcome, never infer completion.
pub async fn read_block<S: AsyncRead + Unpin>(io: &mut S) -> Result<Block, Error> {
    let stream = match io.read_u8().await? {
        1 => Stream::Stdout,
        2 => Stream::Stderr,
        3 => Stream::Pty,
        _ => return Err(Error::Incompatible),
    };
    let position = io.read_u64().await?;
    let missing = io.read_u64().await?;
    let len = io.read_u32().await? as usize;
    if len > MAX || missing > position {
        return Err(Error::Incompatible);
    }
    let mut data = vec![0; len];
    io.read_exact(&mut data).await?;
    Ok(Block {
        stream,
        position,
        missing,
        data: data.into(),
    })
}

/// Distinct from status and data. The host chose the exact gesture and
/// version for this short-lived child, not merely a terminal reference.
pub(super) async fn negotiate_keyboard<S: AsyncRead + AsyncWrite + Unpin>(
    stream: &mut S,
    reference: &Reference,
    connection: u64,
    gesture: u8,
    version: u64,
    client: bool,
) -> Result<(), Error> {
    let mut expected = hello(reference, connection, None)?;
    expected.extend([2, gesture]);
    expected.extend(version.to_be_bytes());
    exchange(stream, &expected, client).await
}
