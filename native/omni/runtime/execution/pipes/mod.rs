//! Native pipeline wiring. This module never reads or writes an intermediate byte.

use hugr_fabric::{
    Command, Stdin,
    binding::{self, StagePorts},
};

use super::Launch;
use super::pipeline::Invalid;

/// Independent positions become exactly N−1 pairs in the Core before the first effect.
pub(super) struct Pending {
    pub launch: Launch,
    pub command: Command,
    pub ports: StagePorts,
}

pub(super) fn prepare(
    mut commands: Vec<Command>,
    launches: Vec<Launch>,
    input: bool,
    grace: std::time::Duration,
) -> Result<Vec<Pending>, Invalid> {
    if commands.is_empty() || commands.len() != launches.len() {
        return Err(Invalid::Positions);
    }
    let first = launches[0].custody().stage();
    for (position, (command, launch)) in commands.iter_mut().zip(&launches).enumerate() {
        let stage = launch.custody().stage();
        if stage.owner != first.owner || stage.obligation != first.obligation || stage.position as usize != position {
            return Err(Invalid::Positions);
        }
        if !binding::stage_options(command).map_err(|error| Invalid::Command { position, error })? {
            return Err(Invalid::Options(position));
        }
        command.grace(grace).text(false);
    }
    if input {
        commands[0].stdin(Stdin::Pipe);
    }
    let ports = StagePorts::chain(commands.len()).map_err(Invalid::Pipe)?;
    Ok(commands
        .into_iter()
        .zip(launches)
        .zip(ports)
        .map(|((command, launch), ports)| Pending { launch, command, ports })
        .collect())
}
