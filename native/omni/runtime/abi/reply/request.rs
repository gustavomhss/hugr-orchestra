//! Materialize observations only after the final permission check.
use super::{Reply, c, pipeline, ptr};
use crate::{
    access::Link,
    requests::execution,
    state::{Request, Rows},
};
use fabric_runtime::{
    admission::budget::Balance,
    owner::{Report, Status},
};

fn decision(r: &Report) -> u32 {
    if r.timed_out {
        c::REQUEST_RESULT_TIMEOUT
    } else if r.cancelled {
        c::REQUEST_RESULT_CANCELLED
    } else if r.output_available && !r.output_complete {
        c::REQUEST_RESULT_FAILURE
    } else {
        match r.exit_code {
            Some(0) => c::REQUEST_RESULT_SUCCESS,
            Some(_) => c::REQUEST_RESULT_FAILURE,
            None => c::REQUEST_RESULT_ABSENT,
        }
    }
}

fn bytes(data: Vec<u8>, binary: bool) -> Vec<u8> {
    if binary {
        return data;
    }
    String::from_utf8(data)
        .unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned())
        .into_bytes()
}

impl Reply {
    fn facts(&mut self, r: Report, binary: bool) -> *const c::ExecutionFacts {
        if !r.started {
            return ptr::null();
        }
        let execution_id = self.text(&execution(r.receipt));
        let cleanup = match r.receipt.status {
            Status::Cleaned => c::CLEANUP_CONFIRMED,
            Status::Outstanding => c::CLEANUP_PENDING,
            Status::Prevented => c::CLEANUP_NOT_APPLICABLE,
        };
        let root = r.exit_code.map_or(ptr::null(), |exit_code| {
            self.keep(c::ExitView {
                struct_size: size_of::<c::ExitView>() as u32,
                reason: if r.cancelled {
                    c::EXIT_REASON_ABORTED
                } else if r.timed_out {
                    c::EXIT_REASON_TIMEOUT
                } else {
                    c::EXIT_REASON_EXIT
                },
                native_kind: c::NATIVE_KIND_EXIT_CODE,
                exit_code,
                signal: c::Bytes {
                    len: 0,
                    data: ptr::null(),
                },
                memory_limit: ptr::null(),
            })
        });
        let outcome = if r.output_available && !root.is_null() {
            let stdout_data = self.buffer(bytes(r.stdout, binary));
            let stderr_data = self.buffer(bytes(r.stderr, binary));
            self.keep(c::RunOutcome {
                struct_size: size_of::<c::RunOutcome>() as u32,
                format: if binary { c::FORMAT_BYTES } else { c::FORMAT_UTF8 },
                exit: root,
                stdout_data,
                stderr_data,
            })
        } else {
            ptr::null()
        };
        self.keep(c::ExecutionFacts {
            struct_size: size_of::<c::ExecutionFacts>() as u32,
            cleanup,
            execution_id,
            root,
            outcome,
            error: ptr::null(),
        })
    }

    fn request_view(&mut self, link: &Link, r: Request) -> c::RequestState {
        let applied = match &r.report {
            Some(report) if report.started => c::APPLIED_YES,
            _ if r.state == c::REQUEST_STATE_NOT_STARTED => c::APPLIED_NO,
            _ => c::APPLIED_UNKNOWN,
        };
        let resources = self.evidence(&r.conditions, applied);
        let mut result = r.report.as_ref().map_or(c::REQUEST_RESULT_ABSENT, decision);
        if !r.services.is_empty() && r.report.is_none() && r.state == c::REQUEST_STATE_FINISHED {
            result = c::REQUEST_RESULT_SUCCESS;
        }
        let stages = if let Some(stage) = r.stages {
            result = pipeline::outcome(stage.result);
            self.links(
                stage,
                r.binary,
                r.report.as_ref().map(|report| execution(report.receipt)),
            )
        } else {
            ptr::null()
        };
        let execution = if stages.is_null() {
            r.report.map_or(ptr::null(), |report| self.facts(report, r.binary))
        } else {
            ptr::null()
        };
        let key = c::RequestKey {
            origin_id: self.text(link.origin()),
            request_id: self.text(&r.key),
        };
        c::RequestState {
            struct_size: size_of::<c::RequestState>() as u32,
            state: r.state,
            key,
            session_id: self.text(&r.session),
            mission_id: self.string_ptr(r.mission.as_deref()),
            target_id: self.string_ptr(Some(&link.target())),
            retention_ms: 86_400_000,
            reason: r.reason,
            result,
            ended_at_ms: ptr::null(),
            priority: r.priority,
            cancel_state: if r.cancel {
                c::CANCEL_STATE_REQUESTED
            } else {
                c::CANCEL_STATE_UNKNOWN
            },
            queued_ns: ptr::null(),
            remaining_ns: ptr::null(),
            queue: ptr::null(),
            resources,
            resource_count: r.conditions.len(),
            execution,
            interaction_execution_id: ptr::null(),
            services: self.service_links(link, &r.services),
            stages,
            diagnostic: ptr::null(),
            position: ptr::null(),
        }
    }

    pub(crate) fn request(link: &Link, r: Request) -> Self {
        let mut reply = Self::empty(c::KIND_REQUEST);
        let value = reply.request_view(link, r);
        reply.value(value);
        reply
    }

    fn evidence(&mut self, conditions: &[c::ResourceCondition], applied: u32) -> *const c::ResourceEvidence {
        let rows = conditions
            .iter()
            .map(|&condition| {
                let support = match (condition.mode, condition.metric, condition.scope) {
                    (
                        c::RESOURCE_MODE_RESERVE,
                        c::METRIC_SLOTS | c::METRIC_CPU_UNITS | c::METRIC_MEMORY_BYTES,
                        c::SCOPE_MACHINE | c::SCOPE_SESSION | c::SCOPE_MISSION,
                    ) => c::SUPPORT_SUPPORTED,
                    (c::RESOURCE_MODE_MONITOR_STOP, c::METRIC_RSS_BYTES, c::SCOPE_TREE) => c::SUPPORT_SUPPORTED,
                    _ => c::SUPPORT_UNSUPPORTED,
                };
                let applied = if applied == c::APPLIED_YES && support != c::SUPPORT_SUPPORTED {
                    c::APPLIED_UNKNOWN
                } else {
                    applied
                };
                c::ResourceEvidence {
                    condition,
                    support,
                    applied,
                    maximum: ptr::null(),
                }
            })
            .collect();
        self.list(rows)
    }

    fn resources(
        &mut self,
        link: &Link,
        balances: Vec<Balance>,
        conditions: Vec<c::ResourceCondition>,
    ) -> c::ResourceState {
        let mut rows = Vec::new();
        for b in balances {
            let (scope, id) = if let Some(m) = b.scope.strip_prefix("mission.") {
                (c::SCOPE_MISSION, m.to_owned())
            } else if let Some(s) = b.scope.strip_prefix("session.") {
                (c::SCOPE_SESSION, s.to_owned())
            } else {
                (c::SCOPE_MACHINE, link.target())
            };
            let scope_id = self.text(&id);
            for (metric, limit, used) in [
                (c::METRIC_SLOTS, Some(b.budget.slots), b.used),
                (c::METRIC_CPU_UNITS, b.budget.cpu_units, b.cpu_units),
                (c::METRIC_MEMORY_BYTES, b.budget.memory_bytes, b.memory_bytes),
            ] {
                if let Some(limit) = limit {
                    let (protected_free, reserved_interactive) = if metric == c::METRIC_SLOTS {
                        (self.keep(b.protected_free), self.keep(b.budget.reserved_interactive))
                    } else {
                        (ptr::null(), ptr::null())
                    };
                    rows.push(c::BudgetBalance {
                        scope,
                        metric,
                        scope_id,
                        limit: self.keep(limit),
                        in_use: self.keep(used),
                        protected_free,
                        reserved_interactive,
                    });
                }
            }
        }
        c::ResourceState {
            struct_size: size_of::<c::ResourceState>() as u32,
            pressure: c::PRESSURE_UNKNOWN,
            target_id: self.text(&link.target()),
            evidence: self.evidence(&conditions, c::APPLIED_NOT_APPLICABLE),
            evidence_count: conditions.len(),
            balance_count: rows.len(),
            balances: self.list(rows),
            queued_count: ptr::null(),
        }
    }

    fn row<T: Copy + 'static>(&mut self, kind: u32, item: T) -> c::StateRow {
        c::StateRow {
            kind,
            value: self.keep(item).cast(),
        }
    }

    pub(crate) fn snapshot(link: &Link, rows: Option<Rows>, status: u32, gap: bool) -> Self {
        let mut reply = Self::empty(c::KIND_SNAPSHOT);
        let origin_id = reply.text(link.origin());
        let data = match rows {
            Some(Rows::Services(list, exact)) => list.iter().map(|s| reply.service_row(link, s, exact)).collect(),
            Some(Rows::Sessions(list)) => list
                .iter()
                .map(|s| {
                    let value = reply.session_view(link.origin(), s);
                    reply.row(c::ROW_SESSION, value)
                })
                .collect(),
            Some(Rows::Missions(list)) => list
                .iter()
                .map(|m| {
                    let value = reply.mission_view(link.origin(), m);
                    reply.row(c::ROW_MISSION, value)
                })
                .collect(),
            Some(Rows::Request(r)) => {
                let value = reply.request_view(link, *r);
                vec![reply.row(c::ROW_REQUEST, value)]
            }
            Some(Rows::Resources(b, conditions)) => {
                let value = reply.resources(link, b, conditions);
                vec![reply.row(c::ROW_RESOURCES, value)]
            }
            None => vec![],
        };
        let count = data.len();
        let rows = reply.list(data);
        reply.value(c::StateSnapshot {
            struct_size: size_of::<c::StateSnapshot>() as u32,
            status,
            origin_id,
            position: ptr::null(),
            rows,
            count,
            flags: if gap { c::SNAPSHOT_GAP } else { 0 },
        });
        reply
    }
}
