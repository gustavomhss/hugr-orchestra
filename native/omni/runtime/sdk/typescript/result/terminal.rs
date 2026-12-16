//! Keep terminal identity, occupant and control version from one snapshot.
use super::{Borrowed, c};
use napi::Result;
use napi_derive::napi;

#[napi(object, object_from_js = false)]
pub struct Endpoint {
    pub instance: String,
    pub participant: String,
    pub connection: String,
}

#[napi(object, object_from_js = false)]
pub struct Control {
    pub target: String,
    pub execution: String,
    pub terminal: String,
    pub version: Option<String>,
    pub holder: Option<Endpoint>,
    pub return_to: Option<Endpoint>,
    pub actions: u32,
}

#[napi(object, object_from_js = false)]
pub struct Attention {
    pub notice: String,
    pub pending: bool,
    pub prompt: Option<String>,
    pub decision: Option<String>,
}

impl Borrowed<'_> {
    fn endpoint(&self, ptr: *const c::EndpointId) -> Result<Option<Endpoint>> {
        if ptr.is_null() {
            return Ok(None);
        }
        let id = self.fixed(ptr)?;
        Ok(Some(Endpoint {
            instance: self.text(id.instance_id)?,
            participant: self.text(id.participant_id)?,
            connection: self.text(id.connection_id)?,
        }))
    }
    pub(super) fn control(&self, ptr: *const c::ControlState) -> Result<Control> {
        let state = self.read(ptr)?;
        let terminal = self.fixed(state.terminal)?;
        Ok(Control {
            target: self.text(terminal.execution.target_id)?,
            execution: self.text(terminal.execution.execution_id)?,
            terminal: self.text(terminal.terminal_id)?,
            version: self.optional(state.version)?,
            holder: self.endpoint(state.holder)?,
            return_to: self.endpoint(state.return_to)?,
            actions: state.actions,
        })
    }
    pub(super) fn attention(&self, ptr: *const c::AttentionState) -> Result<Attention> {
        let state = self.read(ptr)?;
        Ok(Attention {
            notice: self.text(self.fixed(state.key)?.notice_id)?,
            pending: state.state == c::ATTENTION_STATE_PENDING,
            prompt: self.optional(state.prompt)?,
            decision: self.optional(state.decision)?,
        })
    }
}
