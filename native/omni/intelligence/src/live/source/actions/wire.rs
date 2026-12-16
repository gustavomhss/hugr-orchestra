//! Only the fields required for a bounded attempt snapshot, including stage IDs.
use super::Error;
use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Deserialize)]
struct Repository {
    full_name: String,
}
#[derive(Deserialize)]
pub(super) struct Run {
    id: u64,
    repository: Repository,
    run_attempt: u64,
    head_sha: Option<String>,
    status: String,
    conclusion: Option<String>,
}
#[derive(Deserialize)]
struct Page {
    total_count: u64,
    jobs: Vec<Item>,
}
#[derive(Deserialize)]
struct Item {
    id: u64,
    run_id: u64,
    run_attempt: u64,
    name: String,
    status: String,
    conclusion: Option<String>,
    steps: Option<Vec<Step>>,
}
#[derive(Deserialize, Debug, Clone, PartialEq, Eq)]
/// One stage, keyed by its number within its job.
pub struct Step {
    /// Ordinal within the job.
    pub number: u64,
    /// Display label.
    pub name: String,
    /// Remote status.
    pub status: String,
    /// Remote conclusion when present.
    pub conclusion: Option<String>,
}
/// Jobs are keyed by ID, even if names collide.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Job {
    /// Display label.
    pub name: String,
    /// Remote status.
    pub status: String,
    /// Remote conclusion.
    pub conclusion: Option<String>,
    /// Available steps ordered by number.
    pub steps: BTreeMap<u64, Step>,
}
/// Confirmations from one round, never stitched across polls.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Snapshot {
    /// Host-relative repository.
    pub repository: String,
    /// Run ID.
    pub run: u64,
    /// Pinned attempt.
    pub attempt: u64,
    /// Commit if supplied by GitHub.
    pub sha: Option<String>,
    /// Attempt status, separate from every job.
    pub status: String,
    /// Global conclusion only.
    pub conclusion: Option<String>,
    /// Bounded jobs from this round.
    pub jobs: BTreeMap<u64, Job>,
    /// Complete and consistent total or unknown.
    pub total: Option<u64>,
}
pub(super) struct Round {
    pub data: Snapshot,
    count: Option<u64>,
    consistent: bool,
}
fn safe(s: &str) -> bool {
    !s.is_empty() && s.len() <= 512 && !s.chars().any(char::is_control)
}
fn valid(status: &str, conclusion: &Option<String>) -> bool {
    safe(status) && conclusion.as_ref().is_none_or(|x| status == "completed" && safe(x))
}
impl Round {
    pub fn start(bytes: &[u8], target: &super::Target) -> Result<Self, Error> {
        let x: Run = serde_json::from_slice(bytes).map_err(|_| Error::Invalid)?;
        if x.id != target.run
            || !x.repository.full_name.eq_ignore_ascii_case(&target.repository)
            || x.run_attempt == 0
            || target.attempt.is_some_and(|n| n != x.run_attempt)
        {
            return Err(Error::Stale);
        }
        if !valid(&x.status, &x.conclusion) || x.head_sha.as_deref().is_some_and(|s| !safe(s)) {
            return Err(Error::Invalid);
        }
        Ok(Self {
            data: Snapshot {
                repository: target.repository.clone(),
                run: x.id,
                attempt: x.run_attempt,
                sha: x.head_sha,
                status: x.status,
                conclusion: x.conclusion,
                jobs: BTreeMap::new(),
                total: None,
            },
            count: None,
            consistent: true,
        })
    }
    pub fn page(&mut self, bytes: &[u8]) -> Result<bool, Error> {
        let page: Page = serde_json::from_slice(bytes).map_err(|_| Error::Invalid)?;
        if page.jobs.len() > 100 {
            return Err(Error::Limit);
        }
        let mut entries = BTreeMap::new();
        for item in page.jobs {
            if item.run_id != self.data.run || item.run_attempt != self.data.attempt {
                return Err(Error::Stale);
            }
            if item.id == 0 || !safe(&item.name) || !valid(&item.status, &item.conclusion) {
                return Err(Error::Invalid);
            }
            let mut steps = BTreeMap::new();
            for step in item.steps.unwrap_or_default() {
                if !safe(&step.name)
                    || !valid(&step.status, &step.conclusion)
                    || steps.insert(step.number, step).is_some()
                {
                    return Err(Error::Conflict);
                }
            }
            let job = Job {
                name: item.name,
                status: item.status,
                conclusion: item.conclusion,
                steps,
            };
            if let Some(old) = self.data.jobs.get(&item.id).or_else(|| entries.get(&item.id)) {
                if old != &job {
                    return Err(Error::Conflict);
                }
            } else {
                entries.insert(item.id, job);
            }
        }
        self.consistent &= self.count.is_none_or(|count| count == page.total_count);
        self.count = Some(page.total_count);
        let added = entries.len();
        self.data.jobs.append(&mut entries);
        let n = self.data.jobs.len() as u64;
        if self.consistent && n == page.total_count {
            self.data.total = Some(n);
        }
        Ok(self.consistent && added > 0 && n < page.total_count)
    }
}
