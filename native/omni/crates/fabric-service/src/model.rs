//! Wire values for per-user observation and session attribution, independent of the SDK protocol.

#[cfg(any(target_os = "linux", target_os = "macos", test))]
use serde::Deserialize;
use serde::Serialize;

pub(crate) const VERSION: u8 = 2;
#[cfg(any(target_os = "linux", target_os = "macos"))]
pub(crate) const SCAN_INTERVAL_MS: u64 = 1000;
pub(crate) const STALE_AFTER_MS: u64 = 5000;
pub(crate) const MAX_RECORDS: usize = 4096;

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(deny_unknown_fields)]
#[cfg(any(target_os = "linux", target_os = "macos", test))]
pub(crate) struct Identity {
    pub pid: u32,
    pub birth: String,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
#[cfg(any(target_os = "linux", target_os = "macos", test))]
pub(crate) enum Signal {
    #[default]
    Term,
    Kill,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Process {
    pub pid: u32,
    pub parent_pid: Option<u32>,
    pub name: String,
    pub birth: String,
    pub mode: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
    pub capabilities: Capabilities,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Capabilities {
    pub observation: bool,
    pub signal: &'static str,
    pub tree_stop: bool,
    pub stdio: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Sample {
    pub sampled_at_ms: Option<u64>,
    pub last_attempt_at_ms: Option<u64>,
    pub age_ms: Option<u64>,
    pub complete: bool,
    pub stale: bool,
    pub error: Option<String>,
    pub unavailable_count: usize,
}

#[derive(Clone, Debug, Serialize)]
pub(crate) struct Service {
    pub pid: u32,
    pub version: &'static str,
    pub platform: &'static str,
}

#[derive(Clone, Debug, Serialize)]
pub(crate) struct Coverage {
    pub mode: &'static str,
    pub scope: &'static str,
    pub automatic: bool,
    pub managed: usize,
    pub sessions: usize,
    pub limitations: Vec<&'static str>,
}

#[derive(Clone, Debug, Serialize)]
pub(crate) struct Counts {
    pub observed: usize,
    pub managed: usize,
    pub returned: usize,
    pub omitted: usize,
}

#[derive(Clone, Debug, Serialize)]
pub(crate) struct Status {
    pub service: Service,
    pub coverage: Coverage,
    pub sample: Sample,
    pub counts: Counts,
}

#[derive(Clone, Debug, Serialize)]
pub(crate) struct Listing {
    #[serde(flatten)]
    pub status: Status,
    pub processes: Vec<Process>,
}

#[derive(Debug, Serialize)]
pub(crate) struct ApiError {
    pub code: &'static str,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<Box<Status>>,
}

impl ApiError {
    pub(crate) fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            status: None,
        }
    }

    pub(crate) fn with_status(mut self, status: Status) -> Self {
        self.status = Some(Box::new(status));
        self
    }
}

#[derive(Debug, Serialize)]
#[cfg(any(target_os = "linux", target_os = "macos"))]
pub(crate) struct SignalResult {
    pub outcome: &'static str,
    pub scope: &'static str,
    pub identity: Identity,
    pub signal: Signal,
}
