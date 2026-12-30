//! The blocking reader threads: one per source, each feeding `Shared` (see `queue`).

mod cache;

use std::fs::File;
use std::io::{ErrorKind, Read};
use std::sync::{Arc, mpsc};

use super::{CHUNK, Shared};
use crate::error::Error;
use crate::io::Pipe;

/// Starts the reader of `slot`. A terminal's reader is running when this returns, so the held root may
/// exec (ADR-0005 R9): a terminal drops what nobody read once its session leader exits (macOS).
pub(in crate::io) fn read(shared: &Arc<Shared>, slot: usize, source: Pipe, pty: bool) -> Result<(), Error> {
    let shared = Arc::clone(shared);
    let job = move || pump(&shared, slot, File::from(source), pty);
    if !pty {
        return cache::start(job);
    }
    let (running, started) = mpsc::sync_channel(1);
    cache::start(move || {
        let _ = running.send(());
        job();
    })?;
    let _ = started.recv();
    Ok(())
}

fn pump(shared: &Shared, slot: usize, mut source: File, pty: bool) {
    let mut buf = vec![0; CHUNK];
    loop {
        match source.read(&mut buf) {
            Ok(0) => break shared.finish(slot, None),
            Ok(n) => {
                if !shared.accept(slot, &buf[..n]) {
                    break;
                }
            }
            Err(e) if e.kind() == ErrorKind::Interrupted => {}
            // Linux reports the end of a terminal's output as EIO once its last holder closed it.
            Err(e) if pty && is_eio(&e) => break shared.finish(slot, None),
            Err(e) => break shared.finish(slot, Some(Error::read_failed(shared.streams[slot], &e))),
        }
    }
}

#[cfg(unix)]
fn is_eio(e: &std::io::Error) -> bool {
    e.raw_os_error() == Some(libc::EIO)
}

#[cfg(windows)]
fn is_eio(_: &std::io::Error) -> bool {
    false
}
