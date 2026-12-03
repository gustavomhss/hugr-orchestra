//! Standalone per-user observer. Its lifetime never controls the processes it discovers.

mod inventory;
mod model;
#[cfg(any(target_os = "linux", target_os = "macos"))]
mod paths;
mod protocol;
#[cfg(any(target_os = "linux", target_os = "macos"))]
mod server;
mod sys;

use std::io::Write;
use std::path::PathBuf;
use std::process::ExitCode;

use crate::model::ApiError;

enum Command {
    Serve(PathBuf),
    Snapshot,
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
        [command, flag] if command == "snapshot" && flag == "--json" => Ok(Command::Snapshot),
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
        Command::Snapshot => {
            let collector = inventory::Collector::new();
            let mut state = inventory::State::default();
            state.update(collector.scan());
            let result = state.listing();
            let success = result.is_ok();
            if std::io::stdout().lock().write_all(&protocol::encode(result)).is_err() || !success {
                return ExitCode::from(1);
            }
            ExitCode::SUCCESS
        }
        Command::Help => {
            let text = b"hugr-omni-service serve --state-dir <absolute-private-directory>\nhugr-omni-service snapshot --json\nObserved processes never become managed children.\n";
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
