//! Immutable result storage. Each nested view points to an allocation held by this result.

use std::{any::Any, ptr};

use crate::raw as c;
mod child;
mod managed;
mod pipeline;
mod request;
mod services;
mod terminal;
use hugr_fabric::{Data, Error, ErrorCode, Exit, Reason, RunOutput};

pub(crate) struct Reply {
    pub(crate) code: u32,
    pub(crate) kind: u32,
    pub(crate) bytes: usize,
    resource: Option<crate::access::Resource>,
    resource_kind: u32,
    value: *const core::ffi::c_void,
    error: *const c::ErrorView,
    storage: Vec<Box<dyn Any>>,
}

// SAFETY: Only owned Send buffers and plain generated records pointing into this same
// immutable allocation set are retained. There are no borrowed foreign inputs. Moving
// the boxes does not move their contents. Publication is synchronized by the registry.
unsafe impl Send for Reply {}

fn code(error: ErrorCode) -> u32 {
    match error {
        ErrorCode::NotFound => c::ERROR_NOT_FOUND,
        ErrorCode::NotExecutable => c::ERROR_NOT_EXECUTABLE,
        ErrorCode::InvalidCwd => c::ERROR_INVALID_CWD,
        ErrorCode::InvalidArgument => c::ERROR_INVALID_ARGUMENT,
        ErrorCode::Aborted => c::ERROR_ABORTED,
        ErrorCode::OutputLimit => c::ERROR_OUTPUT_LIMIT,
        ErrorCode::Closed => c::ERROR_CLOSED,
        _ => c::ERROR_IO,
    }
}

impl Reply {
    pub(crate) fn empty(kind: u32) -> Self {
        Self {
            code: c::ERROR_OK,
            kind,
            bytes: 0,
            resource: None,
            resource_kind: c::RESOURCE_NONE,
            value: ptr::null(),
            error: ptr::null(),
            storage: Vec::new(),
        }
    }

    pub(crate) fn needs_result(&self) -> bool {
        self.code != c::ERROR_OK || !self.value.is_null() || self.resource.is_some()
    }

    pub(crate) fn claim(&mut self, expected: u32) -> crate::Call<crate::access::Resource> {
        if self.resource_kind != expected || expected == c::RESOURCE_NONE {
            return Err(c::STATUS_WRONG_TYPE);
        }
        self.resource.take().ok_or(c::STATUS_INVALID_REFERENCE)
    }

    // Internal only: records are assembled below from owned storage, never copied from the caller.
    fn keep<T: Copy + 'static>(&mut self, record: T) -> *const T {
        let owned = Box::new(record);
        let address = ptr::from_ref(owned.as_ref());
        self.storage.push(owned);
        address
    }

    fn list<T: Copy + 'static>(&mut self, data: Vec<T>) -> *const T {
        if data.is_empty() {
            return ptr::null();
        }
        let address = data.as_ptr();
        self.storage.push(Box::new(data));
        address
    }

    fn value<T: Copy + 'static>(&mut self, record: T) {
        self.value = self.keep(record).cast();
    }

    fn buffer(&mut self, bytes: Vec<u8>) -> c::Bytes {
        let len = bytes.len();
        let data = if len == 0 {
            ptr::null()
        } else {
            let data = bytes.as_ptr();
            self.storage.push(Box::new(bytes));
            data
        };
        self.bytes = self.bytes.saturating_add(len);
        c::Bytes { data, len }
    }

    fn capture(&mut self, data: Data) -> c::Bytes {
        self.buffer(match data {
            Data::Text(value) => value.into_bytes(),
            Data::Bytes(bytes) => bytes,
        })
    }

    pub(crate) fn failure(code: u32, message: String) -> Self {
        let mut reply = Self::empty(c::KIND_NONE);
        reply.diagnostic(code, message);
        reply
    }

    fn diagnostic(&mut self, code: u32, message: String) {
        let message = self.buffer(message.into_bytes());
        self.code = code;
        self.error = self.keep(c::ErrorView {
            struct_size: size_of::<c::ErrorView>() as u32,
            code,
            message,
        });
    }

    pub(crate) fn from_error(error: Error) -> Self {
        let mut reply = error
            .result()
            .cloned()
            .map_or_else(|| Self::empty(c::KIND_NONE), Self::run);
        reply.diagnostic(code(error.code()), error.to_string());
        reply
    }

    fn exit(&mut self, exit: Exit) -> *const c::ExitView {
        let reason = match exit.reason {
            Reason::Exit => c::EXIT_REASON_EXIT,
            Reason::Signal => c::EXIT_REASON_SIGNAL,
            Reason::Killed => c::EXIT_REASON_KILLED,
            Reason::Timeout => c::EXIT_REASON_TIMEOUT,
            Reason::Aborted => c::EXIT_REASON_ABORTED,
            Reason::MemoryExceeded => c::EXIT_REASON_MEMORY_EXCEEDED,
        };
        let memory_limit = exit.memory_limit.map_or(ptr::null(), |sample| {
            let tree_id = self.buffer(sample.tree_id.into_bytes());
            self.keep(c::MemoryLimitView {
                struct_size: size_of::<c::MemoryLimitView>() as u32,
                tree_id,
                rss_bytes: sample.rss_bytes,
                limit_bytes: sample.limit_bytes,
                sampled_at_ms: sample.sampled_at,
            })
        });
        let native_kind = if exit.signal.is_some() {
            c::NATIVE_KIND_SIGNAL
        } else {
            c::NATIVE_KIND_EXIT_CODE
        };
        let signal = self.buffer(exit.signal.unwrap_or_default().into_bytes());
        self.keep(c::ExitView {
            struct_size: size_of::<c::ExitView>() as u32,
            reason,
            native_kind,
            exit_code: exit.code.unwrap_or_default(),
            signal,
            memory_limit,
        })
    }

    pub(crate) fn run(output: RunOutput) -> Self {
        let mut reply = Self::empty(c::KIND_RUN);
        let format = if matches!(output.stdout, Data::Bytes(_)) {
            c::FORMAT_BYTES
        } else {
            c::FORMAT_UTF8
        };
        let exit = reply.exit(output.exit);
        let stdout_data = reply.capture(output.stdout);
        let stderr_data = reply.capture(output.stderr);
        reply.value = reply
            .keep(c::RunOutcome {
                struct_size: size_of::<c::RunOutcome>() as u32,
                format,
                exit,
                stdout_data,
                stderr_data,
            })
            .cast();
        reply
    }

    pub(crate) fn view(&self) -> c::ResultView {
        c::ResultView {
            struct_size: size_of::<c::ResultView>() as u32,
            kind: self.kind,
            resource_kind: self.resource_kind,
            value: self.value,
            error: self.error,
        }
    }
}
