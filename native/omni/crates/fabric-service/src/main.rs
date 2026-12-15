//! Standalone observer and Linux session launcher; observer lifetime never controls owned sessions.

mod inventory;
mod model;
#[cfg(any(target_os = "linux", target_os = "macos"))]
mod paths;
mod protocol;
#[cfg(any(target_os = "linux", target_os = "macos"))]
mod server;
#[cfg(target_os = "linux")]
mod session;
mod sys;

use std::io::Write;
use std::path::PathBuf;
use std::process::ExitCode;

use crate::model::ApiError;

enum Command {
    Serve(PathBuf),
    Snapshot(Option<PathBuf>),
    Session(Vec<std::ffi::OsString>),
    Help,
}

fn parse(arguments: Vec<std::ffi::OsString>) -> Result<Command, ApiError> {
    match arguments.as_slice() {
        [command, flag, path] if command == "serve" && flag == "--state-dir" => {
            let path = PathBuf::from(path);
            if !path.is_absolute() {
                return Err(ApiError::new("BAD_REQUEST", "--state-dir must be absolute."));
            }
            Ok(Command::Serve(path))
        }
        [command, flag] if command == "snapshot" && flag == "--json" => Ok(Command::Snapshot(None)),
        [command, state_flag, state, json]
            if command == "snapshot" && state_flag == "--state-dir" && json == "--json" =>
        {
            let state = PathBuf::from(state);
            if !state.is_absolute() {
                return Err(ApiError::new("BAD_REQUEST", "--state-dir must be absolute."));
            }
            Ok(Command::Snapshot(Some(state)))
        }
        [command, ..]
            if matches!(
                command.to_str(),
                Some("session-probe" | "session" | "session-root" | "sessions" | "session-stop")
            ) =>
        {
            Ok(Command::Session(arguments))
        }
        [flag] if flag == "--help" || flag == "-h" => Ok(Command::Help),
        _ => Err(ApiError::new(
            "BAD_REQUEST",
            "Use serve --state-dir <absolute-path> or snapshot --json.",
        )),
    }
}

fn main() -> ExitCode {
    let command = match parse(std::env::args_os().skip(1).collect()) {
        Ok(command) => command,
        Err(error) => return fail(error, 2),
    };
    match command {
        Command::Serve(path) => {
            #[cfg(any(target_os = "linux", target_os = "macos"))]
            {
                match server::run(&path) {
                    Ok(()) => ExitCode::SUCCESS,
                    Err(error) => fail(error, 1),
                }
            }
            #[cfg(not(any(target_os = "linux", target_os = "macos")))]
            {
                let _ = path;
                fail(
                    ApiError::new(
                        "UNSUPPORTED",
                        "The per-user service currently supports Linux and macOS.",
                    ),
                    1,
                )
            }
        }
        Command::Snapshot(path) => {
            let collector = path
                .as_deref()
                .map(inventory::Collector::with_state)
                .unwrap_or_else(inventory::Collector::new);
            let mut state = inventory::State::default();
            state.update(collector.scan());
            let result = state.listing();
            let success = result.is_ok();
            if std::io::stdout().lock().write_all(&protocol::encode(result)).is_err() || !success {
                return ExitCode::from(1);
            }
            ExitCode::SUCCESS
        }
        Command::Session(arguments) => {
            #[cfg(target_os = "linux")]
            {
                match session::execute(arguments) {
                    Ok(code) => ExitCode::from(code),
                    Err(error) => fail(error, 1),
                }
            }
            #[cfg(not(target_os = "linux"))]
            {
                if arguments.first().is_some_and(|command| command == "session-probe") {
                    let value = serde_json::json!({"supported": false, "inside": false, "sessionId": null, "reason": "Managed sessions require Linux with systemd user services."});
                    let _ = std::io::stdout().lock().write_all(&protocol::encode(Ok(value)));
                    ExitCode::from(20)
                } else {
                    fail(
                        ApiError::new("UNSUPPORTED", "Managed sessions currently require Linux."),
                        1,
                    )
                }
            }
        }
        Command::Help => {
            let text = b"hugr-fabric-service serve --state-dir <absolute-private-directory>\nhugr-fabric-service snapshot [--state-dir ABS] --json\nhugr-fabric-service session-probe --state-dir ABS --json\nhugr-fabric-service session --state-dir ABS -- PROGRAM ARGS...\nhugr-fabric-service sessions --state-dir ABS --json\nhugr-fabric-service session-stop --state-dir ABS --id ID --json\nExternal processes remain observed. Linux session ownership is established at creation.\n";
            if std::io::stdout().lock().write_all(text).is_err() {
                return ExitCode::from(1);
            }
            ExitCode::SUCCESS
        }
    }
}

fn fail(error: ApiError, code: u8) -> ExitCode {
    let _ = std::io::stderr().lock().write_all(&protocol::encode::<()>(Err(error)));
    ExitCode::from(code)
}
