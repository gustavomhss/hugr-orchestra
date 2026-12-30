//! Ordered native pipeline. Each position keeps its own diagnostic tail and exit evidence.
use crate::{
    Client, Error, bytes,
    child::{Exit, exit},
    driver::{Operation, Receipt},
    ns,
    output::INVALID,
    raw as c,
};
use std::{
    pin::Pin,
    ptr::{from_ref, null},
    task::{Context, Poll},
    time::Duration,
};

/// One private program. Arguments are always literal.
pub struct Stage<'a> {
    /// Executable path or name.
    pub program: &'a str,
    /// Arguments without argv[0].
    pub args: &'a [&'a str],
    /// Optional working directory.
    pub cwd: Option<&'a str>,
    /// Monitor this individual tree's RSS.
    pub max_rss_bytes: Option<u64>,
}

impl<'a> Stage<'a> {
    /// Describe a stage with default options.
    pub fn new(program: &'a str, args: &'a [&'a str]) -> Self {
        Self {
            program,
            args,
            cwd: None,
            max_rss_bytes: None,
        }
    }
}

/// Settings that apply once to the entire chain.
#[derive(Default)]
pub struct PipelineOptions<'a> {
    /// Input to the first program. Some(empty) still opens and closes stdin.
    pub input: Option<&'a [u8]>,
    /// Maximum capture for the final stdout.
    pub max_output_bytes: Option<usize>,
    /// Capture lossless bytes for the last stage.
    pub binary: bool,
    /// Shared timeout.
    pub timeout: Option<Duration>,
    /// Shared shutdown interval.
    pub grace: Option<Duration>,
}

/// Per-stage observations. Absence is preserved for unstarted positions.
#[derive(Debug)]
pub struct StageOutcome {
    /// ABI launch evidence.
    pub launch: u32,
    /// Native root exit if confirmed.
    pub root: Option<Exit>,
    /// Start, I/O or cleanup diagnosis independent of a native exit.
    pub error: Option<Error>,
    /// Bounded stderr tail, separate from final stdout.
    pub stderr: Option<Vec<u8>>,
    /// Count of missing leading diagnostic bytes, when supplied.
    pub lost_before: Option<u64>,
    /// ABI tree cleanup evidence.
    pub cleanup: u32,
    /// Managed execution identity when present.
    pub execution: Option<String>,
}

/// A report remains inspectable after cancellation or an output limit.
#[derive(Debug)]
pub struct Report {
    /// ABI aggregate decision.
    pub result: u32,
    /// Every position in declaration order.
    pub stages: Vec<StageOutcome>,
    /// Aggregate cleanup status.
    pub cleanup: u32,
    /// Last stdout. None indicates unavailable capture.
    pub stdout: Option<Vec<u8>>,
    /// ABI integrity of the final output.
    pub integrity: u32,
    /// Operation failure, when the result includes partial evidence.
    pub error: Option<Error>,
    /// Diagnostic specific to the output sink.
    pub output_error: Option<Error>,
}

impl Report {
    /// True only for a successful collective decision with complete stdout.
    pub fn success(&self) -> bool {
        self.result == c::REQUEST_RESULT_SUCCESS
            && self.error.is_none()
            && self.output_error.is_none()
            && self.integrity == c::INTEGRITY_COMPLETE
    }
}

/// One in-flight private pipeline. Cancelling waits for the original decision.
pub struct Pipeline(Operation);

impl Pipeline {
    /// Request cancellation of this pipeline only.
    pub fn cancel(&self) -> Result<(), Error> {
        self.0.cancel()
    }
}

impl Future for Pipeline {
    type Output = Result<Report, Error>;
    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        Pin::new(&mut self.0).poll(cx).map(|r| r.and_then(decode))
    }
}

impl Client {
    /// Submit one private pipeline. Every input borrow ends on return.
    pub fn pipe(&self, stages: &[Stage<'_>], options: PipelineOptions<'_>) -> Result<Pipeline, Error> {
        if stages.is_empty() {
            return Err(Error::Status(c::STATUS_INVALID_ARGUMENT));
        }
        let start = self.0.api.pipeline_start.ok_or(INVALID)?;
        let args: Vec<Vec<_>> = stages
            .iter()
            .map(|s| s.args.iter().map(|a| bytes(a.as_bytes())).collect())
            .collect();
        let cwd: Vec<_> = stages
            .iter()
            .map(|s| s.cwd.map(|path| bytes(path.as_bytes())))
            .collect();
        let commands: Vec<_> = stages
            .iter()
            .zip(&args)
            .zip(&cwd)
            .map(|((s, args), cwd)| c::CommandSpec {
                struct_size: size_of::<c::CommandSpec>() as u32,
                flags: if s.max_rss_bytes.is_some() {
                    c::COMMAND_HAS_MAX_RSS
                } else {
                    0
                },
                program: bytes(s.program.as_bytes()),
                args: args.as_ptr(),
                arg_count: args.len(),
                cwd: cwd.as_ref().map_or(null(), from_ref),
                environment: null(),
                windows_verbatim_args: null(),
                pty: null(),
                timeout_ns: 0,
                grace_ns: 0,
                max_rss_bytes: s.max_rss_bytes.unwrap_or_default(),
            })
            .collect();
        let pointers: Vec<_> = commands.iter().map(from_ref).collect();
        let input = options.input.map(bytes);
        let mut flags = 0;
        if options.binary {
            flags |= c::PIPELINE_BINARY_OUTPUT;
        }
        if options.timeout.is_some() {
            flags |= c::PIPELINE_HAS_TIMEOUT;
        }
        if options.grace.is_some() {
            flags |= c::PIPELINE_HAS_GRACE;
        }
        if options.max_output_bytes.is_some() {
            flags |= c::PIPELINE_HAS_MAX_OUTPUT;
        }
        let request = c::PipelineRequest {
            struct_size: size_of::<c::PipelineRequest>() as u32,
            flags,
            stages: pointers.as_ptr(),
            stage_count: pointers.len(),
            input: input.as_ref().map_or(null(), from_ref),
            max_output_bytes: options.max_output_bytes.unwrap_or_default() as u64,
            timeout_ns: ns(options.timeout)?,
            grace_ns: ns(options.grace)?,
            managed: null(),
        };
        self.0
            .submit(|tag, op, err| {
                // SAFETY: vectors and all nested borrows live through synchronous submission.
                unsafe { start(self.0.id, tag, &request, op, err) }
            })
            .map(Pipeline)
    }
}

fn diagnostic(receipt: &Receipt, p: *const c::ErrorView) -> Result<Option<Error>, Error> {
    if p.is_null() {
        return Ok(None);
    }
    let detail = receipt.read(p)?;
    Ok(Some(Error::Operation {
        code: detail.code,
        message: receipt.text(detail.message)?,
        partial: None,
    }))
}

fn decode(receipt: Receipt) -> Result<Report, Error> {
    let view = receipt.view(c::KIND_PIPELINE)?;
    let outcome = receipt.read(view.value.cast::<c::PipelineOutcome>())?;
    let error = match receipt.check(view) {
        Ok(()) => None,
        Err(cause @ Error::Operation { .. }) => Some(cause),
        Err(other) => return Err(other),
    };
    report(&receipt, outcome.stages, outcome.result, error)
}

pub(crate) fn report(
    receipt: &Receipt,
    links: *const c::StageLinks,
    result: u32,
    error: Option<Error>,
) -> Result<Report, Error> {
    let links = receipt.read(links)?;
    let mut stages = Vec::new();
    for &pointer in receipt.slice(links.items, links.count)? {
        let stage = receipt.read(pointer)?;
        let (stderr, lost_before) = if stage.diagnostic.is_null() {
            (None, None)
        } else {
            let diag = receipt.read(stage.diagnostic)?;
            (
                Some(receipt.copy(diag.data)?),
                (diag.flags & c::DIAGNOSTIC_HAS_LOST_BEFORE != 0).then_some(diag.lost_before),
            )
        };
        stages.push(StageOutcome {
            launch: stage.launch,
            root: (!stage.root.is_null()).then(|| exit(receipt, stage.root)).transpose()?,
            error: diagnostic(receipt, stage.error)?,
            stderr,
            lost_before,
            cleanup: stage.cleanup,
            execution: receipt.optional_text(stage.execution_id)?,
        });
    }
    let (integrity, stdout, output_error) = if links.output.is_null() {
        (c::INTEGRITY_UNKNOWN, None, None)
    } else {
        let output = receipt.read(links.output)?;
        let bytes = (!output.data.is_null())
            .then(|| receipt.copy(receipt.fixed(output.data)?))
            .transpose()?;
        (output.integrity, bytes, diagnostic(receipt, output.error)?)
    };
    Ok(Report {
        result,
        stages,
        cleanup: links.cleanup,
        stdout,
        integrity,
        error,
        output_error,
    })
}
