//! Pipe handover and bounded host preparation during one Spawn round trip.

use std::ffi::OsString;
use std::sync::Arc;
use std::time::Duration;

use omni_proto::{Msg, Slot};

use super::failed;
use crate::client::channel::{Answer, Gen, Want};
use crate::client::{HostStdio, Pipe, Spawned, Tree, millis, sys};
use crate::spawn::{Mode, Spec};
use crate::types::Stdin;
use crate::error::Error;

/// One `Spawn` round trip on `sup`: creates the pipes, hands the child's ends over, and returns the
/// host's ends with the tree (rolled back if the host cannot take its terminal ends).
pub(in crate::client) fn spawn_on(sup: &Arc<Gen>, spec: Spec) -> Result<Spawned, Error> {
    let (tree, pid, stdio) = spawn_with(sup, spec, std::convert::identity, std::convert::identity)?;
    Ok(Spawned { tree, pid, stdio })
}

pub(crate) fn attach<T>(spec: Spec, setup: impl FnOnce(HostStdio) -> T) -> Result<(Tree, u32, T), Error> {
    if !cfg!(any(windows, target_os = "macos")) || !matches!(spec.mode, Mode::Pipe) || spec.stdin == Stdin::Pipe {
        let Spawned { tree, pid, stdio } = crate::client::spawn(spec)?;
        return Ok((tree, pid, setup(stdio)));
    }
    spawn_with(&crate::client::supervisor(&spec)?, spec, std::convert::identity, setup)
}

#[cfg(windows)]
pub(in crate::client) fn spawn_recycling<T>(
    sup: &Arc<Gen>,
    spec: Spec,
    recycle: impl FnOnce(Vec<(OsString, OsString)>),
    setup: impl FnOnce(HostStdio) -> T,
) -> Result<(Tree, u32, T), Error> {
    let mut request = None;
    let result = spawn_with(sup, spec, |msg| &*request.insert(msg), setup);
    if let Some(Msg::Spawn(sent)) = request {
        let restored = sent
            .env
            .into_iter()
            .map(|(key, value)| {
                // SAFETY: both vectors came from into_encoded_bytes in spawn_with.
                // The channel borrowed the message immutably. No bytes came from the supervisor.
                unsafe {
                    (
                        OsString::from_encoded_bytes_unchecked(key),
                        OsString::from_encoded_bytes_unchecked(value),
                    )
                }
            })
            .collect();
        recycle(restored);
    }
    result
}

pub(in crate::client) fn spawn_with<M: std::borrow::Borrow<Msg>, T>(
    sup: &Arc<Gen>,
    spec: Spec,
    wrap: impl FnOnce(Msg) -> M,
    setup: impl FnOnce(HostStdio) -> T,
) -> Result<(Tree, u32, T), Error> {
    sup.home()?;
    let pty = match spec.mode {
        Mode::Pty(size) => Some((size.cols, size.rows)),
        Mode::Pipe => None,
    };
    let piped = pty.is_none() && spec.stdin == Stdin::Pipe;
    let merged = pty.is_none() && spec.merge_stderr;
    let (host, handles, fds) = match pty {
        Some(_) => ([None, None, None], [0; 3], Vec::new()),
        None => {
            let created = pipes(piped, merged);
            let (host, child) = created.map_err(|e| Error::host_ends("cannot create the child's pipes", &e))?;
            let given = sup.chan().hand_over(child);
            let (handles, fds) = given.map_err(|e| Error::host_ends("cannot pass the pipes to the supervisor", &e))?;
            (host, handles, fds)
        }
    };
    let program = spec.program;
    let frame = |req| {
        // Transfer the prepared OS strings as raw Unix bytes or Windows WTF-8.
        wrap(Msg::Spawn(omni_proto::Spawn {
            req,
            program: program.as_os_str().as_encoded_bytes().to_vec(),
            argv: spec.argv.into_iter().map(OsString::into_encoded_bytes).collect(),
            env: spec
                .env
                .into_iter()
                .map(|(name, value)| (name.into_encoded_bytes(), value.into_encoded_bytes()))
                .collect(),
            cwd: spec.cwd.into_os_string().into_encoded_bytes(),
            pty,
            stdin: if piped { Slot::Pipe } else { Slot::Null },
            stderr: if merged { Slot::Merge } else { Slot::Pipe },
            grace_ms: millis(spec.grace),
            handles,
            verbatim: spec.verbatim.map(OsString::into_encoded_bytes),
        }))
    };
    // A stalled peer may tie up at most one provisional pair of readers. Contenders
    // prepare after Spawned, as do PTYs, stdin writers and the Linux service path.
    let permit = if cfg!(any(windows, target_os = "macos")) && !piped && pty.is_none() {
        sup.preparing.try_lock().ok()
    } else {
        None
    };
    let mut pending = Some((host, setup));
    let mut prepared = None;
    let during = || {
        if permit.is_some()
            && let Some(([stdin, Some(stdout), stderr], setup)) = pending.take()
        {
            prepared = Some(setup(HostStdio::Pipes { stdin, stdout, stderr }));
        }
    };
    let answer = sup
        .call_during(Want::Spawn { pty: pty.is_some() }, 0, frame, fds, during)
        .inspect_err(|_| {
            // An error with the generation alive means nothing was sent (too big, admission): take the ends back.
            if sup.alive() {
                sup.chan().reclaim(handles);
            }
        });
    drop(permit);
    let (id, pid, ends, life) = match answer? {
        Answer::Spawned { id, pid, ends, life } => (id, pid, ends, life),
        Answer::Failed { code, errno, msg } => return Err(failed(code, errno, &msg, &program.to_string_lossy())),
        _ => {
            return Err(Error::supervisor_refused(
                "Spawn",
                &program.to_string_lossy(),
                "it sent an unexpected reply",
            ));
        }
    };
    let tree = Tree::new(sup.clone(), id, life, cfg!(unix) && pty.is_some());
    // A refusal or channel failure above drops any provisional readers. A host
    // error in T goes back with the accepted tree so the owner can kill it.
    if let Some(output) = prepared {
        return Ok((tree, pid, output));
    }
    let stdio = match (ends, pending) {
        (Some(ends), Some((_, setup))) => sup.chan().pty(ends).map(setup),
        (None, Some(([stdin, Some(stdout), stderr], setup))) => Ok(setup(HostStdio::Pipes { stdin, stdout, stderr })),
        _ => Err(std::io::Error::other("the supervisor sent no terminal ends")),
    };
    match stdio {
        Ok(output) => Ok((tree, pid, output)),
        Err(e) => {
            // The tree exists in the supervisor: end it (dropping it then sends Release).
            tree.stop_detached(Duration::ZERO);
            Err(Error::host_ends(
                "cannot take the terminal ends of the started program",
                &e,
            ))
        }
    }
}

/// The host's and the child's ends, in stdin, stdout, stderr order (stdout is always a pipe).
type Ends3 = [Option<Pipe>; 3];

fn pipes(piped: bool, merged: bool) -> std::io::Result<(Ends3, Ends3)> {
    let (in_host, in_child) = match piped {
        true => sys::pipe().map(|(r, w)| (Some(w), Some(r)))?,
        false => (None, None),
    };
    let (out_r, out_w) = sys::pipe()?;
    let (err_host, err_child) = match merged {
        true => (None, None),
        false => sys::pipe().map(|(r, w)| (Some(r), Some(w)))?,
    };
    Ok(([in_host, Some(out_r), err_host], [in_child, Some(out_w), err_child]))
}
