//! Private child of a host that already controls this terminal connection.
use super::{Reply, value, write};
use fabric_runtime::{
    state::control::Refused,
    transport::{
        link::{Gesture, terminal_request},
        resume::Reference,
    },
};
use std::ffi::OsString;
use std::process::ExitCode;
use tokio::io::{join, stdin, stdout};

pub(super) async fn dispatch(words: &[OsString]) -> Reply {
    let [action, origin, key, connection, version] = words else {
        return Err("expected a host action, origin, request, connection and keyboard version".into());
    };
    let gesture = match value(action)?.as_str() {
        "take" => Gesture::Take,
        "return" => Gesture::Return,
        _ => return Err("unknown keyboard action".into()),
    };
    let target = Reference {
        origin: value(origin)?,
        key: value(key)?,
    };
    let connection = value(connection)?.parse::<u64>().map_err(|_| "invalid connection")?;
    let version = value(version)?.parse::<u64>().map_err(|_| "invalid keyboard version")?;
    let answer = terminal_request(join(stdin(), stdout()), &target, connection, gesture, version)
        .await
        .map_err(|_| "keyboard change unconfirmed. Check the host before trying again")?;
    let current = answer.map_err(|reason| match reason {
        Refused::Stale => "keyboard changed. Check who has control",
        Refused::Denied => "keyboard change denied",
        Refused::Closed => "terminal closed",
    })?;
    let line = match gesture {
        Gesture::Take => "you have the keyboard",
        Gesture::Return => "keyboard returned",
    };
    write(
        std::io::stderr(),
        format!("{} · {line} · version {current}\n", target.key).as_bytes(),
    )?;
    Ok(ExitCode::SUCCESS)
}
