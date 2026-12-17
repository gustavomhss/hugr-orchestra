//! Call-scoped storage for commands. ABI submissions borrow through return only.
use super::{Runtime, c, incompatible};
use napi::bindgen_prelude::{Buffer, Object};
use napi::{Env, Error, Result};
use napi_derive::napi;
use std::ptr::{from_ref, null};

#[napi(object, object_to_js = false)]
pub struct Variable {
    pub name: String,
    pub value: Option<String>,
}

#[napi(object, object_to_js = false)]
pub struct Program {
    pub program: String,
    pub args: Vec<String>,
    pub cwd: Option<String>,
    pub env: Vec<Variable>,
    pub inherit_env: bool,
    pub max_rss_bytes: Option<f64>,
}

#[napi(object, object_to_js = false)]
pub struct Options {
    pub owner: Option<crate::managed::Association>,
    pub input: Option<Buffer>,
    pub max_output_bytes: Option<f64>,
    pub timeout: Option<u32>,
    pub grace: Option<u32>,
    pub merge_stderr: bool,
}

pub(super) fn bytes(data: &[u8]) -> c::Bytes {
    c::Bytes {
        data: data.as_ptr(),
        len: data.len(),
    }
}

pub(super) fn text(value: &str) -> c::Bytes {
    bytes(value.as_bytes())
}

fn number(value: Option<f64>) -> Result<u64> {
    let n = value.unwrap_or(0.0);
    if !(0.0..=9_007_199_254_740_991.0).contains(&n) || n.fract() != 0.0 {
        return Err(Error::from_reason("Invalid byte count"));
    }
    Ok(n as u64)
}

pub(super) fn ns(ms: Option<u32>) -> u64 {
    u64::from(ms.unwrap_or_default()) * 1_000_000
}

pub(super) fn ptr<T>(value: &Option<T>) -> *const T {
    value.as_ref().map_or(null(), from_ref)
}

pub(super) struct Storage {
    args: Vec<c::Bytes>,
    cwd: Option<c::Bytes>,
    _values: Vec<Option<c::Bytes>>,
    entries: Vec<c::EnvEntry>,
    environment: c::Environment,
}

impl Storage {
    pub(super) fn new(source: &Program) -> Self {
        let values: Vec<_> = source
            .env
            .iter()
            .map(|change| change.value.as_deref().map(text))
            .collect();
        let entries: Vec<_> = source
            .env
            .iter()
            .zip(&values)
            .map(|(change, value)| c::EnvEntry {
                key: text(&change.name),
                value: ptr(value),
            })
            .collect();
        let environment = c::Environment {
            struct_size: size_of::<c::Environment>() as u32,
            base: if source.inherit_env {
                c::ENV_BASE_HOST
            } else {
                c::ENV_BASE_CLEAN
            },
            entries: null(),
            entry_count: 0,
            changes: entries.as_ptr(),
            change_count: entries.len(),
        };
        Self {
            args: source.args.iter().map(|a| text(a)).collect(),
            cwd: source.cwd.as_deref().map(text),
            _values: values,
            entries,
            environment,
        }
    }

    pub(super) fn spec(&self, source: &Program, run: Option<&Options>) -> Result<c::CommandSpec> {
        let mut flags = 0;
        if source.max_rss_bytes.is_some() {
            flags |= c::COMMAND_HAS_MAX_RSS;
        }
        if let Some(options) = run {
            flags |= c::COMMAND_BINARY_OUTPUT;
            if options.merge_stderr {
                flags |= c::COMMAND_MERGE_STDERR;
            }
            if options.timeout.is_some() {
                flags |= c::COMMAND_HAS_TIMEOUT;
            }
            if options.grace.is_some() {
                flags |= c::COMMAND_HAS_GRACE;
            }
        }
        let environment = if source.inherit_env && self.entries.is_empty() {
            null()
        } else {
            from_ref(&self.environment)
        };
        Ok(c::CommandSpec {
            struct_size: size_of::<c::CommandSpec>() as u32,
            flags,
            program: text(&source.program),
            args: self.args.as_ptr(),
            arg_count: self.args.len(),
            cwd: ptr(&self.cwd),
            environment,
            windows_verbatim_args: null(),
            pty: null(),
            timeout_ns: ns(run.and_then(|o| o.timeout)),
            grace_ns: ns(run.and_then(|o| o.grace)),
            max_rss_bytes: number(source.max_rss_bytes)?,
        })
    }
}

#[napi]
impl Runtime {
    /// Submit a private command or pipeline and return the waiter-backed promise.
    #[napi]
    pub fn execute<'a>(
        &self,
        env: &'a Env,
        tag: u32,
        stages: Vec<Program>,
        options: Options,
        pipeline: bool,
        link: Option<&crate::handle::Resource>,
    ) -> Result<Object<'a>> {
        if stages.is_empty() || (!pipeline && stages.len() != 1) || (pipeline && options.merge_stderr) {
            return Err(Error::from_reason("Invalid stage list"));
        }
        let storage: Vec<_> = stages.iter().map(Storage::new).collect();
        let commands = storage
            .iter()
            .zip(&stages)
            .map(|(data, cmd)| data.spec(cmd, (!pipeline).then_some(&options)))
            .collect::<Result<Vec<_>>>()?;
        let input = options.input.as_deref().map(bytes);
        let max_output_bytes = number(options.max_output_bytes)?;
        let binding = options.owner.as_ref();
        let mission = binding.and_then(|s| s.mission.as_deref()).map(text);
        let session = binding.map(|s| s.identity());
        let expected = binding.map(|s| s.expected(&mission));
        let wait = binding.and_then(|s| s.wait).map(|w| ns(Some(w)));
        let managed = match (binding, link) {
            (Some(s), Some(link)) => Some(s.request(link.id, ptr(&session), ptr(&expected), ptr(&wait))),
            (None, None) => None,
            _ => return Err(incompatible()),
        };
        if pipeline {
            let start = self.inner.api.pipeline_start.ok_or_else(incompatible)?;
            let pointers: Vec<_> = commands.iter().map(from_ref).collect();
            let mut flags = c::PIPELINE_BINARY_OUTPUT;
            if managed.is_some() {
                flags |= c::PIPELINE_MANAGED;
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
                input: ptr(&input),
                max_output_bytes,
                timeout_ns: ns(options.timeout),
                grace_ns: ns(options.grace),
                managed: ptr(&managed),
            };
            // SAFETY: the command arena and input live through this synchronous submission.
            self.submit(env, tag, |id, key, op, err| unsafe {
                start(id, key, &request, op, err)
            })
        } else {
            let start = self.inner.api.run_start.ok_or_else(incompatible)?;
            let request = c::RunRequest {
                struct_size: size_of::<c::RunRequest>() as u32,
                flags: (if options.max_output_bytes.is_some() {
                    c::RUN_HAS_MAX_OUTPUT
                } else {
                    0
                }) | if managed.is_some() { c::RUN_MANAGED } else { 0 },
                command: commands.as_ptr(),
                input: ptr(&input),
                max_output_bytes,
                managed: ptr(&managed),
            };
            // SAFETY: the command arena and input live through this synchronous submission.
            self.submit(env, tag, |id, key, op, err| unsafe {
                start(id, key, &request, op, err)
            })
        }
    }
}
