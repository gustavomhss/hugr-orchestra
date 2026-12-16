//! No remote facts become local process events.
use crate::live::source::actions::{Contact, Snapshot};

/// Bounded changes from a single authorized collection.
pub struct Remote {
    pub(crate) current: Option<Snapshot>,
    pub(crate) contact: Contact,
    pub(crate) confirmed: Option<u64>,
    pub(crate) changed: Option<u64>,
    pub(crate) revision: u64,
}
impl Default for Remote {
    fn default() -> Self {
        Self {
            current: None,
            contact: Contact::Pending,
            confirmed: None,
            changed: None,
            revision: 0,
        }
    }
}
/// Separate workflow and job outcomes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Counts {
    /// Jobs that ended.
    pub ended: usize,
    /// Successful jobs.
    pub passed: usize,
    /// Complete denominator only.
    pub total: Option<u64>,
    /// A failure, including one in an observed step.
    pub failed: bool,
}
fn failed(c: Option<&str>) -> bool {
    matches!(c, Some("failure" | "timed_out" | "startup_failure"))
}
impl crate::live::source::actions::Job {
    /// An observed job or step failure, independent of global conclusion.
    pub fn failed(&self) -> bool {
        failed(self.conclusion.as_deref()) || self.steps.values().any(|s| failed(s.conclusion.as_deref()))
    }
}
impl Remote {
    pub(crate) fn update(&mut self, next: Option<Snapshot>, contact: Contact, now: u64) {
        let mut changed = contact != self.contact;
        self.contact = contact;
        if contact == Contact::Denied {
            self.current = None;
            self.confirmed = None;
        } else if let Some(data) = next {
            changed |= self.current.as_ref() != Some(&data);
            self.current = Some(data);
            self.confirmed = Some(now);
        }
        if changed {
            self.revision += 1;
            self.changed = Some(now);
        }
    }
    /// Authorized callers can inspect the attempt and its step details on demand.
    pub fn snapshot(&self) -> Option<&Snapshot> {
        self.current.as_ref()
    }
    /// Attempt and job status summarized without exposing job names or logs.
    pub fn counts(&self) -> Option<Counts> {
        let x = self.current.as_ref()?;
        let mut c = Counts {
            ended: 0,
            passed: 0,
            total: x.total,
            failed: failed(x.conclusion.as_deref()),
        };
        for j in x.jobs.values() {
            c.ended += usize::from(j.status == "completed");
            c.passed += usize::from(j.conclusion.as_deref() == Some("success"));
            c.failed |= j.failed();
        }
        Some(c)
    }
    /// A confirmed global end is independent of job failures and of local deadlines.
    pub fn ended(&self) -> bool {
        self.current.as_ref().is_some_and(|x| x.status == "completed")
    }
    pub(crate) fn closed(&self) -> bool {
        self.ended() || matches!(self.contact, Contact::Denied | Contact::Exhausted)
    }
    /// Connection status, independent of the workflow.
    pub fn contact(&self) -> Contact {
        self.contact
    }
    /// Milliseconds since last read and since the last meaningful change, respectively.
    pub fn ages(&self, now: u64) -> [Option<u64>; 2] {
        [self.confirmed, self.changed].map(|n| n.and_then(|t| now.checked_sub(t)))
    }
}
