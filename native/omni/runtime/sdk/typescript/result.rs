//! Decode while the producer retains all referenced storage. Owned JS
//! payloads carry no borrowed ABI pointers beyond this module.
use crate::{c, incompatible};
mod state;
mod terminal;
use napi::Result;
use napi::bindgen_prelude::Buffer;
use napi_derive::napi;
use std::ptr::null;

#[napi(object, object_from_js = false)]
pub struct Diagnostic {
    pub code: u32,
    pub message: String,
}

#[napi(object, object_from_js = false)]
pub struct Memory {
    pub tree_id: String,
    pub rss_bytes: String,
    pub limit_bytes: String,
    pub sampled_at_ms: String,
}

#[napi(object, object_from_js = false)]
pub struct Exit {
    pub reason: u32,
    pub code: Option<u32>,
    pub signal: Option<String>,
    pub memory_limit: Option<Memory>,
}

#[napi(object, object_from_js = false)]
pub struct Stage {
    pub execution: Option<String>,
    pub launch: u32,
    pub cleanup: u32,
    pub root: Option<Exit>,
    pub error: Option<Diagnostic>,
    pub stderr: Option<Buffer>,
    pub lost_before: Option<String>,
}

#[derive(Default)]
#[napi(object, object_from_js = false)]
pub struct Answer {
    pub control: Option<terminal::Control>,
    pub attention: Option<terminal::Attention>,
    pub position: Option<Buffer>,
    pub identity: Option<state::Identity>,
    pub request: Option<state::State>,
    pub read_status: Option<u32>,
    pub gap: Option<bool>,
    pub handle: Option<crate::handle::Resource>,
    pub stream: Option<u32>,
    pub continues: Option<bool>,
    pub lost_before: Option<String>,
    pub end: Option<bool>,
    pub status: Option<u32>,
    pub error: Option<Diagnostic>,
    pub stdout: Option<Buffer>,
    pub stderr: Option<Buffer>,
    pub root: Option<Exit>,
    pub outcome: Option<u32>,
    pub stages: Option<Vec<Stage>>,
    pub cleanup: Option<u32>,
    pub integrity: Option<u32>,
}

pub(super) fn release(api: &c::ApiV1, id: u64) {
    if id != 0
        && let Some(release) = api.release
    {
        // SAFETY: the producer owns this handle, returned exactly once.
        unsafe {
            release(id);
        }
    }
}

struct Borrowed<'a>(&'a c::ApiV1, u64);
impl Drop for Borrowed<'_> {
    fn drop(&mut self) {
        release(self.0, self.1);
    }
}

impl Borrowed<'_> {
    fn slice<T>(&self, address: *const T, len: usize) -> Result<&[T]> {
        if len == 0 {
            return Ok(&[]);
        }
        let size = len.checked_mul(size_of::<T>()).ok_or_else(incompatible)?;
        if address.is_null()
            || !address.is_aligned()
            || size > isize::MAX as usize
            || address.addr().checked_add(size).is_none()
        {
            return Err(incompatible());
        }
        // SAFETY: only read trusted ResultView regions retained by this owner.
        Ok(unsafe { std::slice::from_raw_parts(address, len) })
    }
    fn bytes(&self, value: c::Bytes) -> Result<Buffer> {
        Ok(self.slice(value.data, value.len)?.to_vec().into())
    }
    fn text(&self, value: c::Bytes) -> Result<String> {
        String::from_utf8(self.slice(value.data, value.len)?.to_vec()).map_err(|_| incompatible())
    }
    fn fixed<T: Copy>(&self, address: *const T) -> Result<T> {
        self.slice(address, 1)?.first().copied().ok_or_else(incompatible)
    }
    fn read<T: Copy>(&self, address: *const T) -> Result<T> {
        if self.fixed(address.cast::<u32>())? < size_of::<T>() as u32 {
            return Err(incompatible());
        }
        self.fixed(address)
    }
    fn diagnostic(&self, address: *const c::ErrorView) -> Result<Option<Diagnostic>> {
        if address.is_null() {
            return Ok(None);
        }
        let error = self.read(address)?;
        Ok(Some(Diagnostic {
            code: error.code,
            message: self.text(error.message)?,
        }))
    }
    fn exit(&self, address: *const c::ExitView) -> Result<Exit> {
        let exit = self.read(address)?;
        let (code, signal) = match exit.native_kind {
            c::NATIVE_KIND_EXIT_CODE => (Some(exit.exit_code), None),
            c::NATIVE_KIND_SIGNAL => (None, Some(self.text(exit.signal)?)),
            _ => return Err(incompatible()),
        };
        let memory_limit = if exit.memory_limit.is_null() {
            None
        } else {
            let sample = self.read(exit.memory_limit)?;
            Some(Memory {
                tree_id: self.text(sample.tree_id)?,
                rss_bytes: sample.rss_bytes.to_string(),
                limit_bytes: sample.limit_bytes.to_string(),
                sampled_at_ms: sample.sampled_at_ms.to_string(),
            })
        };
        Ok(Exit {
            reason: exit.reason,
            code,
            signal,
            memory_limit,
        })
    }

    fn stages(&self, stages: *const c::StageLinks, answer: &mut Answer) -> Result<()> {
        let links = self.read(stages)?;
        let mut result = Vec::new();
        for &address in self.slice(links.items, links.count)? {
            let stage = self.read(address)?;
            let (stderr, lost_before) = if stage.diagnostic.is_null() {
                (None, None)
            } else {
                let diag = self.read(stage.diagnostic)?;
                (
                    Some(self.bytes(diag.data)?),
                    (diag.flags & c::DIAGNOSTIC_HAS_LOST_BEFORE != 0).then(|| diag.lost_before.to_string()),
                )
            };
            result.push(Stage {
                execution: self.optional(stage.execution_id)?,
                launch: stage.launch,
                cleanup: stage.cleanup,
                root: (!stage.root.is_null()).then(|| self.exit(stage.root)).transpose()?,
                error: self.diagnostic(stage.error)?,
                stderr,
                lost_before,
            });
        }
        answer.stages = Some(result);
        answer.cleanup = Some(links.cleanup);
        if !links.output.is_null() {
            let output = self.read(links.output)?;
            answer.integrity = Some(output.integrity);
            if !output.data.is_null() {
                answer.stdout = Some(self.bytes(self.fixed(output.data)?)?);
            }
            if answer.error.is_none() {
                answer.error = self.diagnostic(output.error)?;
            }
        }
        Ok(())
    }
}

// Claimed JS resources retain the negotiated static table, never the result
// or any of its views. The result is released before the promise is settled.
pub(super) fn decode(api: &'static c::ApiV1, result: u64, item: Option<c::Completion>) -> Result<Answer> {
    let mut answer = Answer::default();
    if result == 0
        && let Some(completion) = item
    {
        match completion.kind {
            c::KIND_END => answer.end = Some(true),
            c::KIND_NONE | c::KIND_WRITE_RECEIPT => (),
            _ if completion.code != 0 => (),
            _ => return Err(incompatible()),
        }
    }
    if result != 0 {
        let owner = Borrowed(api, result);
        let get = api.result_view.ok_or_else(incompatible)?;
        let mut view = c::ResultView {
            struct_size: size_of::<c::ResultView>() as u32,
            kind: 0,
            resource_kind: 0,
            value: null(),
            error: null(),
        };
        // SAFETY: the result is held until all nested values have been copied.
        if unsafe { get(result, &mut view) } != c::STATUS_OK
            || view.struct_size < size_of::<c::ResultView>() as u32
            || item.is_some_and(|i| i.kind != view.kind)
            || (view.resource_kind != c::RESOURCE_NONE && !matches!(view.kind, c::KIND_CONNECTION | c::KIND_CURSOR))
        {
            return Err(incompatible());
        }
        answer.error = owner.diagnostic(view.error)?;
        match view.kind {
            c::KIND_CURSOR if view.resource_kind == c::RESOURCE_CURSOR => {
                answer.handle = Some(crate::handle::claim(api, result, c::RESOURCE_CURSOR)?);
            }
            c::KIND_CONTROL => answer.control = Some(owner.control(view.value.cast())?),
            c::KIND_ATTENTION => answer.attention = Some(owner.attention(view.value.cast())?),
            c::KIND_CONNECTION if view.resource_kind == c::RESOURCE_CONNECTION => {
                let origin = owner.read(view.value.cast::<c::OriginInfo>())?;
                answer.identity = Some(state::Identity::origin(owner.text(origin.origin_id)?));
                answer.handle = Some(crate::handle::claim(api, result, c::RESOURCE_CONNECTION)?);
            }
            c::KIND_REQUEST | c::KIND_SNAPSHOT | c::KIND_SESSION | c::KIND_MISSION | c::KIND_CLOSURE => {
                owner.managed(view, &mut answer)?
            }
            c::KIND_RUN => {
                let outcome = owner.read(view.value.cast::<c::RunOutcome>())?;
                answer.root = Some(owner.exit(outcome.exit)?);
                answer.stdout = Some(owner.bytes(outcome.stdout_data)?);
                answer.stderr = Some(owner.bytes(outcome.stderr_data)?);
            }
            c::KIND_PIPELINE => {
                let outcome = owner.read(view.value.cast::<c::PipelineOutcome>())?;
                answer.outcome = Some(outcome.result);
                owner.stages(outcome.stages, &mut answer)?;
            }
            c::KIND_EXIT => answer.root = Some(owner.exit(view.value.cast())?),
            c::KIND_OUTPUT_ITEM => {
                let chunk = owner.read(view.value.cast::<c::OutputItem>())?;
                if chunk.struct_size >= size_of::<c::OutputItemJ6>() as u32 {
                    let extended = owner.read(view.value.cast::<c::OutputItemJ6>())?;
                    answer.position = Some(owner.bytes(extended.next_position)?);
                }
                answer.stream = Some(chunk.stream);
                answer.stdout = Some(owner.bytes(chunk.data)?);
                answer.continues = Some(chunk.flags & c::OUTPUT_CONTINUES != 0);
                answer.lost_before =
                    (chunk.flags & c::OUTPUT_HAS_LOST_BEFORE != 0).then(|| chunk.lost_before.to_string());
            }
            c::KIND_END => answer.end = Some(true),
            c::KIND_NONE | c::KIND_WRITE_RECEIPT if view.value.is_null() => (),
            _ => return Err(incompatible()),
        }
    }
    if let Some(completion) = item
        && completion.code != 0
        && answer.error.is_none()
    {
        answer.error = Some(Diagnostic {
            code: completion.code,
            message: "Fabric operation failed".into(),
        });
    }
    Ok(answer)
}
