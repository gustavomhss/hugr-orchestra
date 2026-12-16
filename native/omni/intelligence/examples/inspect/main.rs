//! Fixture-only Inspector. The two explicitly mapped C0 documents are public test data.
mod console;
mod presentation;
mod reader;
use std::io::{self, Write};
use std::process::ExitCode;

fn main() -> ExitCode {
    match console::run(std::env::args().skip(1), io::stdin().lock(), io::stdout().lock()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            let _ = writeln!(io::stderr().lock(), "{error}");
            ExitCode::FAILURE
        }
    }
}
