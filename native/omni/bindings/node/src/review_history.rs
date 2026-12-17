//! Async adapter for Orchestra's private Git projection.

use std::path::PathBuf;
use std::time::{Duration, Instant};

use hugr_fabric::{CancellationToken, binding};
use napi::bindgen_prelude::AsyncTask;
use napi::{Env, Task};
use napi_derive::napi;

use crate::convert::Cancel;

pub struct HistoryTask {
    repository: PathBuf,
    destination: PathBuf,
    sha256: bool,
    deadline: Instant,
    cancel: CancellationToken,
}

impl Task for HistoryTask {
    type Output = Option<&'static str>;
    type JsValue = Option<String>;

    fn compute(&mut self) -> napi::Result<Self::Output> {
        Ok(binding::review_history::project(
            &self.repository,
            &self.destination,
            self.sha256,
            self.deadline,
            &self.cancel,
        ))
    }

    fn resolve(&mut self, _: Env, reason: Self::Output) -> napi::Result<Self::JsValue> {
        Ok(reason.map(str::to_owned))
    }
}

#[napi]
pub fn review_history_project(
    repository: String,
    destination: String,
    sha256: bool,
    milliseconds: u32,
    cancel: &Cancel,
) -> AsyncTask<HistoryTask> {
    AsyncTask::new(HistoryTask {
        repository: repository.into(),
        destination: destination.into(),
        sha256,
        deadline: Instant::now() + Duration::from_millis(u64::from(milliseconds.min(30_000))),
        cancel: cancel.token(),
    })
}
