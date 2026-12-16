//! Recorder admission under the shared C2 caps.
use super::*;
impl From<crate::budget::Limit> for Error {
    fn from(_: crate::budget::Limit) -> Self {
        Self::Limit
    }
}
impl Budget {
    /// Reserve a catalog entry, including a retained copy after a restart.
    /// The trusted catalog supplies the original grant independently of the files.
    pub fn retain(&self, directory: PathBuf, policy: Policy) -> Result<Recording> {
        let edges = policy.check()?;
        // Event bytes, raw edges, maximum frame/fragment headers, index, metadata and seal.
        let disk = self.disk(EVENT_BYTES + edges + 2 * 1024 * 1024)?;
        Ok(Recording(Arc::new(Entry {
            directory,
            policy,
            budget: self.clone(),
            _disk: disk,
        })))
    }
    /// Off returns immediately. Enabled admission never touches the filesystem.
    pub fn start(
        &self,
        directory: PathBuf,
        policy: Option<Policy>,
        now: u64,
    ) -> Result<Option<(Recording, Capture, Writer)>> {
        let Some(p) = policy else { return Ok(None) };
        if p.expires <= now {
            return Err(Error::Expired);
        }
        if !self.enabled() {
            return Err(Error::Limit);
        }
        let recording = self.retain(directory, p)?;
        let (capture, writer) = capture::prepare(&recording)?;
        Ok(Some((recording, capture, writer)))
    }
}
