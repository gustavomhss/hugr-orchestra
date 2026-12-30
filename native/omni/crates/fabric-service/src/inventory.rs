//! Current-user snapshots. A failed refresh never replaces known data with an empty success.

use std::time::{Instant, SystemTime, UNIX_EPOCH};

use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

#[cfg(any(target_os = "linux", target_os = "macos", test))]
use crate::model::Identity;
use crate::model::{
    ApiError, Capabilities, Counts, Coverage, Listing, MAX_RECORDS, Process, STALE_AFTER_MS, Sample, Service, Status,
};
#[cfg(any(target_os = "linux", target_os = "macos"))]
use crate::model::{Signal, SignalResult};

#[derive(Default)]
pub(crate) struct Snapshot {
    pub processes: Vec<Process>,
    pub total: usize,
    pub unavailable: usize,
    pub managed: usize,
    pub sessions: usize,
    pub ownership_error: Option<String>,
}

pub(crate) struct Collector {
    #[cfg(target_os = "linux")]
    boot: Option<String>,
    #[cfg(target_os = "linux")]
    state_dir: Option<std::path::PathBuf>,
    startup_error: Option<String>,
    signal_available: bool,
}

impl Collector {
    pub(crate) fn new() -> Self {
        #[cfg(target_os = "linux")]
        {
            let (boot, startup_error) = match crate::sys::linux::boot_id() {
                Ok(boot) => (Some(boot), None),
                Err(error) => (None, Some(format!("Cannot read the kernel boot identity: {error}"))),
            };
            Self {
                boot,
                state_dir: None,
                startup_error,
                signal_available: crate::sys::linux::available(),
            }
        }
        #[cfg(not(target_os = "linux"))]
        {
            Self {
                startup_error: None,
                signal_available: false,
            }
        }
    }

    pub(crate) fn with_state(path: &std::path::Path) -> Self {
        let source = Self::new();
        #[cfg(target_os = "linux")]
        {
            Self {
                state_dir: Some(path.into()),
                ..source
            }
        }
        #[cfg(not(target_os = "linux"))]
        {
            let _ = path;
            source
        }
    }

    pub(crate) fn scan(&self) -> Result<Snapshot, String> {
        if let Some(error) = &self.startup_error {
            return Err(error.clone());
        }
        let mut system = System::new();
        // No CPU, memory, task, command-line, environment, executable-path or cwd refresh is requested.
        let updated = system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing()
                .without_tasks()
                .with_user(UpdateKind::Always),
        );
        let own = system
            .process(Pid::from_u32(std::process::id()))
            .ok_or("Process enumeration did not include the service; inventory is unavailable.")?;
        let owner = own.user_id().ok_or("Cannot identify the service's process owner.")?;
        if updated == 0 {
            return Err("Process enumeration returned no refreshed records.".into());
        }
        let mut pids: Vec<_> = system.processes().keys().copied().collect();
        pids.sort_unstable_by_key(|pid| pid.as_u32());
        let mut snapshot = Snapshot::default();
        #[cfg(target_os = "linux")]
        let ownership = session::Ownership::load(self.state_dir.as_deref(), &mut snapshot);
        let mut observed_self = false;
        for pid in pids {
            let Some(process) = system.process(pid) else { continue };
            if process.user_id() != Some(owner) {
                continue;
            }
            match self.record(process) {
                Ok(Some(mut process)) => {
                    #[cfg(target_os = "linux")]
                    match ownership.classify(&mut process, self.boot.as_deref().unwrap_or("")) {
                        Ok(true) => (),
                        Ok(false) => continue,
                        Err(_) => {
                            snapshot.unavailable += 1;
                            continue;
                        }
                    }
                    #[cfg(not(target_os = "linux"))]
                    let _ = &mut process;
                    observed_self |= process.pid == std::process::id();
                    snapshot.total += 1;
                    snapshot.managed += usize::from(process.mode == "managed");
                    if snapshot.processes.len() < MAX_RECORDS {
                        snapshot.processes.push(process);
                    }
                }
                Ok(None) => (), // The process exited or no longer belongs to this user.
                Err(_) => snapshot.unavailable += 1,
            }
        }
        if !observed_self {
            return Err(
                "The service's native identity could not be observed; refusing an empty or unverifiable sample.".into(),
            );
        }
        Ok(snapshot)
    }

    fn record(&self, process: &sysinfo::Process) -> std::io::Result<Option<Process>> {
        #[cfg(target_os = "linux")]
        {
            let Some(native) = crate::sys::linux::inspect(process.pid().as_u32())? else {
                return Ok(None);
            };
            if !native.owned() {
                return Ok(None);
            }
            let boot = self
                .boot
                .as_deref()
                .ok_or_else(|| std::io::Error::other("missing boot identity"))?;
            let identity = native.identity(boot);
            Ok(Some(Process {
                pid: native.pid,
                parent_pid: native.parent,
                name: native.name,
                birth: identity.birth,
                mode: "observed",
                session_id: None,
                capabilities: self.capabilities(native.pid),
            }))
        }
        #[cfg(not(target_os = "linux"))]
        {
            Ok(Some(Process {
                pid: process.pid().as_u32(),
                parent_pid: process.parent().map(|pid| pid.as_u32()),
                name: process.name().to_string_lossy().chars().take(128).collect(),
                birth: format!("observed-start-seconds:{}", process.start_time()),
                mode: "observed",
                session_id: None,
                capabilities: self.capabilities(process.pid().as_u32()),
            }))
        }
    }

    fn capabilities(&self, pid: u32) -> Capabilities {
        Capabilities {
            observation: true,
            signal: if self.signal_available && pid > 1 && pid != std::process::id() {
                "pidfd"
            } else {
                "none"
            },
            tree_stop: false,
            stdio: false,
        }
    }

    #[cfg(any(target_os = "linux", target_os = "macos"))]
    pub(crate) fn signal(&self, identity: Identity, signal: Signal) -> Result<SignalResult, ApiError> {
        #[cfg(target_os = "linux")]
        {
            let boot = self
                .boot
                .as_deref()
                .ok_or_else(|| ApiError::new("UNSUPPORTED", "The kernel boot identity is unavailable."))?;
            crate::sys::linux::signal(identity, signal, boot)
        }
        #[cfg(not(target_os = "linux"))]
        {
            let _ = (identity, signal);
            Err(ApiError::new(
                "UNSUPPORTED",
                "Individual identity-pinned signals require Linux pidfd support.",
            ))
        }
    }
}

#[derive(Default)]
pub(crate) struct State {
    snapshot: Snapshot,
    last_success: Option<Instant>,
    sampled_at_ms: Option<u64>,
    last_attempt_at_ms: Option<u64>,
    failure: Option<String>,
}

impl State {
    pub(crate) fn update(&mut self, result: Result<Snapshot, String>) {
        self.last_attempt_at_ms = wall_ms();
        match result {
            Ok(snapshot) => {
                self.snapshot = snapshot;
                self.last_success = Some(Instant::now());
                self.sampled_at_ms = wall_ms();
                self.failure = None;
            }
            Err(error) => self.failure = Some(error),
        }
    }

    pub(crate) fn status(&self) -> Status {
        let age_ms = self
            .last_success
            .map(|instant| u64::try_from(instant.elapsed().as_millis()).unwrap_or(u64::MAX));
        let omitted = self.snapshot.total.saturating_sub(self.snapshot.processes.len());
        let partial = omitted > 0 || self.snapshot.unavailable > 0;
        let error = self.failure.clone().or_else(|| self.snapshot.ownership_error.clone()).or_else(|| partial.then(|| format!(
            "Sample is partial: {omitted} records omitted at the {MAX_RECORDS}-record limit; {} identities unavailable.",
            self.snapshot.unavailable,
        )));
        let stale = age_ms.is_none_or(|age| age > STALE_AFTER_MS);
        Status {
            service: Service {
                pid: std::process::id(),
                version: env!("CARGO_PKG_VERSION"),
                platform: std::env::consts::OS,
            },
            coverage: Coverage {
                mode: if self.snapshot.managed > 0 { "mixed" } else { "observed" },
                scope: "current-user",
                automatic: true,
                managed: self.snapshot.managed,
                sessions: self.snapshot.sessions,
                limitations: vec![
                    "Polling can miss short-lived processes.",
                    "Discovery does not acquire process ownership, exit status, standard streams or tree containment.",
                    "Only Linux supports identity-pinned individual signals; permission is rechecked at use.",
                    "Managed ownership is per verified Linux work session; per-process treeStop remains unavailable.",
                ],
            },
            sample: Sample {
                sampled_at_ms: self.sampled_at_ms,
                last_attempt_at_ms: self.last_attempt_at_ms,
                age_ms,
                complete: !stale && error.is_none(),
                stale,
                error,
                unavailable_count: self.snapshot.unavailable,
            },
            counts: Counts {
                observed: self.snapshot.total.saturating_sub(self.snapshot.managed),
                managed: self.snapshot.managed,
                returned: self.snapshot.processes.len(),
                omitted,
            },
        }
    }

    fn require_fresh(&self) -> Result<(), ApiError> {
        let status = self.status();
        if let Some(error) = &self.failure {
            return Err(ApiError::new("SCAN_FAILED", error.clone()).with_status(status));
        }
        if status.sample.stale {
            return Err(ApiError::new("STALE_SNAPSHOT", "No fresh inventory is available.").with_status(status));
        }
        Ok(())
    }

    pub(crate) fn listing(&self) -> Result<Listing, ApiError> {
        self.require_fresh()?;
        Ok(Listing {
            status: self.status(),
            processes: self.snapshot.processes.clone(),
        })
    }

    #[cfg(any(target_os = "linux", target_os = "macos", test))]
    pub(crate) fn authorize_signal(&self, identity: &Identity) -> Result<(), ApiError> {
        self.require_fresh()?;
        let status = self.status();
        if !status.sample.complete {
            return Err(
                ApiError::new("INCOMPLETE_SNAPSHOT", "A partial inventory cannot authorize a signal.")
                    .with_status(status),
            );
        }
        let process = self
            .snapshot
            .processes
            .iter()
            .find(|process| process.pid == identity.pid && process.birth == identity.birth)
            .ok_or_else(|| ApiError::new("NOT_OBSERVED", "Copy an exact process identity from a current list."))?;
        if process.capabilities.signal != "pidfd" {
            return Err(ApiError::new(
                "UNSUPPORTED",
                "This observed process has no individual signal capability.",
            ));
        }
        Ok(())
    }
}

fn wall_ms() -> Option<u64> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .and_then(|time| u64::try_from(time.as_millis()).ok())
}

#[cfg(test)]
mod tests;

#[cfg(target_os = "linux")]
mod session;
