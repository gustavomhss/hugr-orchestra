//! Open a source-confirmed version via a single, private, bounded copy.
//! Blocking I/O belongs on an integration worker. No wire ID is interpreted as a path.
mod private_copy;

use crate::Access;
use crate::read::trace::Artifact;
use sha2::{Digest, Sha256};
use std::{
    fmt,
    io::{self, Read, Seek, Write},
    path::Path,
};

pub(super) const BLOCK: usize = 16 * 1024;

/// The producer association is supplied by a trusted host, separately from the trace.
/// The artifact includes the opaque ID, length and digest of the finalized version.
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub struct Version<'a> {
    /// Installation or source.
    pub origin: &'a str,
    /// Producer target.
    pub target: &'a str,
    /// Producer session.
    pub session: &'a str,
    /// Original producer attempt.
    pub execution: &'a str,
    /// Metadata from the chosen version.
    pub artifact: &'a Artifact,
}

/// Never include file content, paths or private IDs in user-facing errors.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Error {
    /// No binding for this version.
    Unbound,
    /// Request denied, expired or revoked.
    Denied,
    /// Reconnect to verify the participant's authorization.
    Reconnect,
    /// Private copy would exceed the reservation.
    Limit,
    /// The producer's bytes were unavailable.
    Source,
    /// Size or SHA-256 mismatch.
    Changed,
    /// Could not safely stage a private copy.
    Storage,
    /// The recipient did not accept a verified block.
    Delivery,
}
impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Unbound => "No matching producer version. Select the original source.",
            Self::Denied => "Content access denied. Request permission for this version.",
            Self::Reconnect => "Reconnect to verify content access.",
            Self::Limit => "Report exceeds the available private copy budget.",
            Self::Source => "Report unavailable. Check the original source.",
            Self::Changed => "Report size or SHA-256 changed. Request the original version.",
            Self::Storage => "Private copy unavailable. Check temporary storage.",
            Self::Delivery => "Verified output interrupted. Check the recipient.",
        })
    }
}
impl std::error::Error for Error {}

impl Access {
    pub(super) fn require(self) -> Result<(), Error> {
        match self {
            Self::Allowed => Ok(()),
            Self::Denied => Err(Error::Denied),
            Self::Reconnect => Err(Error::Reconnect),
        }
    }
}

/// Account for work even when a verification or delivery fails.
#[derive(Debug, Default)]
pub struct Usage {
    /// Bytes obtained from the original, including at most one extra probe.
    pub read: u64,
    /// Bytes written to private storage.
    pub staged: u64,
    /// Bytes accepted by the reader.
    pub delivered: u64,
}

/// A private destination must remain inaccessible until this returns success.
/// The same check is reusable for an independent delivery copy in B4.
pub fn copy_checked(
    source: &mut impl Read,
    private: &mut impl Write,
    expected: &Artifact,
    limit: u64,
    usage: &mut Usage,
) -> Result<(), Error> {
    if expected.bytes > limit {
        return Err(Error::Limit);
    }
    let mut remaining = expected.bytes;
    let mut hash = Sha256::new();
    let mut buf = [0; BLOCK];
    loop {
        let n = remaining.saturating_add(1).min(BLOCK as u64) as usize;
        let read = match source.read(&mut buf[..n]) {
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            other => other.map_err(|_| Error::Source)?,
        };
        usage.read += read as u64;
        if read == 0 {
            break;
        }
        if read as u64 > remaining {
            return Err(Error::Changed);
        }
        let chunk = &buf[..read];
        hash.update(chunk);
        let mut rest = chunk;
        while !rest.is_empty() {
            match private.write(rest) {
                Ok(0) => return Err(Error::Storage),
                Ok(n) => {
                    usage.staged += n as u64;
                    rest = &rest[n..];
                }
                Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                Err(_) => return Err(Error::Storage),
            }
        }
        remaining -= read as u64;
    }
    if remaining != 0 || format!("{:x}", hash.finalize()) != expected.sha256 {
        return Err(Error::Changed);
    }
    private.flush().map_err(|_| Error::Storage)
}

/// Host-side resources for a single open operation. The caller reserves disk space
/// before opening and owns the current reader's authorization check.
pub struct Opening<'a> {
    /// Trusted, stable local directory for temporary files.
    pub directory: &'a Path,
    /// Maximum staged bytes for this operation.
    pub limit: u64,
    /// The confirmed version belonging to the supplied opener.
    pub binding: Option<Version<'a>>,
}

impl Opening<'_> {
    /// Call the opener only for a confirmed association and a permitted reader.
    /// Revalidate before releasing each block. The callback accepts a whole block or fails.
    pub fn deliver<R: Read>(
        &self,
        requested: Version<'_>,
        access: impl Fn() -> Access,
        opener: impl FnOnce() -> io::Result<R>,
        mut receive: impl FnMut(&[u8]) -> io::Result<()>,
        usage: &mut Usage,
    ) -> Result<(), Error> {
        *usage = Usage::default();
        access().require()?;
        if self.binding != Some(requested) {
            return Err(Error::Unbound);
        }
        let meta = requested.artifact;
        if meta.bytes > self.limit {
            return Err(Error::Limit);
        }
        let mut private = private_copy::create(self.directory).map_err(|_| Error::Storage)?;
        {
            let mut source = opener().map_err(|_| Error::Source)?;
            copy_checked(&mut source, &mut private, meta, self.limit, usage)?;
        }
        private.rewind().map_err(|_| Error::Storage)?;
        let mut buf = [0; BLOCK];
        access().require()?;
        while usage.delivered < meta.bytes {
            let n = (meta.bytes - usage.delivered).min(BLOCK as u64) as usize;
            private.read_exact(&mut buf[..n]).map_err(|_| Error::Storage)?;
            access().require()?;
            receive(&buf[..n]).map_err(|_| Error::Delivery)?;
            usage.delivered += n as u64;
        }
        Ok(())
    }
}
