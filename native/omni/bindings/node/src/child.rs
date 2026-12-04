//! `spawn()` and the native half of a `Child` (contract §4, §5, §9, §10), which `index.js` wraps.
//!
//! Who keeps the core's child alive: the JS object (`NativeChild`), every pending call on it, and a consumer of its
//! output (`NativeStream`), each through an `Arc`. Dropping the core's child force-kills its tree, so the GC must never
//! be what drops it: a collected `NativeChild` hands its share to the keeper (`keep`), which lets go only once the
//! tree is gone (Lead decision, PLAN Appendix E).

use std::ops::Deref;
use std::pin::pin;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::task::{Context, Poll, Waker};
use std::time::Duration;

use napi::Env;
use napi::bindgen_prelude::{Either, Object};
use napi_derive::napi;

use hugr_omni::{Child, Chunk, Line, Lines, Output, PipeChild, PtyChild, PtySize, binding};

use crate::convert::{self, Bytes, Cancel, ChunkJs, DroppedJs, Js, LineJs};
use crate::{error, exec};
/// How often the keeper asks whether a collected child's tree is gone (at most).
const RECHECK: Duration = Duration::from_secs(1);

/// The most items one `next()` hands over (H7a): what is queued goes in one round trip, within reason.
const BATCH: usize = 8192;

/// The core's child: with pipes, or inside a terminal.
pub(crate) enum Kid {
    Pipe(PipeChild),
    Pty(PtyChild),
}

impl Deref for Kid {
    type Target = Child;
    fn deref(&self) -> &Child {
        match self {
            Kid::Pipe(child) => child,
            Kid::Pty(child) => child,
        }
    }
}

/// Starts a child: throws (synchronously) what the core refuses or fails to start (contract §3, §8).
#[napi]
pub fn spawn(
    env: Env,
    command: Js<'_, String>,
    args: Js<'_, Vec<Js<'_, String>>>,
    options: Option<Js<'_, Object<'_>>>,
    cancel: Option<&Cancel>,
) -> napi::Result<NativeChild> {
    #[cfg(target_os = "macos")]
    binding::mac_spawn_trace_mark("napi_enter");
    let (cmd, pty) = convert::command(&env, command, args, options, cancel)?;
    #[cfg(target_os = "macos")]
    binding::mac_spawn_trace_mark("napi_decoded");
    let kid = match pty {
        true => cmd.spawn_pty().map(Kid::Pty),
        false => cmd.spawn().map(Kid::Pipe),
    };
    let kid = Arc::new(kid.map_err(|e| error::omni(&env, &e))?);
    if let Some(owned) = error::owned(&env) {
        owned.add(&kid); // stopped when this JS environment goes away (H1)
    }
    #[cfg(target_os = "macos")]
    binding::mac_spawn_trace_mark("napi_exit");
    Ok(NativeChild { kid })
}

/// Capability marker for the fail-closed isolated spawn option.
#[napi]
pub fn supports_member_isolation() -> bool {
    true
}

/// The native half of a JS `Child`.
#[napi]
pub struct NativeChild {
    pub(crate) kid: Arc<Kid>,
}

#[napi]
impl NativeChild {
    /// The root's pid.
    #[napi(getter)]
    pub fn pid(&self) -> u32 {
        self.kid.pid()
    }

    /// Opaque host-local tree identity, stable after exit and stop; not a PID or control token.
    #[napi(getter)]
    pub fn tree_id(&self) -> String {
        self.kid.tree_id()
    }

    /// Whether it runs inside a terminal (`PtyChild`).
    #[napi(getter)]
    pub fn is_pty(&self) -> bool {
        matches!(*self.kid, Kid::Pty(_))
    }

    /// Claims the single output consumer, as chunks or as lines; throws `INVALID_ARGUMENT` on a second claim.
    #[napi]
    pub fn claim(&self, env: Env, lines: bool) -> napi::Result<NativeStream> {
        let reader = match lines {
            true => self.kid.lines().map(Reader::Lines),
            false => self.kid.output().map(Reader::Chunks),
        };
        let reader = reader.map_err(|e| error::omni(&env, &e))?;
        Ok(NativeStream {
            kid: Arc::clone(&self.kid),
            reader: Arc::new(Mutex::new(Some(reader))),
            failed: Arc::new(Mutex::new(None)),
        })
    }

    /// Bytes dropped so far because nobody was reading.
    #[napi]
    pub fn dropped_bytes(&self) -> DroppedJs {
        convert::dropped(self.kid.dropped_bytes())
    }

    /// Resolves once the OS accepted `data`.
    #[napi]
    pub fn write<'env>(&self, env: &'env Env, data: Bytes<'_>) -> napi::Result<Object<'env>> {
        let (kid, data) = (Arc::clone(&self.kid), convert::bytes(env, "data", data)?);
        exec::promise(env, async move { kid.write(data).await }, |()| ())
    }

    /// Waits for queued writes, then closes stdin (pipe children; `index.js` offers it on nothing else).
    #[napi]
    pub fn close_stdin<'env>(&self, env: &'env Env) -> napi::Result<Object<'env>> {
        let kid = Arc::clone(&self.kid);
        let close = async move {
            match &*kid {
                Kid::Pipe(child) => child.close_stdin().await,
                Kid::Pty(_) => Ok(()),
            }
        };
        exec::promise(env, close, |()| ())
    }

    /// Resizes the terminal (terminal children; `index.js` offers it on nothing else).
    #[napi]
    pub fn resize(&self, env: Env, cols: Js<'_, f64>, rows: Js<'_, f64>) -> napi::Result<()> {
        let Kid::Pty(child) = &*self.kid else {
            return Ok(());
        };
        let cols = convert::one(&env, "cols", cols, "a number of cells")?;
        let rows = convert::one(&env, "rows", rows, "a number of cells")?;
        let resize = || {
            let (cols, rows) = (binding::pty_side("cols", cols)?, binding::pty_side("rows", rows)?);
            child.resize(PtySize { cols, rows })
        };
        resize().map_err(|e| error::omni(&env, &e))
    }

    /// Resolves at the root's exit. `index.js` calls it once, at spawn, and hands out that promise: while it is
    /// pending its threadsafe function holds the event loop, so a Child keeps the host alive until its root exits.
    #[napi]
    pub fn exited<'env>(&self, env: &'env Env) -> napi::Result<Object<'env>> {
        let kid = Arc::clone(&self.kid);
        exec::promise(env, async move { kid.wait().await }, convert::exit)
    }

    /// Ends the whole tree with one deadline (`graceMs`, default the command's).
    #[napi]
    pub fn stop<'env>(&self, env: &'env Env, grace_ms: Option<Js<'_, f64>>) -> napi::Result<Object<'env>> {
        let kid = Arc::clone(&self.kid);
        let grace_ms = convert::opt(env, "graceMs", grace_ms, "a number of milliseconds")?;
        let stop = async move {
            let grace = grace_ms.map(|ms| binding::millis("graceMs", ms)).transpose()?;
            kid.stop(grace).await
        };
        exec::promise(env, stop, convert::exit)
    }

    /// Suspends or resumes one exact `pid:birth` identity.
    #[napi]
    pub fn freeze_member<'env>(&self, env: &'env Env, member: String, action: String) -> napi::Result<Object<'env>> {
        let (pid, birth) = member
            .split_once(':')
            .and_then(|(pid, birth)| {
                let parsed = (pid.parse::<u32>().ok()?, birth.parse::<u64>().ok()?);
                (parsed.0.to_string() == pid && parsed.1.to_string() == birth).then_some(parsed)
            })
            .filter(|(pid, birth)| *pid != 0 && *birth != 0)
            .ok_or_else(|| napi::Error::from_reason("member must be a canonical pid:birth identity"))?;
        let paused = match action.as_str() {
            "suspend" => true,
            "resume" => false,
            _ => return Err(napi::Error::from_reason("action must be suspend or resume")),
        };
        let kid = Arc::clone(&self.kid);
        exec::promise(
            env,
            async move { kid.freeze_member(hugr_omni::ControlMember { pid, birth }, paused).await },
            |outcome| match outcome {
                hugr_omni::FreezeOutcome::Changed => "changed",
                hugr_omni::FreezeOutcome::Refused => "refused",
                hugr_omni::FreezeOutcome::Unknown => "unknown",
            },
        )
    }

    /// The live processes `stop()` would end now.
    #[napi]
    pub fn processes<'env>(&self, env: &'env Env) -> napi::Result<Object<'env>> {
        let kid = Arc::clone(&self.kid);
        exec::promise(env, async move { kid.processes().await }, convert::processes)
    }

    /// Lists identity tokens for selective process control.
    #[napi(js_name = "controlMembers")]
    pub fn control_members<'env>(&self, env: &'env Env) -> napi::Result<Object<'env>> {
        let kid = Arc::clone(&self.kid);
        exec::promise(env, async move { kid.control_members().await }, |members| {
            members
                .into_iter()
                .map(|member| format!("{}:{}", member.pid, member.birth))
                .collect::<Vec<_>>()
        })
    }

    /// Stops exactly the requested identity tokens.
    #[napi(js_name = "stopSelected")]
    pub fn stop_selected<'env>(&self, env: &'env Env, tokens: Vec<String>) -> napi::Result<Object<'env>> {
        if tokens.is_empty() || tokens.len() > 256 {
            return Err(napi::Error::new(
                napi::Status::InvalidArg,
                "expected 1 to 256 control members",
            ));
        }
        let members = tokens
            .into_iter()
            .map(|token| {
                let (pid, birth) = token.split_once(':')?;
                let pid = pid.parse::<u32>().ok()?;
                let birth = birth.parse::<u64>().ok()?;
                (token == format!("{pid}:{birth}")).then_some(hugr_omni::ControlMember { pid, birth })
            })
            .collect::<Option<Vec<_>>>()
            .ok_or_else(|| napi::Error::new(napi::Status::InvalidArg, "invalid control member token"))?;
        let kid = Arc::clone(&self.kid);
        exec::promise(env, async move { kid.stop_selected(members).await }, |outcomes| {
            outcomes
                .into_iter()
                .map(|outcome| match outcome {
                    hugr_omni::SelectiveStopOutcome::Exited => "exited".to_string(),
                    hugr_omni::SelectiveStopOutcome::Unknown => "unknown".to_string(),
                })
                .collect::<Vec<_>>()
        })
    }

    #[napi(js_name = "observeTree")]
    pub fn observe_tree<'env>(&self, env: &'env Env) -> napi::Result<Object<'env>> {
        let kid = self.kid.clone();
        exec::promise(env, async move { kid.observe_tree().await }, convert::observed_tree)
    }

    #[napi(js_name = "observeProcesses")]
    pub fn observe_processes<'env>(&self, env: &'env Env) -> napi::Result<Object<'env>> {
        let kid = self.kid.clone();
        exec::promise(env, async move { kid.observe_processes().await }, convert::processes)
    }
}

/// The JS object was collected: its tree is left alone, never killed.
impl Drop for NativeChild {
    fn drop(&mut self) {
        keep(Arc::clone(&self.kid));
    }
}

/// Holds a collected child until its tree is gone: the root exited and `processes()` is empty, asked at most once a
/// second; only then is the core's child dropped (which then ends nothing). Its output: a consumer still reading holds
/// the child itself (`NativeStream`); without one, nobody can read it, and it ends within the core's drain.
///
/// An error ends the keeping too, by the rule of the core's own lingering check (`process/deadline.rs`, lead decision
/// on W13 r1): the client does not tell a lost supervisor from a failed inventory, and through a lost one nothing can
/// be stopped, so the drop kills nothing; holding on would keep the child, its dead generation and its I/O for the
/// life of the host (INV-08).
fn keep(kid: Arc<Kid>) {
    exec::spawn(async move {
        if kid.wait().await.is_err() {
            return;
        }
        while let Ok(left) = kid.processes().await {
            if left.is_empty() {
                return;
            }
            exec::sleep(RECHECK).await;
        }
    });
}

/// The core's output consumer.
enum Reader {
    Chunks(Output),
    Lines(Lines),
}

enum Item {
    Chunk(Chunk),
    Line(Line),
}

/// The claimed output consumer of a child. `index.js` iterates it with one `next()` at a time, each handing over
/// every item queued by then (H7a); leaving the loop calls `detach`, which drops the core's consumer: detached for
/// good (contract §4).
#[napi]
pub struct NativeStream {
    kid: Arc<Kid>,
    reader: Arc<Mutex<Option<Reader>>>,
    /// An error met after other items of a batch: the next `next()` rejects with it.
    failed: Arc<Mutex<Option<hugr_omni::Error>>>,
}

#[napi]
impl NativeStream {
    /// The next items, in order: at least one, and every other one already queued (at most `BATCH`); `null` at the
    /// end (and after `detach`).
    #[napi]
    pub fn next<'env>(&self, env: &'env Env) -> napi::Result<Object<'env>> {
        let (slot, failed, kid) = (
            Arc::clone(&self.reader),
            Arc::clone(&self.failed),
            Arc::clone(&self.kid),
        );
        let next = async move {
            let _holds = kid; // the child lives while its output is read
            if let Some(e) = lock(&failed).take() {
                return Err(e);
            }
            let Some(mut reader) = lock(&slot).take() else {
                return Ok(None);
            };
            let first = match reader.next().await {
                None => return Ok(None), // the end: nothing is left to read, and the reader is dropped
                Some(Err(e)) => {
                    *lock(&slot) = Some(reader);
                    return Err(e);
                }
                Some(Ok(item)) => item,
            };
            let mut batch = vec![first];
            let mut more = true;
            while more && batch.len() < BATCH {
                // Only what is queued now: a pending `next()` holds nothing yet, so dropping it loses nothing.
                match pin!(reader.next()).poll(&mut Context::from_waker(Waker::noop())) {
                    Poll::Ready(Some(Ok(item))) => batch.push(item),
                    Poll::Ready(Some(Err(e))) => {
                        *lock(&failed) = Some(e);
                        break;
                    }
                    Poll::Ready(None) => more = false,
                    Poll::Pending => break,
                }
            }
            if more {
                *lock(&slot) = Some(reader); // at the end it is dropped: nothing is left to read
            }
            Ok(Some(batch))
        };
        exec::promise(env, next, items)
    }

    /// Leaves the loop for good.
    #[napi]
    pub fn detach(&self) {
        lock(&self.reader).take();
        lock(&self.failed).take();
    }
}

impl Reader {
    async fn next(&mut self) -> Option<Result<Item, hugr_omni::Error>> {
        match self {
            Reader::Chunks(output) => output.next().await.map(|r| r.map(Item::Chunk)),
            Reader::Lines(lines) => lines.next().await.map(|r| r.map(Item::Line)),
        }
    }
}

fn items(batch: Option<Vec<Item>>) -> Option<Vec<Either<ChunkJs, LineJs>>> {
    batch.map(|b| b.into_iter().map(item).collect())
}

fn item(item: Item) -> Either<ChunkJs, LineJs> {
    match item {
        Item::Chunk(chunk) => Either::A(convert::chunk(chunk)),
        Item::Line(line) => Either::B(convert::line(line)),
    }
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}
