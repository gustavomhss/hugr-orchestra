//! The native addon behind `bindings/node/index.js`: the Node/Bun/Deno binding of hugr-omni (W13).
//!
//! It converts types and the async model, nothing more (INV-01): every rule of `docs/api-contract.md` is the Rust
//! core's (`hugr_omni`), and `index.js` only adapts the JS idioms (async iteration, `AbortSignal`, `await using`).
//!
//! - **Async:** each promise is a napi `JsDeferred` settled on the JS thread; the future behind it is the core's and
//!   is polled by `exec` (one thread, no runtime of its own: the core's runtime and reader threads wake it).
//! - **Event loop:** a pending promise holds the loop (its threadsafe function is referenced). `index.js` asks for the
//!   root's exit at spawn, so a Child holds the loop until its root exits; after that only a pending read does.
//! - **GC never kills a child** (`child`): a collected Child goes to a keeper until its tree is gone.
//! - **No signal handler, no exit hook:** when the host dies, the supervisor stops the trees (ADR-0005 §9). When one JS
//!   environment ends (a terminated `Worker`), its own cleanup hook stops the trees it started (`teardown`, H1).
//! - **Never blocking the JS thread** except `spawn`, which blocks for the core's bounded round trips.

// napi-derive registers the exports only outside `cfg(test)`, and this cdylib has no Rust tests (`test = false`; its
// proof is the TS suite on Node, Bun and Deno): its test build, which `clippy --all-targets` still checks, is empty.
#![cfg(not(test))]

mod batch;
mod child;
mod convert;
mod error;
mod exec;
mod run;
mod teardown;

#[cfg(windows)]
mod quarantine_windows;

#[cfg(target_os = "linux")]
mod protect_process_memory;

#[cfg(target_os = "linux")]
mod quarantine_protected;

#[cfg(any(target_os = "linux", target_os = "macos", windows))]
mod review_history;

/// Aligns JavaScript hrtime with the diagnostic's cross-process clock.
#[cfg(target_os = "macos")]
#[napi_derive::napi]
pub fn mac_spawn_trace_clock() -> Option<f64> {
    hugr_omni::binding::mac_spawn_trace_clock().map(|nanos| nanos as f64)
}

/// Writes the completed diagnostic tape outside the spawn intervals.
#[cfg(target_os = "macos")]
#[napi_derive::napi]
pub fn mac_spawn_trace_finish() {
    hugr_omni::binding::mac_spawn_trace_finish();
}
