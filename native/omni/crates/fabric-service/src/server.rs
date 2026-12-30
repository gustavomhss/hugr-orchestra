//! Bounded same-user Unix socket service. Observed processes are never owned or reaped here.

use std::io::{self, Read, Write};
use std::os::unix::net::UnixStream;
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;

use crate::inventory::{Collector, State};
use crate::model::{ApiError, SCAN_INTERVAL_MS};
use crate::protocol::{self, MAX_REQUEST_BYTES, Operation};

const MAX_CLIENTS: usize = 16;
const CLIENT_BUDGET: Duration = Duration::from_secs(5);

type Shared = Arc<Mutex<State>>;

#[derive(Serialize)]
struct Ready<'a> {
    event: &'static str,
    socket: &'a Path,
    pid: u32,
}

pub(crate) fn run(path: &Path) -> Result<(), ApiError> {
    let endpoint = crate::paths::bind(path)
        .map_err(|error| ApiError::new("IO", format!("Cannot bind the private service endpoint: {error}")))?;
    let collector = Arc::new(Collector::with_state(path));
    let mut initial = State::default();
    initial.update(collector.scan());
    let state = Arc::new(Mutex::new(initial));
    let scanner = Arc::clone(&state);
    let source = Arc::clone(&collector);
    std::thread::Builder::new()
        .name("fabric-inventory".into())
        .spawn(move || {
            loop {
                std::thread::sleep(Duration::from_millis(SCAN_INTERVAL_MS));
                let result = source.scan();
                let Ok(mut state) = scanner.lock() else { return };
                state.update(result);
            }
        })
        .map_err(|error| ApiError::new("IO", format!("Cannot start inventory worker: {error}")))?;
    let ready = Ready {
        event: "ready",
        socket: &endpoint.socket,
        pid: std::process::id(),
    };
    let mut stdout = io::stdout().lock();
    serde_json::to_writer(&mut stdout, &ready)
        .map_err(|error| ApiError::new("IO", format!("Cannot report service readiness: {error}")))?;
    stdout
        .write_all(b"\n")
        .and_then(|_| stdout.flush())
        .map_err(|error| ApiError::new("IO", format!("Cannot report service readiness: {error}")))?;
    drop(stdout);
    let clients = Arc::new(AtomicUsize::new(0));
    for accepted in endpoint.listener.incoming() {
        let stream = match accepted {
            Ok(stream) => stream,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(ApiError::new("IO", format!("Service accept failed: {error}"))),
        };
        if clients
            .fetch_update(Ordering::AcqRel, Ordering::Acquire, |count| {
                (count < MAX_CLIENTS).then_some(count + 1)
            })
            .is_err()
        {
            let mut stream = stream;
            let _ = write_response(
                &mut stream,
                Err(ApiError::new("BUSY", "All service client slots are occupied.")),
                Duration::from_millis(50),
            );
            continue;
        }
        let permit = ClientPermit(Arc::clone(&clients));
        let shared = Arc::clone(&state);
        let source = Arc::clone(&collector);
        let _ = std::thread::Builder::new().name("fabric-client".into()).spawn(move || {
            let _permit = permit;
            handle(stream, shared, source);
        });
    }
    Ok(())
}

struct ClientPermit(Arc<AtomicUsize>);

impl Drop for ClientPermit {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::AcqRel);
    }
}

fn handle(mut stream: UnixStream, shared: Shared, collector: Arc<Collector>) {
    let response = (|| {
        let peer = crate::sys::unix::peer_uid(&stream)
            .map_err(|_| ApiError::new("UNAUTHORIZED", "Cannot verify the socket peer."))?;
        if peer != crate::sys::unix::uid() {
            return Err(ApiError::new(
                "UNAUTHORIZED",
                "The socket peer must be the service user.",
            ));
        }
        dispatch(protocol::parse(&read_request(&mut stream)?)?, &shared, &collector)
    })();
    let _ = write_response(&mut stream, response, CLIENT_BUDGET);
}

fn dispatch(operation: Operation, shared: &Shared, collector: &Collector) -> Result<Value, ApiError> {
    let state = shared
        .lock()
        .map_err(|_| ApiError::new("INTERNAL", "Inventory worker state is unavailable."))?;
    match operation {
        Operation::Status => protocol::value(state.status()),
        Operation::List => protocol::value(state.listing()?),
        Operation::Signal(identity, signal) => {
            state.authorize_signal(&identity)?;
            drop(state);
            protocol::value(collector.signal(identity, signal)?)
        }
    }
}

fn remaining(deadline: Instant) -> Result<Duration, ApiError> {
    deadline
        .checked_duration_since(Instant::now())
        .filter(|duration| !duration.is_zero())
        .ok_or_else(|| ApiError::new("TIMEOUT", "Service request deadline expired."))
}

fn read_request(stream: &mut UnixStream) -> Result<Vec<u8>, ApiError> {
    let deadline = Instant::now() + CLIENT_BUDGET;
    let mut request = Vec::new();
    let mut buffer = [0u8; 1024];
    loop {
        stream.set_read_timeout(Some(remaining(deadline)?)).map_err(io_error)?;
        let count = match stream.read(&mut buffer) {
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            result => result.map_err(io_error)?,
        };
        if count == 0 {
            return Err(ApiError::new("BAD_REQUEST", "Request must end with a newline."));
        }
        if let Some(end) = buffer[..count].iter().position(|byte| *byte == b'\n') {
            if request.len() + end + 1 > MAX_REQUEST_BYTES {
                return Err(ApiError::new("REQUEST_TOO_LARGE", "Request exceeds 8 KiB."));
            }
            if buffer[end + 1..count].iter().any(|byte| !byte.is_ascii_whitespace()) {
                return Err(ApiError::new(
                    "BAD_REQUEST",
                    "Only one request is allowed per connection.",
                ));
            }
            request.extend_from_slice(&buffer[..end]);
            return Ok(request);
        }
        if request.len() + count >= MAX_REQUEST_BYTES {
            return Err(ApiError::new("REQUEST_TOO_LARGE", "Request exceeds 8 KiB."));
        }
        request.extend_from_slice(&buffer[..count]);
    }
}

fn write_response(stream: &mut UnixStream, response: Result<Value, ApiError>, budget: Duration) -> io::Result<()> {
    let deadline = Instant::now() + budget;
    let bytes = protocol::encode(response);
    let mut remaining = bytes.as_slice();
    while !remaining.is_empty() {
        let duration = deadline
            .checked_duration_since(Instant::now())
            .filter(|duration| !duration.is_zero())
            .ok_or_else(|| io::Error::new(io::ErrorKind::TimedOut, "response deadline expired"))?;
        stream.set_write_timeout(Some(duration))?;
        match stream.write(remaining) {
            Ok(0) => {
                return Err(io::Error::new(
                    io::ErrorKind::WriteZero,
                    "socket closed while writing response",
                ));
            }
            Ok(written) => remaining = &remaining[written..],
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(error),
        }
    }
    Ok(())
}

fn io_error(error: io::Error) -> ApiError {
    let code = match error.kind() {
        io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock => "TIMEOUT",
        _ => "IO",
    };
    ApiError::new(code, format!("Service socket I/O failed: {error}"))
}

#[cfg(test)]
mod tests;
