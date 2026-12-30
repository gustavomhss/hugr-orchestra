//! One interruptible wait per live context. No SDK or user callback runs under the queue lock.

use crate::{
    output::{Error, INVALID, Output, decode, release},
    raw as c,
};
use std::{
    collections::HashMap,
    pin::Pin,
    sync::{Arc, Mutex, MutexGuard, OnceLock},
    task::{Context as Task, Poll, Waker},
};

type Response = Result<Output, Error>;

pub(crate) struct Receipt {
    pub(crate) api: &'static c::ApiV1,
    pub(crate) item: c::Completion,
}

impl Drop for Receipt {
    fn drop(&mut self) {
        release(self.api, self.item.result);
    }
}

impl Receipt {
    pub(crate) fn run(mut self) -> Response {
        let item = self.item;
        self.item.result = 0;
        decode(self.api, item.result, Some(item))
    }
}

#[derive(Default)]
struct Delivery {
    waker: Option<Waker>,
    response: Option<Receipt>,
}

#[derive(Default)]
struct Pending {
    sequence: u64,
    closed: bool,
    calls: HashMap<u64, Delivery>,
}

type Calls = Mutex<Pending>;

fn acquire(calls: &Calls) -> MutexGuard<'_, Pending> {
    calls.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

pub(crate) struct Context {
    pub(crate) api: &'static c::ApiV1,
    pub(crate) id: u64,
    pending: Arc<Calls>,
    started: OnceLock<bool>,
}

impl Context {
    pub(crate) fn open(api: &'static c::ApiV1, options: &c::ContextOptions) -> Result<Arc<Self>, Error> {
        let open = api.context_open.ok_or(INVALID)?;
        let (mut id, mut diagnostic) = (0, 0);
        // SAFETY: options and all referenced buffers remain valid through the call.
        let status = unsafe { open(options, &mut id, &mut diagnostic) };
        if status != c::STATUS_OK {
            return Err(rejected(api, status, diagnostic));
        }
        if id == 0 {
            return Err(INVALID);
        }
        Ok(Arc::new(Self {
            api,
            id,
            pending: Arc::default(),
            started: OnceLock::new(),
        }))
    }

    fn ensure_waiter(&self) -> Result<(), Error> {
        let ready = self.started.get_or_init(|| {
            let (api, id, pending) = (self.api, self.id, self.pending.clone());
            std::thread::Builder::new()
                .name("fabric-sdk".into())
                .spawn(move || {
                    let _ = drain(api, id, &pending);
                    // A lost delivery path must wake every pending future without reissuing the request.
                    let wakers: Vec<_> = {
                        let mut guard = acquire(&pending);
                        guard.closed = true;
                        guard.calls.values_mut().filter_map(|call| call.waker.take()).collect()
                    };
                    for waker in wakers {
                        waker.wake();
                    }
                })
                .is_ok()
        });
        if !ready {
            return Err(INVALID);
        }
        Ok(())
    }

    pub(crate) fn start(self: &Arc<Self>, request: &c::RunRequest) -> Result<Run, Error> {
        let submit = self.api.run_start.ok_or(INVALID)?;
        self.submit(|tag, op, error| {
            // SAFETY: all nested input is borrowed until return. Both output slots are writable.
            unsafe { submit(self.id, tag, request, op, error) }
        })
        .map(Run)
    }

    pub(crate) fn submit(
        self: &Arc<Self>,
        send: impl FnOnce(u64, *mut u64, *mut u64) -> u32,
    ) -> Result<Operation, Error> {
        self.ensure_waiter()?;
        let tag = {
            let mut pending = acquire(&self.pending);
            if pending.closed {
                return Err(Error::Status(c::STATUS_CONTEXT_CLOSED));
            }
            pending.sequence = pending.sequence.checked_add(1).ok_or(INVALID)?;
            let tag = pending.sequence;
            pending.calls.insert(tag, Delivery::default());
            tag
        };
        let (mut operation, mut diagnostic) = (0, 0);
        let status = send(tag, &mut operation, &mut diagnostic);
        if status != c::STATUS_OK || operation == 0 {
            acquire(&self.pending).calls.remove(&tag);
            return Err(if status == c::STATUS_OK {
                INVALID
            } else {
                rejected(self.api, status, diagnostic)
            });
        }
        Ok(Operation {
            context: self.clone(),
            tag,
            operation,
        })
    }
}

impl Drop for Context {
    fn drop(&mut self) {
        if let Some(close) = self.api.context_close {
            // SAFETY: the last context owner invalidates the wait thread without joining it.
            unsafe {
                close(self.id);
            }
        }
        release(self.api, self.id);
    }
}

fn rejected(api: &c::ApiV1, status: u32, diagnostic: u64) -> Error {
    if diagnostic == 0 {
        return Error::Status(status);
    }
    match decode(api, diagnostic, None) {
        Err(cause) => cause,
        Ok(_) => INVALID,
    }
}

fn drain(api: &'static c::ApiV1, id: u64, calls: &Calls) -> Result<(), Error> {
    let wait = api.wait.ok_or(INVALID)?;
    let take = api.take.ok_or(INVALID)?;
    let mut batch = [c::Completion {
        correlation: 0,
        operation: 0,
        result: 0,
        kind: 0,
        code: 0,
    }; 32];
    loop {
        // SAFETY: this is the single waiting thread for this table and context.
        if unsafe { wait(id) } != c::STATUS_OK {
            return Err(INVALID);
        }
        let (mut count, mut required) = (0, 0);
        // SAFETY: writable fixed-stride array, two distinct counts and no retained pointers.
        let status = unsafe {
            take(
                id,
                batch.as_mut_ptr(),
                batch.len(),
                usize::MAX,
                &mut count,
                &mut required,
            )
        };
        if status != c::STATUS_OK || count > batch.len() || (count == 0 && required > 0) {
            return Err(INVALID);
        }
        for &item in &batch[..count] {
            let response = Receipt { api, item };
            let waker = {
                let mut pending = acquire(calls);
                let Some(delivery) = pending.calls.get_mut(&item.correlation) else {
                    continue;
                };
                delivery.response = Some(response);
                delivery.waker.take()
            };
            if let Some(waker) = waker {
                waker.wake();
            }
        }
    }
}

/// A private command pending completion. Dropping it abandons delivery.
pub struct Run(Operation);

impl Run {
    /// Request cancellation. Await the original future for the outcome of the race.
    pub fn cancel(&self) -> Result<(), Error> {
        self.0.cancel()
    }
}

impl Future for Run {
    type Output = Response;
    fn poll(mut self: Pin<&mut Self>, cx: &mut Task<'_>) -> Poll<Response> {
        Pin::new(&mut self.0).poll(cx).map(|r| r.and_then(Receipt::run))
    }
}

pub(crate) struct Operation {
    context: Arc<Context>,
    tag: u64,
    operation: u64,
}

impl Operation {
    /// Request cancellation. Await the original future for the outcome of the race.
    pub fn cancel(&self) -> Result<(), Error> {
        let cancel = self.context.api.operation_cancel.ok_or(INVALID)?;
        // SAFETY: both opaque IDs came from the same producer.
        let status = unsafe { cancel(self.context.id, self.operation) };
        if status == c::STATUS_OK {
            Ok(())
        } else {
            Err(Error::Status(status))
        }
    }
}

impl Future for Operation {
    type Output = Result<Receipt, Error>;
    fn poll(self: Pin<&mut Self>, cx: &mut Task<'_>) -> Poll<Self::Output> {
        let proposed = cx.waker().clone();
        let mut pending = acquire(&self.context.pending);
        let closed = pending.closed;
        let Some(delivery) = pending.calls.get_mut(&self.tag) else {
            return Poll::Ready(Err(INVALID));
        };
        if let Some(response) = delivery.response.take() {
            pending.calls.remove(&self.tag);
            return Poll::Ready(Ok(response));
        }
        if closed {
            return Poll::Ready(Err(INVALID));
        }
        let old = delivery.waker.replace(proposed);
        drop(pending);
        drop(old);
        Poll::Pending
    }
}

impl Drop for Operation {
    fn drop(&mut self) {
        let delivery = acquire(&self.context.pending).calls.remove(&self.tag);
        if delivery.is_some_and(|d| d.response.is_none()) {
            // If take won the race, the operation ID is already invalid. The waiter
            // still owns and releases the resulting payload.
            release(self.context.api, self.operation);
        }
    }
}
