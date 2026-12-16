//! J1 has no origin, journal, queue, or managed ownership. The Command is the validated
//! native request builder and the same Core owns both cancellation and the partial result.

use hugr_fabric::{Command, Error, RunOutput};

/// Exactly one private child, including the mode-specific input or resize operations.
pub use hugr_fabric::binding::ManagedChild as PrivateChild;

/// Run with the command's output format, input, limits, cancellation token and total timeout.
/// Preserve the complete Core error since its optional result carries partial capture.
pub async fn run(command: &Command) -> Result<RunOutput, Error> {
    command.run().await
}

/// Bounded synchronous spawn. The caller retains the only output claim and tree ownership.
pub fn spawn(command: &Command, terminal: bool) -> Result<PrivateChild, Error> {
    if terminal {
        command.spawn_pty().map(PrivateChild::Terminal)
    } else {
        command.spawn().map(PrivateChild::Pipe)
    }
}

#[cfg(test)]
pub(super) mod tests;
