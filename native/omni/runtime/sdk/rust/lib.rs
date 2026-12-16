//! Rust consumer of the versioned Fabric C ABI.

pub mod child;
mod driver;
pub mod host;
pub mod managed;
mod output;
pub mod pipeline;
mod receipt;

use std::{ptr, sync::Arc, time::Duration};

#[cfg(feature = "workspace")]
#[doc(hidden)]
pub use fabric_runtime_abi::raw;

#[cfg(not(feature = "workspace"))]
#[doc(hidden)]
pub mod raw {
    include!(concat!(env!("HUGR_FABRIC_NATIVE_DIR"), "/catalog.rs"));
    include!(concat!(env!("HUGR_FABRIC_NATIVE_DIR"), "/constants.rs"));
}

use driver::Context;
pub use driver::Run;
pub use output::{Error, MemoryLimit, Output};

/// An open context tied to one ABI producer.
#[derive(Clone)]
pub struct Client(Arc<Context>);

/// Private run options. Durations and limits distinguish zero from absence.
#[derive(Default)]
pub struct Options<'a> {
    /// A present empty slice opens and closes the input pipe.
    pub input: Option<&'a [u8]>,
    /// Maximum capture per stream.
    pub max_output_bytes: Option<usize>,
    /// Total private command timeout.
    pub timeout: Option<Duration>,
    /// Grace period before forced termination.
    pub grace: Option<Duration>,
    /// Monitor the whole tree for this RSS threshold.
    pub max_rss_bytes: Option<u64>,
    /// Explicit current directory.
    pub cwd: Option<&'a str>,
    /// Preserve bytes without UTF-8 decoding.
    pub binary: bool,
    /// Merge stderr into stdout.
    pub merge_stderr: bool,
}

fn negotiate() -> Result<&'static raw::ApiV1, Error> {
    let mut info = raw::ApiInfoV1 {
        struct_size: size_of::<raw::ApiInfoV1>() as u32,
        abi_major: 0,
        abi_minor: 0,
        table_size: 0,
        capabilities: 0,
        table: ptr::null(),
    };
    // SAFETY: the fixed descriptor has the negotiated size and is exclusively writable.
    let status = unsafe { raw::hugr_fabric_get_api_v1(1, &mut info) };
    if status != raw::STATUS_OK {
        return Err(Error::Status(status));
    }
    let ptr = info.table.cast::<raw::ApiV1>();
    if info.abi_major != 1 || ptr.is_null() || !ptr.is_aligned() || info.table_size < size_of::<raw::ApiV1>() as u32 {
        return Err(Error::Status(raw::STATUS_INCOMPATIBLE_ABI));
    }
    // SAFETY: the linked ABI producer guarantees a static immutable table after success.
    let api = unsafe { &*ptr };
    if !api.complete() {
        return Err(Error::Status(raw::STATUS_INCOMPATIBLE_ABI));
    }
    Ok(api)
}

fn bytes(source: &[u8]) -> raw::Bytes {
    raw::Bytes {
        data: source.as_ptr(),
        len: source.len(),
    }
}

#[cfg(not(feature = "workspace"))]
fn cargo_supervisor() -> Option<raw::Bytes> {
    use std::path::Path;
    let profile = Path::new(env!("FABRIC_BUILD_PROFILE"));
    if !profile.is_absolute() {
        return None;
    }
    let exe = std::env::current_exe().ok()?.canonicalize().ok()?;
    let dir = exe.parent()?;
    if dir != profile && dir != profile.join("deps") && dir != profile.join("examples") {
        return None;
    }
    let hint = env!("FABRIC_PACKAGE_SUPERVISOR");
    let file = Path::new(hint);
    if dir.join(file.file_name()?).try_exists().ok()? {
        return None;
    }
    file.is_file().then(|| bytes(hint.as_bytes()))
}

fn ns(value: Option<Duration>) -> Result<u64, Error> {
    value
        .unwrap_or_default()
        .as_nanos()
        .try_into()
        .map_err(|_| Error::Status(raw::STATUS_INVALID_ARGUMENT))
}

impl Client {
    /// Validate the complete v1 contract before opening a context.
    pub fn connect() -> Result<Self, Error> {
        Self::open(negotiate()?, None)
    }

    /// Select an explicit supervisor executable before opening the first context.
    pub fn with_supervisor(path: &str) -> Result<Self, Error> {
        Self::open(negotiate()?, Some(path))
    }

    fn open(table: &'static raw::ApiV1, supervisor: Option<&str>) -> Result<Self, Error> {
        let path = supervisor.map(|s| bytes(s.as_bytes()));
        // A relocated binary uses the Core's normal sibling discovery.
        // A Cargo consumer can also run straight from its build directory.
        #[cfg(not(feature = "workspace"))]
        let package = cargo_supervisor();
        #[cfg(feature = "workspace")]
        let package = None::<raw::Bytes>;
        let options = raw::ContextOptions {
            struct_size: size_of::<raw::ContextOptions>() as u32,
            path_format: raw::PATH_FORMAT_UTF8,
            supervisor_explicit: path.as_ref().map_or(ptr::null(), ptr::from_ref),
            supervisor_env: ptr::null(),
            supervisor_package: package.as_ref().map_or(ptr::null(), ptr::from_ref),
        };
        Context::open(table, &options).map(Self)
    }

    /// Start one private command and return an independently cancellable future.
    pub fn run(&self, program: &str, args: &[&str], options: Options<'_>) -> Result<Run, Error> {
        Self::run_request(program, args, options, |request| self.0.start(&request))
    }

    fn run_request<T>(
        program: &str,
        args: &[&str],
        options: Options<'_>,
        submit: impl FnOnce(raw::RunRequest) -> Result<T, Error>,
    ) -> Result<T, Error> {
        let mut flags = 0;
        if options.binary {
            flags |= raw::COMMAND_BINARY_OUTPUT;
        }
        if options.merge_stderr {
            flags |= raw::COMMAND_MERGE_STDERR;
        }
        if options.timeout.is_some() {
            flags |= raw::COMMAND_HAS_TIMEOUT;
        }
        if options.grace.is_some() {
            flags |= raw::COMMAND_HAS_GRACE;
        }
        if options.max_rss_bytes.is_some() {
            flags |= raw::COMMAND_HAS_MAX_RSS;
        }
        let args: Vec<_> = args.iter().map(|arg| bytes(arg.as_bytes())).collect();
        let cwd = options.cwd.map(|path| bytes(path.as_bytes()));
        let command = raw::CommandSpec {
            struct_size: size_of::<raw::CommandSpec>() as u32,
            flags,
            program: bytes(program.as_bytes()),
            args: args.as_ptr(),
            arg_count: args.len(),
            cwd: cwd.as_ref().map_or(ptr::null(), ptr::from_ref),
            environment: ptr::null(),
            windows_verbatim_args: ptr::null(),
            pty: ptr::null(),
            timeout_ns: ns(options.timeout)?,
            grace_ns: ns(options.grace)?,
            max_rss_bytes: options.max_rss_bytes.unwrap_or_default(),
        };
        let input = options.input.map(bytes);
        let request = raw::RunRequest {
            struct_size: size_of::<raw::RunRequest>() as u32,
            flags: if options.max_output_bytes.is_some() {
                raw::RUN_HAS_MAX_OUTPUT
            } else {
                0
            },
            command: &command,
            input: input.as_ref().map_or(ptr::null(), ptr::from_ref),
            max_output_bytes: options.max_output_bytes.unwrap_or_default() as u64,
            managed: ptr::null(),
        };
        submit(request)
    }
}

#[cfg(all(test, feature = "workspace"))]
mod tests;
