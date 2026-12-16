//! GitHub-only GET state machine. The authorized host performs each bounded request
//! outside the owner loop. No HTTP client, authentication, shell or scheduler here.
mod wire;
use super::{Error, Grant, token};
use crate::live::observe::Remote;
use wire::Round;
pub use wire::{Job, Snapshot, Step};

/// An explicit GitHub Actions reference.
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct Target {
    repository: String,
    run: u64,
    attempt: Option<u64>,
}
impl Target {
    /// Reject unsupported hosts, paths and ambiguous attempts before any GET.
    pub fn parse(url: &str) -> Result<Self, Error> {
        fn number(s: &str) -> Result<u64, Error> {
            s.parse::<u64>()
                .ok()
                .filter(|n| *n > 0 && n.to_string() == s)
                .ok_or(Error::Invalid)
        }
        let path = url
            .strip_prefix("https://github.com/")
            .filter(|s| s.len() <= 320)
            .ok_or(Error::Invalid)?;
        let parts: Vec<_> = path.strip_suffix('/').unwrap_or(path).split('/').collect();
        let [owner, repo, "actions", "runs", run, rest @ ..] = parts.as_slice() else {
            return Err(Error::Invalid);
        };
        for s in [owner, repo] {
            if matches!(*s, "" | "." | "..") || !s.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b)) {
                return Err(Error::Invalid);
            }
        }
        let attempt = match rest {
            [] => None,
            ["attempts", n] => Some(number(n)?),
            _ => return Err(Error::Invalid),
        };
        Ok(Self {
            repository: format!("{owner}/{repo}").to_ascii_lowercase(),
            run: number(run)?,
            attempt,
        })
    }
}
/// One outbound request, tied to one round and one response.
#[derive(Debug)]
pub struct Get {
    id: u64,
    /// Relative REST path on the host's already-authorized github.com client.
    pub path: String,
    /// Hard cap to apply before buffering the response.
    pub max_bytes: usize,
    /// Monotonic host deadline in milliseconds.
    pub deadline: u64,
}
/// Host transport result. A rate limit carries the later of retry and reset deadlines.
#[derive(Debug, Clone, Copy)]
pub enum Reply<'a> {
    /// Decoded transport body with a successful status.
    Body(&'a [u8]),
    /// Lost connection or transient service error.
    Offline,
    /// Origin revoked access for the group.
    Denied,
    /// Provider retry time in host monotonic milliseconds.
    Limited(u64),
}
/// Independent of workflow state.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Contact {
    /// No confirmed read yet.
    Pending,
    /// Current.
    Online,
    /// Cannot establish current status.
    Offline,
    /// Waiting for provider quota.
    Limited,
    /// Reader no longer authorized.
    Denied,
    /// Retry or request budget exhausted.
    Exhausted,
}
/// Cumulative collection counts, including failed reads.
#[derive(Default, Clone, Copy, Debug)]
pub struct Cost {
    /// Attempt reads.
    pub rounds: u64,
    /// Job pages requested.
    pub pages: u64,
    /// Total GETs.
    pub requests: u64,
    /// Accepted input bytes, including rejected documents within the cap.
    pub bytes: u64,
}

const BYTES: usize = 1024 * 1024;
const PAGES: u8 = 4;
const CADENCE: u64 = 5_000;
/// Serial, demand-driven collection for one authorization context.
pub(crate) struct Feed {
    implicit: bool,
    pub target: Target,
    pub group: u64,
    pub remote: Remote,
    pub cost: Cost,
    active: Option<(u64, u64)>,
    round: Option<Round>,
    remaining: usize,
    page: u8,
    due: u64,
    failures: u8,
}
impl Feed {
    pub fn new(target: Target, group: u64) -> Self {
        Self {
            implicit: target.attempt.is_none(),
            target,
            group,
            remote: Remote::default(),
            cost: Cost::default(),
            active: None,
            round: None,
            remaining: BYTES,
            page: 0,
            due: 0,
            failures: 0,
        }
    }
    pub fn matches(&self, t: &Target) -> bool {
        self.remote.contact != Contact::Denied
            && self.target.run == t.run
            && self.target.repository == t.repository
            && (self.target.attempt == t.attempt || (self.implicit && t.attempt.is_none()))
    }
    pub fn next(&mut self, g: Grant, now: u64) -> Result<Option<Get>, Error> {
        g.check(self.group)?;
        if self.active.is_some_and(|(_, end)| now >= end) {
            self.fail(Contact::Offline, now, 0);
        }
        if self.active.is_some() || self.remote.closed() || now < self.due {
            return Ok(None);
        }
        if self.cost.requests >= 240 {
            self.fail(Contact::Exhausted, now, 0);
            return Ok(None);
        }
        let mut path = format!("/repos/{}/actions/runs/{}", self.target.repository, self.target.run);
        if let Some(n) = self.target.attempt {
            path.push_str(&format!("/attempts/{n}"))
        }
        if self.round.is_some() {
            self.page += 1;
            self.cost.pages += 1;
            path.push_str(&format!("/jobs?per_page=100&page={}", self.page));
        } else {
            self.cost.rounds += 1;
            self.remaining = BYTES;
            self.page = 0;
        }
        self.cost.requests += 1;
        let id = token();
        let deadline = now.saturating_add(10_000);
        self.active = Some((id, deadline));
        Ok(Some(Get {
            id,
            path,
            max_bytes: self.remaining,
            deadline,
        }))
    }
    fn fail(&mut self, mut contact: Contact, now: u64, retry: u64) {
        self.active = None;
        self.failures += 1;
        if self.failures >= 4 && contact != Contact::Denied {
            contact = Contact::Exhausted;
        }
        let data = self.round.take().map(|r| r.data);
        self.remote.update(data, contact, now);
        self.due = retry.max(now.saturating_add(CADENCE << self.failures.min(3)));
    }
    fn body(&mut self, bytes: &[u8], now: u64) -> Result<(), Error> {
        self.remaining = self.remaining.checked_sub(bytes.len()).ok_or(Error::Limit)?;
        self.cost.bytes += bytes.len() as u64;
        if let Some(round) = &mut self.round {
            let more = round.page(bytes)?;
            if more && self.remaining > 0 && self.page < PAGES {
                return Ok(());
            }
        } else {
            let round = Round::start(bytes, &self.target)?;
            self.target.attempt = Some(round.data.attempt);
            self.round = Some(round);
            if self.remaining > 0 {
                return Ok(());
            }
        }
        self.remote
            .update(self.round.take().map(|r| r.data), Contact::Online, now);
        self.due = now.saturating_add(CADENCE);
        self.failures = 0;
        Ok(())
    }
    pub fn accept(&mut self, get: Get, reply: Reply<'_>, now: u64) -> Result<(), Error> {
        let Some((id, deadline)) = self.active else {
            return Err(Error::Stale);
        };
        if id != get.id {
            return Err(Error::Stale);
        }
        self.active = None;
        if now >= deadline {
            self.fail(Contact::Offline, now, 0);
            return Err(Error::Stale);
        }
        match reply {
            Reply::Denied => self.fail(Contact::Denied, now, 0),
            Reply::Limited(retry) => self.fail(Contact::Limited, now, retry),
            Reply::Offline => self.fail(Contact::Offline, now, 0),
            Reply::Body(bytes) => {
                if let Err(err) = self.body(bytes, now) {
                    self.fail(Contact::Offline, now, 0);
                    return Err(err);
                }
            }
        }
        Ok(())
    }
    pub fn owns(&self, get: &Get) -> bool {
        self.active.is_some_and(|(id, _)| get.id == id)
    }
}
