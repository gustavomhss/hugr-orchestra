//! Admission, ownership and completion publication for a single local consumer.
//! The registry is never locked across a wait or a call into the Core.

use crate::{Call, raw as c, reply::Reply};
use hugr_fabric::CancellationToken;
use std::{
    collections::{HashMap, VecDeque},
    sync::{
        Arc, Condvar, LazyLock, Mutex, MutexGuard, OnceLock,
        atomic::{AtomicU64, Ordering},
    },
};
use tokio::runtime::{Builder, Runtime};

static NEXT: AtomicU64 = AtomicU64::new(1);
static HANDLES: LazyLock<Mutex<HashMap<u64, Entry>>> = LazyLock::new(Mutex::default);
static EXECUTOR: OnceLock<Result<Runtime, std::io::Error>> = OnceLock::new();

pub(crate) fn fresh() -> Call<u64> {
    NEXT.fetch_update(Ordering::Relaxed, Ordering::Relaxed, |key| key.checked_add(1))
        .map_err(|_| c::STATUS_BRIDGE_FAILURE)
}

fn lock<T>(mutex: &Mutex<T>) -> Call<MutexGuard<'_, T>> {
    mutex.lock().map_err(|_| c::STATUS_BRIDGE_FAILURE)
}

enum Entry {
    Context(Arc<Local>),
    Operation(Arc<Local>),
    Result(Reply),
    Child(Arc<crate::child::Live>),
    Cursor(Arc<crate::child::Cursor>),
    Resource(crate::access::Resource),
}

pub(crate) fn install(id: u64, binding: crate::access::Binding) -> Call<()> {
    let table = lock(&HANDLES)?;
    let local = context(&table, id)?;
    let mut state = lock(&local.state)?;
    if state.closed {
        return Err(c::STATUS_CONTEXT_CLOSED);
    }
    if state.binding.is_some() {
        return Err(c::STATUS_BUSY);
    }
    state.binding = Some(binding);
    Ok(())
}

pub(crate) fn binding(id: u64) -> Call<Option<crate::access::Binding>> {
    let table = lock(&HANDLES)?;
    let local = context(&table, id)?;
    let state = lock(&local.state)?;
    if state.closed {
        return Err(c::STATUS_CONTEXT_CLOSED);
    }
    Ok(state.binding.clone())
}

pub(crate) fn resource(id: u64) -> Call<crate::access::Resource> {
    match lock(&HANDLES)?.get(&id) {
        Some(Entry::Resource(value)) => Ok(value.clone()),
        Some(_) => Err(c::STATUS_WRONG_TYPE),
        None => Err(c::STATUS_INVALID_REFERENCE),
    }
}

pub(crate) fn claim(result: u64, expected: u32) -> Call<u64> {
    let mut table = lock(&HANDLES)?;
    let id = fresh()?;
    let reply = match table.get_mut(&result) {
        Some(Entry::Result(reply)) => reply,
        Some(_) => return Err(c::STATUS_WRONG_TYPE),
        None => return Err(c::STATUS_INVALID_REFERENCE),
    };
    let resource = reply.claim(expected)?;
    let entry = match resource {
        crate::access::Resource::Cursor(cursor) => Entry::Cursor(cursor),
        value => Entry::Resource(value),
    };
    table.insert(id, entry);
    Ok(id)
}

pub(crate) fn shutdown(id: u64) -> Call<CancellationToken> {
    let table = lock(&HANDLES)?;
    let local = context(&table, id)?;
    if lock(&local.state)?.closed {
        return Err(c::STATUS_CONTEXT_CLOSED);
    }
    Ok(local.shutdown.child_token())
}

pub(crate) fn insert_child(value: crate::child::Live) -> Call<u64> {
    let id = fresh()?;
    lock(&HANDLES)?.insert(id, Entry::Child(Arc::new(value)));
    Ok(id)
}

pub(crate) fn child(id: u64, scope: Option<u64>) -> Call<Arc<crate::child::Live>> {
    match lock(&HANDLES)?.get(&id) {
        Some(Entry::Child(child)) if scope.is_none_or(|owner| owner == child.context) => Ok(child.clone()),
        Some(Entry::Child(_)) | None => Err(c::STATUS_INVALID_REFERENCE),
        Some(_) => Err(c::STATUS_WRONG_TYPE),
    }
}

pub(crate) fn insert_cursor(value: crate::child::Cursor) -> Call<u64> {
    let id = fresh()?;
    lock(&HANDLES)?.insert(id, Entry::Cursor(Arc::new(value)));
    Ok(id)
}

pub(crate) fn cursor(id: u64, context: u64) -> Call<Arc<crate::child::Cursor>> {
    match lock(&HANDLES)?.get(&id) {
        Some(Entry::Cursor(cursor)) if context == cursor.context => Ok(cursor.clone()),
        Some(Entry::Cursor(_)) | None => Err(c::STATUS_INVALID_REFERENCE),
        Some(_) => Err(c::STATUS_WRONG_TYPE),
    }
}

#[derive(Default)]
struct Local {
    state: Mutex<State>,
    notice: Condvar,
    shutdown: CancellationToken,
}

#[derive(Default)]
struct State {
    binding: Option<crate::access::Binding>,
    closed: bool,
    in_flight: HashMap<u64, CancellationToken>,
    ready: VecDeque<Done>,
}

struct Done {
    operation: u64,
    result: u64,
    correlation: u64,
    reply: Reply,
}

fn context(table: &HashMap<u64, Entry>, id: u64) -> Call<Arc<Local>> {
    match table.get(&id) {
        Some(Entry::Context(local)) => Ok(local.clone()),
        Some(_) => Err(c::STATUS_WRONG_TYPE),
        None => Err(c::STATUS_INVALID_REFERENCE),
    }
}

pub(crate) fn open() -> Call<u64> {
    let id = fresh()?;
    lock(&HANDLES)?.insert(id, Entry::Context(Arc::default()));
    Ok(id)
}

pub(crate) fn store(reply: Reply) -> Call<u64> {
    let id = fresh()?;
    lock(&HANDLES)?.insert(id, Entry::Result(reply));
    Ok(id)
}

pub(crate) fn view(id: u64) -> Call<c::ResultView> {
    match lock(&HANDLES)?.get(&id) {
        Some(Entry::Result(reply)) => Ok(reply.view()),
        Some(_) => Err(c::STATUS_WRONG_TYPE),
        None => Err(c::STATUS_INVALID_REFERENCE),
    }
}

pub(crate) fn close(id: u64, release: bool) -> Call<()> {
    let mut table = lock(&HANDLES)?;
    let local = context(&table, id)?;
    let mut state = lock(&local.state)?;
    if release {
        table.remove(&id);
    }
    state.closed = true;
    for operation in state.in_flight.keys() {
        table.remove(operation);
    }
    let previous = std::mem::take(&mut state.ready);
    state.in_flight.clear();
    drop(state);
    drop(table);
    local.notice.notify_all();
    local.shutdown.cancel();
    drop(previous);
    Ok(())
}

pub(crate) fn release(id: u64) -> Call<()> {
    let mut table = lock(&HANDLES)?;
    match table.get(&id) {
        Some(Entry::Context(_)) => {
            drop(table);
            close(id, true)
        }
        Some(Entry::Operation(local)) => {
            let local = local.clone();
            let mut state = lock(&local.state)?;
            // Release abandons delivery. It does not request cancellation.
            state.in_flight.remove(&id);
            state.ready.retain(|done| done.operation != id);
            table.remove(&id);
            Ok(())
        }
        Some(Entry::Result(_) | Entry::Child(_) | Entry::Cursor(_) | Entry::Resource(_)) => {
            let payload = table.remove(&id);
            drop(table);
            match &payload {
                Some(Entry::Resource(resource)) => resource.disconnect(),
                Some(Entry::Cursor(cursor)) => cursor.closed.cancel(),
                Some(Entry::Child(child)) => child.cancel.cancel(),
                _ => {}
            }
            drop(payload);
            Ok(())
        }
        None => Err(c::STATUS_INVALID_REFERENCE),
    }
}

pub(crate) fn wait(id: u64) -> Call<()> {
    let table = lock(&HANDLES)?;
    let local = context(&table, id)?;
    drop(table);
    let state = local
        .notice
        .wait_while(lock(&local.state)?, |s| !s.closed && s.ready.is_empty())
        .map_err(|_| c::STATUS_BRIDGE_FAILURE)?;
    if state.closed {
        Err(c::STATUS_CONTEXT_CLOSED)
    } else {
        Ok(())
    }
}

pub(crate) fn cancel(id: u64, op: u64) -> Call<()> {
    let table = lock(&HANDLES)?;
    let local = context(&table, id)?;
    let token = lock(&local.state)?
        .in_flight
        .get(&op)
        .cloned()
        .ok_or(c::STATUS_INVALID_REFERENCE)?;
    drop(table);
    token.cancel();
    Ok(())
}

struct Ticket {
    local: Arc<Local>,
    operation: u64,
    correlation: u64,
    result: u64,
}

impl Ticket {
    fn publish(self, reply: Reply) {
        if let Ok(mut state) = self.local.state.lock()
            && state.in_flight.contains_key(&self.operation)
        {
            let wake = state.ready.is_empty();
            state.ready.push_back(Done {
                operation: self.operation,
                correlation: self.correlation,
                result: self.result,
                reply,
            });
            drop(state);
            if wake {
                self.local.notice.notify_one();
            }
        }
    }
}

pub(crate) fn submit<F: Future<Output = Reply> + Send + 'static>(
    id: u64,
    correlation: u64,
    prepare: impl FnOnce(CancellationToken) -> F,
) -> Call<u64> {
    let executor = EXECUTOR
        .get_or_init(|| {
            Builder::new_multi_thread()
                .worker_threads(2)
                .thread_name("fabric-abi")
                .enable_all()
                .build()
        })
        .as_ref()
        .map_err(|_| c::STATUS_BRIDGE_FAILURE)?;
    let mut table = lock(&HANDLES)?;
    let local = context(&table, id)?;
    let mut state = lock(&local.state)?;
    if state.closed {
        return Err(c::STATUS_CONTEXT_CLOSED);
    }
    if state.in_flight.len() >= 256 {
        return Err(c::STATUS_BUSY);
    }
    let operation = fresh()?;
    let result = fresh()?;
    let token = local.shutdown.child_token();
    state.in_flight.insert(operation, token.clone());
    table.insert(operation, Entry::Operation(local.clone()));
    drop(state);
    drop(table);
    let ticket = Ticket {
        local,
        operation,
        correlation,
        result,
    };
    let work = prepare(token);
    executor.spawn(async move {
        let reply = tokio::spawn(work)
            .await
            .unwrap_or_else(|_| Reply::failure(c::ERROR_IO, "Execution interrupted. Its outcome is unknown.".into()));
        ticket.publish(reply);
    });
    Ok(operation)
}

pub(crate) fn take(id: u64, capacity: usize, mut budget: usize, mut accept: impl FnMut(c::Completion)) -> Call<usize> {
    let mut table = lock(&HANDLES)?;
    let local = context(&table, id)?;
    let mut state = lock(&local.state)?;
    if state.closed {
        return Err(c::STATUS_CONTEXT_CLOSED);
    }
    for index in 0..capacity {
        let Some(head) = state.ready.front() else { break };
        if head.reply.bytes > budget {
            return Ok(if index == 0 { head.reply.bytes } else { 0 });
        }
        let Some(done) = state.ready.pop_front() else { break };
        budget -= done.reply.bytes;
        state.in_flight.remove(&done.operation);
        table.remove(&done.operation);
        let mut item = c::Completion {
            correlation: done.correlation,
            operation: done.operation,
            result: 0,
            kind: done.reply.kind,
            code: done.reply.code,
        };
        if done.reply.needs_result() {
            item.result = done.result;
            table.insert(done.result, Entry::Result(done.reply));
        }
        accept(item);
    }
    Ok(0)
}
