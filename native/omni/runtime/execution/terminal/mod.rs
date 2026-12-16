//! Terminal operations after the owner's final connection, target and version decision.
//! One ordered writer per terminal. Stop and observation never queue behind input.

use std::time::Duration;

use hugr_fabric::{Child, Command, Error, Exit, PtyChild, PtySize, binding};
use tokio::sync::Mutex;

use super::{Custody, Launch, ManagedChild, streams::Streams};

/// Terminal creation failure.
#[derive(Debug)]
pub enum OpenError {
    /// The caller supplied a non-terminal command.
    MissingPty,
    /// Original Core failure.
    Core(Error),
}

/// One terminal owned by the origin, never by an observation cursor.
#[derive(Debug)]
pub struct Terminal {
    child: PtyChild,
    custody: Custody,
    writer: Mutex<()>,
}

impl Terminal {
    /// Run on a spawn worker. The Core starts its drain before releasing a held Unix root.
    pub fn open(launch: Launch, command: &Command) -> Result<Self, OpenError> {
        if !binding::terminal_requested(command) {
            return Err(OpenError::MissingPty);
        }
        let custody = launch.custody();
        let ManagedChild::Terminal(child) = launch.spawn(command).map_err(OpenError::Core)? else {
            return Err(OpenError::MissingPty);
        };
        Ok(Self {
            child,
            custody,
            writer: Mutex::new(()),
        })
    }

    /// Read root and tree observations on the same native child.
    pub fn child(&self) -> &Child {
        &self.child
    }

    /// The one drain also serves late readers.
    pub fn streams(&self) -> Streams {
        self.custody.streams()
    }

    /// Complete when accepted by the OS. This is not a receipt from the application.
    pub async fn write(&self, bytes: &[u8]) -> Result<(), Error> {
        let _guard = self.writer.lock().await;
        self.child.write(bytes).await
    }

    /// Apply the resize in this terminal's input order.
    pub async fn resize(&self, size: PtySize) -> Result<(), Error> {
        let _guard = self.writer.lock().await;
        self.child.resize(size)
    }

    /// Stop independently of writes, pending reads and other terminals.
    pub async fn stop(&self, grace: Option<Duration>) -> Result<Exit, Error> {
        self.child.stop(grace).await
    }
}

#[cfg(test)]
mod tests;
