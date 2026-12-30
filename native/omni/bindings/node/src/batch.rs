//! Batch selective stop over owned native children.

use std::sync::Arc;

use napi::Env;
use napi::bindgen_prelude::{ClassInstance, Object};
use napi_derive::napi;

use crate::child::NativeChild;
use crate::exec;

#[napi(js_name = "stopSelectedBatch")]
pub fn stop_selected_batch<'env>(
    env: &'env Env,
    children: Vec<ClassInstance<'env, NativeChild>>,
    tokens: Vec<String>,
) -> napi::Result<Object<'env>> {
    if children.is_empty() || children.len() > 64 || children.len() != tokens.len() {
        return Err(napi::Error::new(
            napi::Status::InvalidArg,
            "expected 1 to 64 batch targets",
        ));
    }
    let members = tokens
        .into_iter()
        .map(|token| {
            let (pid, birth) = token.split_once(':')?;
            let pid = pid.parse::<u32>().ok()?;
            let birth = birth.parse::<u64>().ok()?;
            (pid != 0 && birth != 0 && token == format!("{pid}:{birth}"))
                .then_some(hugr_fabric::ControlMember { pid, birth })
        })
        .collect::<Option<Vec<_>>>()
        .ok_or_else(|| napi::Error::new(napi::Status::InvalidArg, "invalid control member token"))?;
    let kids = children.iter().map(|child| Arc::clone(&child.kid)).collect::<Vec<_>>();
    exec::promise(
        env,
        async move {
            let targets = kids
                .iter()
                .zip(members)
                .map(|(kid, member)| (&***kid, member))
                .collect::<Vec<_>>();
            hugr_fabric::Child::stop_selected_batch(&targets).await
        },
        |outcomes| {
            outcomes
                .into_iter()
                .map(|outcome| match outcome {
                    hugr_fabric::SelectiveStopOutcome::Exited => "exited".to_string(),
                    hugr_fabric::SelectiveStopOutcome::Unknown => "unknown".to_string(),
                })
                .collect::<Vec<_>>()
        },
    )
}
