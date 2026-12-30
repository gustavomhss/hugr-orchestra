//! One ABI context per JavaScript environment. All native waits and result
//! copies run on its waiter, never on the event loop or the libuv pool.
mod child;
mod command;
mod handle;
mod managed;
mod result;
mod services;
mod terminal;

use fabric_runtime_sdk::raw as c;
use napi::bindgen_prelude::Object;
use napi::{Env, Error, JsDeferred, Result};
use napi_derive::napi;
use result::Answer;
use std::collections::HashMap;
use std::ptr::null;
use std::sync::{Arc, Mutex, MutexGuard};

type Resolver = Box<dyn FnOnce(Env) -> Result<Answer> + Send>;
type Deferred = JsDeferred<Answer, Resolver>;

struct Pending {
    operation: u64,
    deferred: Deferred,
}

#[derive(Default)]
struct State {
    calls: HashMap<u64, Pending>,
    closed: bool,
}

struct Context {
    api: &'static c::ApiV1,
    id: u64,
    state: Mutex<State>,
}

fn incompatible() -> Error {
    Error::from_reason("INCOMPATIBLE_ABI")
}

fn table() -> Result<&'static c::ApiV1> {
    let mut info = c::ApiInfoV1 {
        struct_size: size_of::<c::ApiInfoV1>() as u32,
        abi_major: 0,
        abi_minor: 0,
        table_size: 0,
        capabilities: 0,
        table: null(),
    };
    // SAFETY: the complete fixed descriptor is writable for the duration of negotiation.
    let status = unsafe { c::hugr_fabric_get_api_v1(1, &mut info) };
    let pointer = info.table.cast::<c::ApiV1>();
    if status != c::STATUS_OK
        || info.abi_major != 1
        || pointer.is_null()
        || !pointer.is_aligned()
        || info.table_size < size_of::<c::ApiV1>() as u32
    {
        return Err(incompatible());
    }
    // SAFETY: the linked producer returns an immutable static table on success.
    let api = unsafe { &*pointer };
    if !api.complete() {
        return Err(incompatible());
    }
    Ok(api)
}

impl Context {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn shutdown(&self) {
        let calls = {
            let mut state = self.lock();
            if state.closed {
                return;
            }
            state.closed = true;
            std::mem::take(&mut state.calls)
        };
        if let Some(close) = self.api.context_close {
            // SAFETY: self owns the context until its waiter exits.
            unsafe {
                close(self.id);
            }
        }
        for (_, call) in calls {
            call.deferred.reject(Error::from_reason("CONTEXT_CLOSED"));
        }
    }

    fn drive(&self) -> Result<()> {
        let wait = self.api.wait.ok_or_else(incompatible)?;
        let take = self.api.take.ok_or_else(incompatible)?;
        let mut batch = [c::Completion {
            correlation: 0,
            operation: 0,
            result: 0,
            kind: 0,
            code: 0,
        }; 32];
        loop {
            // SAFETY: this is the sole waiter for a live producer context.
            if unsafe { wait(self.id) } != c::STATUS_OK {
                return Ok(());
            }
            let (mut count, mut needed) = (0, 0);
            // SAFETY: the array and both counts are exclusive and the supplied capacity is exact.
            let status = unsafe {
                take(
                    self.id,
                    batch.as_mut_ptr(),
                    batch.len(),
                    usize::MAX,
                    &mut count,
                    &mut needed,
                )
            };
            if status != c::STATUS_OK || count > batch.len() || (count == 0 && needed != 0) {
                return Err(incompatible());
            }
            for &item in &batch[..count] {
                let pending = self.lock().calls.remove(&item.correlation);
                let response = result::decode(self.api, item.result, Some(item));
                if let Some(call) = pending {
                    call.deferred.resolve(Box::new(move |_| response));
                }
            }
        }
    }
}

impl Drop for Context {
    fn drop(&mut self) {
        self.shutdown();
        result::release(self.api, self.id);
    }
}

/// Private JS bridge. No path or session identifier grants ownership.
#[napi]
pub struct Runtime {
    inner: Arc<Context>,
}

impl Drop for Runtime {
    fn drop(&mut self) {
        self.inner.shutdown();
    }
}

#[napi]
impl Runtime {
    /// Negotiate before opening a context or dispatching work.
    #[napi(constructor)]
    pub fn new(env: Env, package: String, explicit: Option<String>) -> Result<Self> {
        let api = table()?;
        let open = api.context_open.ok_or_else(incompatible)?;
        let package_path = command::bytes(package.as_bytes());
        let override_path = explicit.as_ref().map(|s| command::bytes(s.as_bytes()));
        let options = c::ContextOptions {
            struct_size: size_of::<c::ContextOptions>() as u32,
            path_format: c::PATH_FORMAT_UTF8,
            supervisor_explicit: override_path.as_ref().map_or(null(), std::ptr::from_ref),
            supervisor_env: null(),
            supervisor_package: &package_path,
        };
        let (mut id, mut error) = (0, 0);
        // SAFETY: nested strings are borrowed until return and outputs are disjoint.
        let status = unsafe { open(&options, &mut id, &mut error) };
        if status != c::STATUS_OK || id == 0 {
            result::release(api, error);
            return Err(Error::from_reason(format!("Fabric context status {status}")));
        }
        let inner = Arc::new(Context {
            api,
            id,
            state: Mutex::default(),
        });
        let worker = inner.clone();
        let weak = Arc::downgrade(&inner);
        env.add_env_cleanup_hook(weak, |weak| {
            if let Some(live) = weak.upgrade() {
                live.shutdown();
            }
        })?;
        std::thread::Builder::new()
            .name("fabric-js".into())
            .spawn(move || {
                let _ = worker.drive();
                worker.shutdown();
            })
            .map_err(|e| Error::from_reason(e.to_string()))?;
        Ok(Self { inner })
    }

    /// A local operation cancel only. It never calls request_cancel_start.
    #[napi]
    pub fn cancel(&self, tag: u32) -> Result<()> {
        let cancel = self.inner.api.operation_cancel.ok_or_else(incompatible)?;
        let operation = self.inner.lock().calls.get(&u64::from(tag)).map(|p| p.operation);
        if let Some(id) = operation {
            // SAFETY: operation and context share the same producer. A completed operation may be gone.
            unsafe {
                cancel(self.inner.id, id);
            }
        }
        Ok(())
    }
}

impl Runtime {
    fn submit<'a>(
        &self,
        env: &'a Env,
        tag: u32,
        send: impl FnOnce(u64, u64, &mut u64, &mut u64) -> u32,
    ) -> Result<Object<'a>> {
        let tag = u64::from(tag);
        let mut state = self.inner.lock();
        if state.closed || state.calls.contains_key(&tag) {
            return Err(Error::from_reason("Invalid Fabric operation"));
        }
        let (deferred, promise) = env.create_deferred::<Answer, Resolver>()?;
        let (mut operation, mut diagnostic) = (0, 0);
        let status = send(self.inner.id, tag, &mut operation, &mut diagnostic);
        if status == c::STATUS_OK && operation != 0 {
            state.calls.insert(tag, Pending { operation, deferred });
        } else {
            drop(state);
            let response = if diagnostic != 0 {
                result::decode(self.inner.api, diagnostic, None)
            } else {
                Ok(Answer {
                    status: Some(status),
                    ..Default::default()
                })
            };
            deferred.resolve(Box::new(move |_| response));
        }
        Ok(promise)
    }
}
