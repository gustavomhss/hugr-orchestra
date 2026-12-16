//! Read-only observations. Admission, evidence of creation and cleanup are separate facts.
use crate::{
    access::{Link, Subject, connection, denied},
    entries::{initialize, start},
    guard,
    input::Inputs,
    raw as c,
    reply::Reply,
};
use fabric_runtime::{
    admission::{
        budget::{Balance, Denial},
        queue::{Pressure, Reason, Signal, Status as Queue},
    },
    execution::pipeline,
    owner::{Report, Status},
    state::identity::{Mission, Session},
};
use std::time::{Duration, Instant};

pub(crate) struct Request {
    pub priority: u32,
    pub conditions: Vec<c::ResourceCondition>,
    pub key: String,
    pub session: String,
    pub mission: Option<String>,
    pub state: u32,
    pub reason: u32,
    pub report: Option<Report>,
    pub stages: Option<pipeline::Report>,
    pub cancel: bool,
    pub binary: bool,
    pub services: Vec<fabric_runtime::services::Service>,
}

fn reason(cause: Reason) -> u32 {
    match cause {
        Reason::Capacity(_) | Reason::Older(_) => c::REQUEST_REASON_CAPACITY,
        Reason::Pressure(Pressure::High(s) | Pressure::Critical(s)) => match s {
            Signal::Load => c::REQUEST_REASON_HIGH_LOAD,
            Signal::Memory => c::REQUEST_REASON_MEMORY_PRESSURE,
            Signal::Battery => c::REQUEST_REASON_LOW_BATTERY,
        },
        _ => c::REQUEST_REASON_ABSENT,
    }
}

// Creation survives an owner restart. Fresh custody does not. Neither proves
// cleanup, and an observed decision can precede release of the debit.
fn observation(r: &Report) -> Option<(u32, u32)> {
    match r.receipt.status {
        Status::Prevented => Some((c::REQUEST_STATE_NOT_STARTED, c::REQUEST_REASON_CREATION_FAILED)),
        Status::Cleaned => Some((c::REQUEST_STATE_FINISHED, 0)),
        Status::Outstanding if r.start_known && r.started => {
            if r.outcome != pipeline::Outcome::Unknown || r.exit_code.is_some() {
                Some((c::REQUEST_STATE_FINISHED, 0))
            } else if r.live {
                Some((c::REQUEST_STATE_ACTIVE, 0))
            } else {
                None
            }
        }
        Status::Outstanding => None,
    }
}

impl Request {
    pub(crate) fn service(key: String, session: String, mission: Option<String>) -> Self {
        Self {
            priority: c::PRIORITY_DEFAULT,
            conditions: Vec::new(),
            key,
            session,
            mission,
            state: c::REQUEST_STATE_FINISHED,
            reason: 0,
            report: None,
            stages: None,
            cancel: false,
            binary: false,
            services: Vec::new(),
        }
    }
    pub(crate) async fn load(link: &Link, key: &str, report: Option<Report>) -> Option<Self> {
        let managed = &link.host.managed;
        let mut report = match report {
            Some(r) => Some(r),
            None => managed.lookup(key).await.ok()?,
        };
        let mut mission = None;
        let mut session = String::new();
        let (state, why) = if let Some(r) = &report {
            if let Some(s) = managed.owner().admitted_session(r.receipt.obligation).await.ok()? {
                session = s.id;
                mission = s.mission;
            }
            observation(r)?
        } else {
            let Some(status) = managed.owner().queue_status(key).await.ok()? else {
                let group = managed.owner().service_request(key).await.ok()??;
                return Self::service_status(key, group);
            };
            match status {
                Queue::Queued(r) => (c::REQUEST_STATE_QUEUED, reason(r)),
                Queue::Denied(d) => (
                    c::REQUEST_STATE_NOT_STARTED,
                    match d {
                        Denial::Cancelled => c::REQUEST_REASON_CANCELLED,
                        Denial::Expired => c::REQUEST_REASON_EXPIRED,
                        Denial::MissionChanged => c::REQUEST_REASON_MISSION_CHANGED,
                        Denial::ExceedsBudget(_) => c::REQUEST_REASON_CAPACITY_EXCEEDED,
                        Denial::UnsupportedLimit => c::REQUEST_REASON_GUARANTEE_UNAVAILABLE,
                        _ => c::REQUEST_REASON_REFUSED,
                    },
                ),
                _ => return None,
            }
        };
        if let Some(r) = report.as_mut()
            && !link.permits(&Subject::Request(key.into()), c::ACTION_READ_OUTPUT)
        {
            r.stdout.clear();
            r.stderr.clear();
            r.output_available = false;
        }
        Some(Self {
            priority: c::PRIORITY_DEFAULT,
            conditions: Vec::new(),
            key: key.into(),
            session,
            mission,
            state,
            reason: why,
            report,
            stages: None,
            cancel: false,
            binary: true,
            services: Vec::new(),
        })
    }

    pub(crate) fn redact(&mut self) {
        self.stages = None;
        if let Some(r) = &mut self.report {
            r.stdout.clear();
            r.stderr.clear();
            r.output_available = false;
        }
    }

    fn service_status(key: &str, group: fabric_runtime::services::ServiceRequest) -> Option<Self> {
        use fabric_runtime::services::Failure;
        let mut r = Self::service(key.into(), group.session, group.mission);
        r.cancel = group.cancel_requested;
        match group.outcome {
            Some(Ok(services)) => r.services = services,
            None => {
                r.state = if group.started {
                    c::REQUEST_STATE_ACTIVE
                } else {
                    c::REQUEST_STATE_QUEUED
                }
            }
            Some(Err(Failure::Unavailable)) => return None,
            Some(Err(error)) => {
                if !group.started {
                    r.state = c::REQUEST_STATE_NOT_STARTED;
                }
                r.reason = match error {
                    Failure::Cancelled => c::REQUEST_REASON_CANCELLED,
                    Failure::Expired => c::REQUEST_REASON_EXPIRED,
                    Failure::Conflict(_) => c::REQUEST_REASON_CONFLICT,
                    Failure::Binding => c::REQUEST_REASON_MISSION_CHANGED,
                    _ => c::REQUEST_REASON_REFUSED,
                }
            }
        }
        Some(r)
    }

    fn condition(&self, condition: u32) -> Option<u32> {
        let final_state = matches!(self.state, c::REQUEST_STATE_NOT_STARTED | c::REQUEST_STATE_FINISHED);
        let observed = match condition {
            c::CONDITION_STARTED => self.report.as_ref().is_some_and(|r| r.started),
            c::CONDITION_FINAL => final_state,
            c::CONDITION_CLEANED => {
                self.state == c::REQUEST_STATE_NOT_STARTED
                    || self
                        .report
                        .as_ref()
                        .is_some_and(|r| r.receipt.status == Status::Cleaned)
            }
            _ => return Some(c::READ_STATUS_CONDITION_UNREACHABLE),
        };
        if observed {
            Some(c::READ_STATUS_OBSERVED)
        } else if final_state && condition == c::CONDITION_STARTED {
            Some(c::READ_STATUS_CONDITION_UNREACHABLE)
        } else {
            None
        }
    }
}

#[test]
fn recovered_start_is_not_proof_of_live_custody() {
    use fabric_runtime::owner::Receipt;
    let mut report = Report {
        receipt: Receipt {
            owner: 1,
            obligation: 1,
            status: Status::Outstanding,
        },
        start_known: true,
        started: true,
        live: false,
        exit_code: None,
        stdout: Vec::new(),
        stderr: Vec::new(),
        output_available: false,
        output_complete: false,
        timed_out: false,
        cancelled: false,
        outcome: pipeline::Outcome::Unknown,
    };
    assert_eq!(observation(&report), None);
    report.live = true;
    assert_eq!(observation(&report), Some((c::REQUEST_STATE_ACTIVE, 0)));
    report.live = false;
    report.outcome = pipeline::Outcome::Failure;
    assert_eq!(observation(&report), Some((c::REQUEST_STATE_FINISHED, 0)));
    report.outcome = pipeline::Outcome::Unknown;
    report.exit_code = Some(0);
    assert_eq!(observation(&report), Some((c::REQUEST_STATE_FINISHED, 0)));

    let mut request = Request::service("request".into(), "session".into(), None);
    request.report = Some(report.clone());
    assert_eq!(request.result(), c::REQUEST_RESULT_ABSENT);
    report.output_available = true;
    for (outcome, expected) in [
        (pipeline::Outcome::Success, c::REQUEST_RESULT_SUCCESS),
        (pipeline::Outcome::OutputLimit, c::REQUEST_RESULT_FAILURE),
        (pipeline::Outcome::Failure, c::REQUEST_RESULT_FAILURE),
    ] {
        report.outcome = outcome;
        request.report = Some(report.clone());
        assert_eq!(request.result(), expected);
        request.redact();
        assert_eq!(request.result(), expected);
    }
}

pub(crate) enum Rows {
    Sessions(Vec<Session>),
    Missions(Vec<Mission>),
    Request(Box<Request>),
    Resources(Vec<Balance>, Vec<c::ResourceCondition>),
    Services(Vec<fabric_runtime::services::Service>, bool),
}

pub(crate) unsafe extern "C" fn read(
    ctx: u64,
    tag: u64,
    id: u64,
    ptr: *const c::StateQuery,
    op: *mut u64,
    error: *mut u64,
) -> u32 {
    guard(|| {
        initialize(op, error)?;
        let link = connection(ctx, id)?;
        // SAFETY: the query selector and any optional nested fields are borrowed through return.
        let i = unsafe { Inputs::new() };
        let q = i.prefix(ptr)?;
        let subject = i.subject(&link, q.subject)?;
        let mode = q.mode;
        let projection = q.projection;
        let condition = q.condition;
        let conditions = i.array(q.conditions, q.condition_count)?.to_vec();
        let wait = (!q.wait_ns.is_null())
            .then(|| i.fixed(q.wait_ns).map(Duration::from_nanos))
            .transpose()?;
        if !matches!(mode, c::QUERY_MODE_NOW | c::QUERY_MODE_AFTER | c::QUERY_MODE_UNTIL)
            || (mode == c::QUERY_MODE_AFTER) == q.after.is_null()
            || (mode == c::QUERY_MODE_UNTIL) == (condition == c::CONDITION_ABSENT)
        {
            return Err(c::STATUS_INVALID_ARGUMENT);
        }
        if !q.after.is_null() {
            i.bytes(i.fixed(q.after)?)?;
        }
        let gap = mode == c::QUERY_MODE_AFTER;
        start(ctx, tag, op, |cancel| async move {
            let owner = link.host.managed.owner();
            let observed = c::READ_STATUS_OBSERVED;
            let mut delay = Duration::from_millis(5);
            let begin = Instant::now();
            loop {
                if !link.permits(&subject, c::ACTION_READ_STATE) {
                    return denied();
                }
                if !conditions.is_empty() && projection != c::PROJECTION_RESOURCES {
                    return Reply::failure(
                        c::ERROR_INVALID_ARGUMENT,
                        "Conditions require resource projection.".into(),
                    );
                }
                let rows = match (&subject, projection) {
                    (Subject::Service(session, name, attempt), _) => {
                        let list = if attempt.is_some() {
                            owner.service_history(session).await
                        } else {
                            owner.services(session).await
                        };
                        list.map(|mut services| {
                            services.retain(|s| s.name == *name && attempt.is_none_or(|a| s.attempt == a));
                            Rows::Services(services, attempt.is_some())
                        })
                    }
                    (Subject::Terminal(..), _) | (Subject::Request(_), c::PROJECTION_TERMINAL) => {
                        if mode == c::QUERY_MODE_UNTIL {
                            return Reply::unsupported();
                        }
                        return crate::terminal::view(&link, &subject, gap);
                    }
                    (Subject::Origin, c::PROJECTION_SESSIONS) => owner.sessions().await.map(Rows::Sessions),
                    (Subject::Origin, c::PROJECTION_MISSIONS) => owner.missions().await.map(Rows::Missions),
                    (Subject::Origin | Subject::Target(_), c::PROJECTION_RESOURCES) => {
                        owner.resources().await.map(|mut rows| {
                            if matches!(&subject, Subject::Target(_)) {
                                rows.retain(|b| b.scope == "target");
                            }
                            Rows::Resources(rows, conditions.clone())
                        })
                    }
                    (Subject::Session(id), _) => {
                        owner.session(id).await.map(|s| Rows::Sessions(s.into_iter().collect()))
                    }
                    (Subject::Mission(id), _) => owner.missions().await.map(|mut m| {
                        m.retain(|x| x.id == *id);
                        Rows::Missions(m)
                    }),
                    (Subject::Request(key), _) => {
                        let Some(request) = Request::load(&link, key, None).await else {
                            return Reply::snapshot(&link, None, c::READ_STATUS_UNAVAILABLE, gap);
                        };
                        Ok(Rows::Request(Box::new(request)))
                    }
                    _ => return Reply::unsupported(),
                };
                if !link.permits(&subject, c::ACTION_READ_STATE) {
                    return denied();
                }
                let rows = match rows {
                    Ok(r) => r,
                    Err(e) => return Reply::owner_error(e),
                };
                let status = match (&rows, mode) {
                    (Rows::Request(r), c::QUERY_MODE_UNTIL) => r.condition(condition),
                    (Rows::Services(list, _), c::QUERY_MODE_UNTIL) if condition == c::CONDITION_READY => {
                        use fabric_runtime::services::ServiceState;
                        match list.first().map(|s| s.state) {
                            Some(ServiceState::Ready) => Some(observed),
                            Some(ServiceState::Failed | ServiceState::Stopped) => {
                                Some(c::READ_STATUS_CONDITION_UNREACHABLE)
                            }
                            _ => None,
                        }
                    }
                    (_, c::QUERY_MODE_UNTIL) => return Reply::unsupported(),
                    _ => Some(observed),
                };
                if let Some(status) = status {
                    return Reply::snapshot(&link, Some(rows), status, gap);
                }
                let remaining = wait.map(|d| d.saturating_sub(begin.elapsed()));
                if remaining == Some(Duration::ZERO) {
                    return Reply::snapshot(&link, Some(rows), c::READ_STATUS_WAIT_EXPIRED, gap);
                }
                let timer = tokio::time::sleep(remaining.map_or(delay, |r| r.min(delay)));
                if cancel
                    .run_until_cancelled(link.closed.run_until_cancelled(timer))
                    .await
                    .flatten()
                    .is_none()
                {
                    return Reply::failure(c::ERROR_ABORTED, "Observation cancelled.".into());
                }
                delay = (delay * 2).min(Duration::from_millis(250));
            }
        })
    })
}
