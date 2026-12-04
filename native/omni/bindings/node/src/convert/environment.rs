//! Converts the calling JavaScript environment snapshot into core command options.

use hugr_omni::Command;
use napi::Env;
use napi::bindgen_prelude::{Either, Object};

use super::{Js, field, nullish};
use crate::error;

pub(super) fn apply(env: &Env, options: &Object<'_>, cmd: &mut Command, packed: Option<&str>) -> napi::Result<()> {
    if let Some(packed) = packed {
        for entry in packed.split_terminator('\0') {
            let (name, value) = entry
                .split_once('=')
                .ok_or_else(|| napi::Error::from_reason("Malformed internal inherited environment"))?;
            cmd.env(name, value);
        }
        return Ok(());
    }
    if let Some(vars) = field::<Object>(env, options, "env", "an object of strings")? {
        for key in Object::keys(&vars)? {
            match vars.get::<Js<String>>(&key)? {
                Some(Either::A(value)) => _ = cmd.env(key, value),
                Some(Either::B(other)) if nullish(&other) => _ = cmd.env_remove(key),
                Some(Either::B(other)) => {
                    return Err(error::refused(
                        env,
                        &format!("env.{key}"),
                        &other,
                        "a string, or null to remove it",
                    ));
                }
                None => {} // `undefined`: as if absent
            }
        }
    }
    Ok(())
}
