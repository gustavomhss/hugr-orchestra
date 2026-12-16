//! The C1 adapter owns custody and persistence. A reconnect reads only its retained decision.
use super::{Delivery, Effect, Error, Target};

/// Original request key plus the host's canonical intent, including all destinations.
/// Only the origin interprets the opaque intent. It must not contain sensitive values.
#[derive(Clone, Copy)]
pub struct Request<'a> {
    /// Scoped by the origin and current principal.
    pub key: &'a str,
    /// A different intent under this key is a conflict.
    pub intent: &'a str,
}
/// Origin decision immediately before the first effect.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Refusal {
    /// Missing private producer or supported volume.
    GuaranteeUnavailable,
    /// Name occupied at admission.
    DestinationConflict,
    /// Mission generation changed, including away and back.
    MissionChanged,
    /// Permission, deadline, cancellation or capacity precluded starting.
    Unavailable,
}
/// Path-free observations for both human and agent responses.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct Report {
    /// Origin-confirmed attempt, independent of the current session.
    pub execution: String,
    /// Confirmed root code if available.
    pub root: Option<u32>,
    /// Internal tool work, only when independently reported.
    pub tool_work: Option<bool>,
    /// Per-file evidence in original order.
    pub effects: Vec<Effect>,
    /// A published file remains delivered when unlink is pending.
    pub pending: usize,
    /// Fixed failure reason, including denial, expiry or destination conflict.
    pub failure: Option<Error>,
}
impl Report {
    /// Keep a post-start failure attached to the original attempt.
    pub fn from_delivery(execution: String, root: Option<u32>, tool_work: Option<bool>, delivery: Delivery) -> Self {
        Self {
            execution,
            root,
            tool_work,
            effects: delivery.effects,
            pending: delivery.pending,
            failure: delivery.failure,
        }
    }
    /// None means there is no confirmed overall decision. Never infer authorship from disk.
    pub fn success(&self) -> Option<bool> {
        if self.effects.is_empty() || self.effects.contains(&Effect::Unknown) {
            return None;
        }
        if self.failure.is_some() || !self.effects.iter().all(|e| *e == Effect::Published) {
            return Some(false);
        }
        self.root.map(|code| code == 0)
    }
}
/// Observation returned by the original authority, never a permit to retry.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Answer {
    /// A durable claim exists, final confirmation is unavailable.
    Pending,
    /// No command started and no file was delivered.
    NotStarted(Refusal),
    /// Attempt facts, including any uncertain or partial publication.
    Attempt(Report),
}
/// Errors never imply permission to start again.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Failure {
    /// Same key, different intent.
    Conflict,
    /// Missing proof, denied access or unavailable origin.
    Unavailable,
}
/// The adapter is scoped to one authenticated origin. No ledger is owned by Artifacts.
pub trait Origin {
    /// Compare intent and atomically record a fresh request before any effect.
    /// Only the exclusive first owner gets None. Every other caller gets the existing state.
    fn claim(&self, request: Request<'_>) -> Result<Option<Answer>, Failure>;
    /// Check current authorization, deadline, reserves and the original mission generation
    /// under C1's decision boundary. Record the start intent before granting it.
    fn authorize_start(&self, request: Request<'_>) -> Result<(), Refusal>;
    /// Commit facts once. On lost acknowledgement, callers must recover by key.
    fn confirm(&self, request: Request<'_>, answer: Answer) -> Result<Answer, Failure>;
    /// Read only. Missing retention or authority cannot trigger a fresh claim.
    fn recover(&self, key: &str) -> Result<Answer, Failure>;
}

/// Drive a protected request on a host worker. The host supplies a target only when
/// both producer and volume qualify. Its closure binds this exact intent and names.
/// File preparation and publication happen outside the origin's admission transaction.
pub fn submit(
    origin: &impl Origin,
    request: Request<'_>,
    target: Option<&Target<'_>>,
    names: &[&str],
    execute: impl FnOnce(&Target<'_>) -> Report,
) -> Result<Answer, Failure> {
    if let Some(existing) = origin.claim(request)? {
        return Ok(existing);
    }
    let decision = match target {
        None => Answer::NotStarted(Refusal::GuaranteeUnavailable),
        Some(target) => match target.preflight(names) {
            Err(Error::Occupied) => Answer::NotStarted(Refusal::DestinationConflict),
            Err(_) => Answer::NotStarted(Refusal::GuaranteeUnavailable),
            Ok(()) => match origin.authorize_start(request) {
                Err(reason) => Answer::NotStarted(reason),
                Ok(()) => Answer::Attempt(execute(target)),
            },
        },
    };
    origin.confirm(request, decision)
}

impl std::fmt::Display for Answer {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Pending => f.write_str("Awaiting confirmation. Check the original request."),
            Self::NotStarted(reason) => f.write_str(match reason {
                Refusal::GuaranteeUnavailable => "Not started. Choose a supported producer and volume.",
                Refusal::DestinationConflict => "Not started. Open the previous version or choose an unused name.",
                Refusal::MissionChanged => "Not started. Confirm the current mission.",
                Refusal::Unavailable => "Not started. Check access, limits and the deadline.",
            }),
            Self::Attempt(r) => {
                let status = match r.success() {
                    Some(true) => "Succeeded",
                    Some(false) => "Failed",
                    None => "Unconfirmed",
                };
                let root = r.root.map_or_else(|| "unknown".to_owned(), |n| n.to_string());
                let delivered = r.effects.iter().filter(|e| **e == Effect::Published).count();
                write!(
                    f,
                    "{} · {} · root {} · {}/{} delivered",
                    r.execution,
                    status,
                    root,
                    delivered,
                    r.effects.len()
                )?;
                if r.effects.contains(&Effect::Occupied) {
                    f.write_str(". Destination occupied. Existing file preserved.")?
                }
                if r.success().is_none() {
                    f.write_str(". Check the original request before taking further action.")?
                }
                if r.pending > 0 {
                    write!(f, " · {} private names awaiting cleanup", r.pending)?
                }
                Ok(())
            }
        }
    }
}
