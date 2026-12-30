//! No raw ABI identity crosses the JS boundary.
use super::{
    c, incompatible,
    result::{self, Answer},
};
use napi::Result;
use napi_derive::napi;

type Table = &'static c::ApiV1;

#[napi]
pub struct Resource {
    api: Table,
    pub(super) id: u64,
}

impl Drop for Resource {
    fn drop(&mut self) {
        self.close();
    }
}

#[napi]
impl Resource {
    /// Return exactly once, including on early iteration exit.
    #[napi]
    pub fn close(&mut self) {
        result::release(self.api, std::mem::take(&mut self.id));
    }
}

pub(super) fn direct(api: Table, status: u32, id: u64, error: u64) -> Result<Answer> {
    if error != 0 {
        return result::decode(api, error, None);
    }
    let mut answer = Answer::default();
    if status != c::STATUS_OK {
        answer.status = Some(status);
    } else if id != 0 {
        answer.handle = Some(Resource { api, id });
    }
    Ok(answer)
}

pub(super) fn claim(api: Table, result: u64, kind: u32) -> Result<Resource> {
    let take = api.result_claim.ok_or_else(incompatible)?;
    let mut id = 0;
    // SAFETY: result remains owned by its caller until this claim returns.
    if unsafe { take(result, kind, &mut id) } != c::STATUS_OK || id == 0 {
        return Err(incompatible());
    }
    Ok(Resource { api, id })
}
