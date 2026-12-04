//! Synchronous spawn entry points for the private native addon.

use std::sync::Arc;

use napi::Env;
use napi::bindgen_prelude::Object;
use napi_derive::napi;

use crate::child::{Kid, NativeChild};
use crate::convert::{self, Cancel, Js};
use crate::error;

/// Starts a child: throws (synchronously) what the core refuses or fails to start (contract §3, §8).
#[napi]
pub fn spawn(
    env: Env,
    command: Js<'_, String>,
    args: Js<'_, Vec<Js<'_, String>>>,
    options: Option<Js<'_, Object<'_>>>,
    cancel: Option<&Cancel>,
) -> napi::Result<NativeChild> {
    start(&env, command, args, options, cancel, None)
}

/// The JS wrapper took a fresh inherited environment snapshot with no explicit overrides.
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
#[napi]
pub fn spawn_packed_env(
    env: Env,
    command: Js<'_, String>,
    args: Js<'_, Vec<Js<'_, String>>>,
    packed_env: String,
    options: Option<Js<'_, Object<'_>>>,
    cancel: Option<&Cancel>,
) -> napi::Result<NativeChild> {
    start(&env, command, args, options, cancel, Some(&packed_env))
}

fn start(
    env: &Env,
    command: Js<'_, String>,
    args: Js<'_, Vec<Js<'_, String>>>,
    options: Option<Js<'_, Object<'_>>>,
    cancel: Option<&Cancel>,
    packed_env: Option<&str>,
) -> napi::Result<NativeChild> {
    let (cmd, pty) = convert::command(env, command, args, options, cancel, packed_env)?;
    let kid = match pty {
        true => cmd.spawn_pty().map(Kid::Pty),
        false => cmd.spawn().map(Kid::Pipe),
    };
    let kid = Arc::new(kid.map_err(|e| error::omni(env, &e))?);
    if let Some(owned) = error::owned(env) {
        owned.add(&kid); // stopped when this JS environment goes away (H1)
    }
    Ok(NativeChild { kid })
}
