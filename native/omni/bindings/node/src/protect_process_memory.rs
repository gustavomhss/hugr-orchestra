//! Adapter for the hidden Linux host credential protection hook.
use napi_derive::napi;

#[napi]
pub fn protect_process_memory() -> bool {
    hugr_fabric::binding::protect_process_memory()
}

#[napi]
pub fn socket_peer_identity(fd: i32) -> Option<String> {
    hugr_fabric::binding::socket_peer_identity(fd)
}

#[napi]
pub fn socket_peer_available() -> bool {
    hugr_fabric::binding::socket_peer_available()
}
