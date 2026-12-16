//! Recovery keeps the exact origin, key and byte offset. No work is launched.
use crate::execution::streams::Cursor;
use crate::owner::{Error, Managed, Report};

/// A locator persisted by the caller before sending. It never grants rights.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Reference {
    /// Expected origin ID.
    pub origin: String,
    /// Original request.
    pub key: String,
}

/// Recovered facts and independent data cursor, when still available.
pub struct Recovered {
    /// None means no confirmed admission. It does not establish absence of effects.
    pub report: Option<Report>,
    /// None means no live data for this position. Never invent missing bytes.
    pub cursor: Option<Cursor>,
}

impl Reference {
    /// Bind a locator to a preauthorized connection.
    pub fn verify(&self, host: &Managed) -> Result<(), Error> {
        if self.origin != host.origin() || self.key.is_empty() {
            return Err(Error::Incompatible);
        }
        Ok(())
    }

    /// Trusted host recovery. Remote observers must be granted the target first.
    pub async fn resume(&self, host: &Managed, position: usize, offset: u64) -> Result<Recovered, Error> {
        self.verify(host)?;
        let report = host.lookup(&self.key).await?;
        let cursor = host
            .streams(&self.key, position)
            .await?
            .and_then(|s| s.resume_cursor(offset));
        Ok(Recovered { report, cursor })
    }
}
