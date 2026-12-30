//! Preserve independent launch, output and cleanup evidence at every declared position.
use super::{Reply, c, code, ptr};
use fabric_runtime::execution::{
    Cleanup, Creation, Failure,
    pipeline::{Outcome, Report, StageOutcome},
    streams::Capture,
};

fn cleanup(value: Cleanup) -> u32 {
    match value {
        Cleanup::Pending => c::CLEANUP_PENDING,
        Cleanup::Lost => c::CLEANUP_FAILED,
        Cleanup::NotRequired => c::CLEANUP_NOT_APPLICABLE,
        Cleanup::Stopped => c::CLEANUP_CONFIRMED,
    }
}

pub(super) fn outcome(value: Outcome) -> u32 {
    match value {
        Outcome::Success => c::REQUEST_RESULT_SUCCESS,
        Outcome::Failure | Outcome::OutputLimit => c::REQUEST_RESULT_FAILURE,
        Outcome::Cancelled => c::REQUEST_RESULT_CANCELLED,
        Outcome::Timeout => c::REQUEST_RESULT_TIMEOUT,
        Outcome::Unknown => c::REQUEST_RESULT_ABSENT,
    }
}

impl Reply {
    fn stage_failure(&mut self, failure: Failure) -> *const c::ErrorView {
        let code = code(failure.code);
        let message = self.buffer(failure.message.as_bytes().to_vec());
        self.keep(c::ErrorView {
            struct_size: size_of::<c::ErrorView>() as u32,
            code,
            message,
        })
    }

    fn stage(&mut self, stage: StageOutcome, id: Option<String>) -> *const c::StageOutcome {
        let facts = stage.facts;
        let launch = match facts.creation {
            Creation::Started => c::LAUNCH_STARTED,
            Creation::Rejected | Creation::Prevented => c::LAUNCH_NOT_STARTED,
            _ => c::LAUNCH_UNKNOWN,
        };
        let error = facts
            .start_failure
            .or(stage.error)
            .or(facts.root_failure)
            .or(facts.cleanup_failure)
            .map_or(ptr::null(), |e| self.stage_failure(e));
        let root = facts.root.map_or(ptr::null(), |exit| self.exit(exit));
        let capture = stage.diagnostic;
        let diagnostic = if launch == c::LAUNCH_STARTED || !capture.data.is_empty() || capture.dropped != 0 {
            let data = self.buffer(capture.data);
            let flags = if capture.dropped != 0 {
                c::DIAGNOSTIC_LOSS_KNOWN | c::DIAGNOSTIC_HAS_LOST_BEFORE
            } else {
                0
            };
            self.keep(c::StageDiagnostic {
                struct_size: size_of::<c::StageDiagnostic>() as u32,
                flags,
                lost_before: capture.dropped,
                data,
            })
        } else {
            ptr::null()
        };
        let execution_id = if launch == c::LAUNCH_STARTED {
            self.string_ptr(id.as_deref())
        } else {
            ptr::null()
        };
        self.keep(c::StageOutcome {
            struct_size: size_of::<c::StageOutcome>() as u32,
            launch,
            execution_id,
            root,
            error,
            diagnostic,
            cleanup: cleanup(facts.cleanup),
        })
    }

    fn pipeline_output(&mut self, capture: Capture, binary: bool) -> *const c::PipelineOutput {
        let integrity = if capture.dropped != 0 {
            c::INTEGRITY_PARTIAL
        } else if capture.complete {
            c::INTEGRITY_COMPLETE
        } else {
            c::INTEGRITY_UNKNOWN
        };
        let bytes = if binary {
            capture.data
        } else {
            String::from_utf8(capture.data)
                .unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned())
                .into_bytes()
        };
        let bytes = self.buffer(bytes);
        let data = self.keep(bytes);
        let format = if binary { c::FORMAT_BYTES } else { c::FORMAT_UTF8 };
        let error = if capture.dropped != 0 {
            let message = self.buffer(b"Final output exceeded the capture limit.".to_vec());
            self.keep(c::ErrorView {
                struct_size: size_of::<c::ErrorView>() as u32,
                code: c::ERROR_OUTPUT_LIMIT,
                message,
            })
        } else {
            ptr::null()
        };
        self.keep(c::PipelineOutput {
            struct_size: size_of::<c::PipelineOutput>() as u32,
            format,
            integrity,
            data,
            error,
        })
    }

    pub(super) fn links(&mut self, report: Report, binary: bool, execution: Option<String>) -> *const c::StageLinks {
        let cleanup = if report.cleanup {
            c::CLEANUP_CONFIRMED
        } else if report.stages.iter().any(|stage| stage.facts.cleanup == Cleanup::Lost) {
            c::CLEANUP_FAILED
        } else {
            c::CLEANUP_PENDING
        };
        let count = report.stages.len();
        let rows = report
            .stages
            .into_iter()
            .enumerate()
            .map(|(position, s)| self.stage(s, execution.as_ref().map(|id| format!("{id}-{position}"))))
            .collect();
        let items = self.list(rows);
        let output = report
            .output
            .map_or(ptr::null(), |capture| self.pipeline_output(capture, binary));
        self.keep(c::StageLinks {
            struct_size: size_of::<c::StageLinks>() as u32,
            cleanup,
            items,
            count,
            output,
        })
    }

    pub(crate) fn pipeline(report: Report, binary: bool) -> Self {
        let mut reply = Self::empty(c::KIND_PIPELINE);
        match report.result {
            Outcome::Cancelled => reply.diagnostic(c::ERROR_ABORTED, "Pipeline cancelled.".into()),
            Outcome::OutputLimit => {
                reply.diagnostic(c::ERROR_OUTPUT_LIMIT, "Final output exceeded the capture limit.".into())
            }
            Outcome::Unknown => reply.diagnostic(
                c::ERROR_IO,
                "Pipeline outcome is unknown. Do not repeat automatically.".into(),
            ),
            _ => {
                if let Some(failure) = report
                    .stages
                    .iter()
                    .find_map(|s| s.facts.start_failure.as_ref().or(s.error.as_ref()))
                {
                    reply.diagnostic(code(failure.code), failure.message.to_string());
                }
            }
        }
        let result = outcome(report.result);
        let stages = reply.links(report, binary, None);
        reply.value(c::PipelineOutcome {
            struct_size: size_of::<c::PipelineOutcome>() as u32,
            result,
            stages,
        });
        reply
    }
}
