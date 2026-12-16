//! Retention is independent of the original request outcome and the Recorder.
use super::*;
use verify::Opening;

/// Host-attested association with a finalized file. The path alone proves nothing.
pub struct Finalized<'a> {
    /// Exact version confirmed by the producer.
    pub binding: Version<'a>,
    /// Authorized source, resolved by the host independently of artifact IDs.
    pub source: &'a Path,
    /// Exclusive end of the producer's read grant, in Unix milliseconds.
    pub until: u64,
}
/// The host selects the applicable producer guarantee.
pub enum Retention {
    /// The producer already guarantees stable access to this version.
    Stable,
    /// A transient source must be copied before it can be replaced.
    Copy {
        /// Explicitly authorized size limit.
        limit: u64,
        /// Independent copy expiry.
        until: u64,
    },
}
/// Confirmed version. Keep it for the copy lifetime. Drop on a worker for cleanup.
pub struct Asset<'a> {
    pub(super) depot: &'a Depot,
    version: Version<'a>,
    until: u64,
    source: &'a Path,
    copy: Option<Private<'a>>,
}

impl Depot {
    /// Resolve the original attempt. Stable references use no preservation I/O.
    pub fn preserve<'a>(
        &'a self,
        version: Version<'a>,
        producer: Option<Finalized<'a>>,
        retention: Retention,
        authority: &impl Authority,
        usage: &mut Usage,
    ) -> Result<Asset<'a>> {
        *usage = Usage::default();
        let origin = producer
            .filter(|p| p.binding == version)
            .ok_or(verify::Error::Unbound)?;
        check(authority, version, Action::Preserve, origin.until)?;
        let (until, copy) = match retention {
            Retention::Stable => (origin.until, None),
            Retention::Copy { limit, until } => {
                if version.artifact.bytes > limit {
                    return Err(Error::Limit);
                }
                if authority.now() >= until {
                    return Err(Error::Expired);
                }
                let _worker = self.budget.worker()?;
                let _memory = self.budget.memory(verify::BLOCK)?;
                let space = self.budget.disk(bytes(version)?)?;
                let file = Private::copy(self, origin.source, version, space, usage)?;
                check(authority, version, Action::Preserve, until.min(origin.until))?;
                (until, Some(file))
            }
        };
        Ok(Asset {
            depot: self,
            version,
            until,
            source: origin.source,
            copy,
        })
    }
}
impl Asset<'_> {
    /// Producer metadata only. No content is opened.
    pub fn version(&self) -> Version<'_> {
        self.version
    }
    pub(super) fn authorize(&self, v: Version<'_>, action: Action<'_>, a: &impl Authority) -> Result<()> {
        if v != self.version {
            return Err(verify::Error::Unbound.into());
        }
        check(a, v, action, self.until)
    }
    pub(super) fn path(&self) -> Result<&Path> {
        match &self.copy {
            Some(file) => file.path(self.version),
            None => Ok(self.source),
        }
    }
    /// Open through B1 only after current authorization. Recheck before every delivered block.
    pub fn read(
        &self,
        requested: Version<'_>,
        a: &impl Authority,
        usage: &mut Usage,
        receive: impl FnMut(&[u8]) -> io::Result<()>,
    ) -> Result<()> {
        *usage = Usage::default();
        self.authorize(requested, Action::Read, a)?;
        let depot = self.depot;
        let _slot = depot.budget.worker()?;
        let _memory = depot.budget.memory(verify::BLOCK)?;
        let _space = depot.budget.disk(bytes(requested)?)?;
        depot.root.validate()?;
        let source = self.path()?;
        let opening = Opening {
            directory: &depot.root.path,
            limit: requested.artifact.bytes,
            binding: Some(self.version),
        };
        let result = opening.deliver(
            requested,
            || {
                if a.cancelled() || a.now() >= self.until {
                    Access::Denied
                } else {
                    a.check(requested, Action::Read)
                }
            },
            || File::open(source),
            receive,
            usage,
        );
        if result == Err(verify::Error::Denied) && a.cancelled() {
            return Err(Error::Cancelled);
        }
        if result == Err(verify::Error::Denied) && a.now() >= self.until {
            return Err(Error::Expired);
        }
        Ok(result?)
    }
}
