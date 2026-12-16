//! Consume explicit lengths and tagged results before releasing their owner.
use crate::raw as c;
use std::{fmt, ptr};

/// A completed run, including an interrupted one with partial output.
#[derive(Debug)]
pub struct Output {
    /// Captured stdout as delivered, including embedded zero bytes.
    pub stdout: Vec<u8>,
    /// Captured stderr, empty if merged.
    pub stderr: Vec<u8>,
    /// Native exit code, when available.
    pub code: Option<u32>,
    /// Native signal, when available.
    pub signal: Option<String>,
    /// The ABI exit reason. Never infer it from the native code.
    pub reason: u32,
    /// Resource observation associated with the exit.
    pub memory_limit: Option<MemoryLimit>,
}

/// The sample responsible for a memory stop.
#[derive(Debug)]
pub struct MemoryLimit {
    /// Supervisor's tree identity.
    pub tree_id: String,
    /// Measured RSS.
    pub rss_bytes: u64,
    /// Configured threshold.
    pub limit_bytes: u64,
    /// Observation time in Unix milliseconds.
    pub sampled_at_ms: u64,
}

impl Output {
    /// True only on an ordinary zero-code exit.
    pub fn success(&self) -> bool {
        self.reason == c::EXIT_REASON_EXIT && self.code == Some(0)
    }
}

/// Immediate bridge failure or operational failure with an optional partial capture.
#[derive(Debug)]
pub enum Error {
    /// The stable numeric status from the direct call.
    Status(u32),
    /// An error returned by the operation.
    Operation {
        /// Stable operational error code.
        code: u32,
        /// Diagnostic from the producer.
        message: String,
        /// Preserved output after a post-launch failure.
        partial: Option<Box<Output>>,
    },
}

impl fmt::Display for Error {
    fn fmt(&self, out: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Status(c::STATUS_INCOMPATIBLE_ABI) => out.write_str("Incomplete or incompatible Fabric v1 provider"),
            Self::Status(code) => write!(out, "Fabric ABI status {code}"),
            Self::Operation { message, .. } => out.write_str(message),
        }
    }
}

impl std::error::Error for Error {}

pub(crate) const INVALID: Error = Error::Status(c::STATUS_BRIDGE_FAILURE);

pub(crate) fn release(api: &c::ApiV1, id: u64) {
    if id != 0
        && let Some(free) = api.release
    {
        // SAFETY: called only for owned references from this table.
        unsafe {
            free(id);
        }
    }
}

struct Owner<'a>(&'a c::ApiV1, u64);

impl Drop for Owner<'_> {
    fn drop(&mut self) {
        release(self.0, self.1);
    }
}

impl Owner<'_> {
    // These reads are private to the trusted producer's result decoding path.
    fn read<T: Copy>(&self, address: *const T) -> Result<T, Error> {
        if address.is_null() || !address.is_aligned() {
            return Err(INVALID);
        }
        // SAFETY: the producer guarantees a readable prefix-size field until this owner drops.
        if unsafe { address.cast::<u32>().read() } < size_of::<T>() as u32 {
            return Err(INVALID);
        }
        // SAFETY: the advertised prefix contains the full typed record, held by self.
        Ok(unsafe { address.read() })
    }

    fn copy(&self, bytes: c::Bytes) -> Result<Vec<u8>, Error> {
        if bytes.len == 0 {
            return Ok(Vec::new());
        }
        if bytes.data.is_null() || bytes.len > isize::MAX as usize || bytes.data.addr().checked_add(bytes.len).is_none()
        {
            return Err(INVALID);
        }
        // SAFETY: the producer keeps the checked contiguous byte range live through release.
        Ok(unsafe { std::slice::from_raw_parts(bytes.data, bytes.len) }.to_vec())
    }

    fn text(&self, bytes: c::Bytes) -> Result<String, Error> {
        String::from_utf8(self.copy(bytes)?).map_err(|_| INVALID)
    }

    fn output(&self, view: c::ResultView) -> Result<Output, Error> {
        let run = self.read(view.value.cast::<c::RunOutcome>())?;
        let exit = self.read(run.exit)?;
        let (code, signal) = match exit.native_kind {
            c::NATIVE_KIND_EXIT_CODE => (Some(exit.exit_code), None),
            c::NATIVE_KIND_SIGNAL => (None, Some(self.text(exit.signal)?)),
            _ => return Err(INVALID),
        };
        let memory_limit = if exit.memory_limit.is_null() {
            None
        } else {
            let sample = self.read(exit.memory_limit)?;
            Some(MemoryLimit {
                tree_id: self.text(sample.tree_id)?,
                rss_bytes: sample.rss_bytes,
                limit_bytes: sample.limit_bytes,
                sampled_at_ms: sample.sampled_at_ms,
            })
        };
        Ok(Output {
            stdout: self.copy(run.stdout_data)?,
            stderr: self.copy(run.stderr_data)?,
            reason: exit.reason,
            code,
            signal,
            memory_limit,
        })
    }
}

pub(crate) fn decode(api: &c::ApiV1, result: u64, item: Option<c::Completion>) -> Result<Output, Error> {
    if result == 0 {
        if let Some(record) = item
            && record.code != 0
            && record.kind == c::KIND_NONE
        {
            return Err(Error::Operation {
                code: record.code,
                message: "No diagnostic supplied".into(),
                partial: None,
            });
        }
        return Err(INVALID);
    }
    let owner = Owner(api, result);
    let read = api.result_view.ok_or(INVALID)?;
    let mut view = c::ResultView {
        struct_size: size_of::<c::ResultView>() as u32,
        kind: 0,
        resource_kind: 0,
        value: ptr::null(),
        error: ptr::null(),
    };
    // SAFETY: the live result belongs to this table and the output is fully writable.
    let status = unsafe { read(result, &mut view) };
    if status != c::STATUS_OK {
        return Err(Error::Status(status));
    }
    if view.struct_size < size_of::<c::ResultView>() as u32
        || view.resource_kind != c::RESOURCE_NONE
        || item.is_some_and(|record| record.kind != view.kind)
    {
        return Err(INVALID);
    }
    let data = match view.kind {
        c::KIND_NONE if view.value.is_null() => None,
        c::KIND_RUN => Some(owner.output(view)?),
        _ => return Err(INVALID),
    };
    if !view.error.is_null() {
        let diagnostic = owner.read(view.error)?;
        if diagnostic.code == 0 || item.is_some_and(|record| record.code != diagnostic.code) {
            return Err(INVALID);
        }
        return Err(Error::Operation {
            code: diagnostic.code,
            message: owner.text(diagnostic.message)?,
            partial: data.map(Box::new),
        });
    }
    if let Some(record) = item {
        if record.code != 0 {
            return Err(Error::Operation {
                code: record.code,
                message: "No diagnostic supplied".into(),
                partial: data.map(Box::new),
            });
        }
        return data.ok_or(INVALID);
    }
    Err(INVALID)
}
