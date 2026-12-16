//! Offline Intelligence journeys. No supervisor, network or desktop required.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use fabric_intelligence::read::trace::Trace;

const WINDOWS: &[u8] = include_bytes!("../../contracts/fixtures/windows-failure.json");
const LINUX: &[u8] = include_bytes!("../../contracts/fixtures/linux-reconnect.json");

fn open(bytes: &[u8]) -> Trace {
    Trace::read(bytes, bytes.len()).unwrap()
}

#[path = "b1/trace/mod.rs"]
mod trace;

#[path = "b1/inspect/mod.rs"]
mod inspect;

#[path = "b1/verify/mod.rs"]
mod verify;

#[path = "b1/journey/mod.rs"]
mod journey;
