//! Versioned, bounded JSON lines. One request and response per connection.

use std::io::{self, Write};

#[cfg(any(target_os = "linux", target_os = "macos", test))]
use serde::Deserialize;
use serde::Serialize;
#[cfg(any(target_os = "linux", target_os = "macos", test))]
use serde_json::Value;

use crate::model::{ApiError, VERSION};
#[cfg(any(target_os = "linux", target_os = "macos", test))]
use crate::model::{Identity, Signal};

#[cfg(any(target_os = "linux", target_os = "macos", test))]
pub(crate) const MAX_REQUEST_BYTES: usize = 8 * 1024;
pub(crate) const MAX_RESPONSE_BYTES: usize = 4 * 1024 * 1024;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg(any(target_os = "linux", target_os = "macos", test))]
struct Request {
    v: u8,
    op: String,
    identity: Option<Identity>,
    signal: Option<Signal>,
}

#[derive(Debug)]
#[cfg(any(target_os = "linux", target_os = "macos", test))]
pub(crate) enum Operation {
    Status,
    List,
    Signal(Identity, Signal),
}

#[cfg(any(target_os = "linux", target_os = "macos", test))]
pub(crate) fn parse(bytes: &[u8]) -> Result<Operation, ApiError> {
    if bytes.len() > MAX_REQUEST_BYTES {
        return Err(ApiError::new("REQUEST_TOO_LARGE", "Request exceeds 8 KiB."));
    }
    let request: Request = serde_json::from_slice(bytes)
        .map_err(|_| ApiError::new("BAD_REQUEST", "Expected one versioned JSON request with known fields."))?;
    if request.v != VERSION {
        return Err(ApiError::new(
            "UNSUPPORTED_VERSION",
            "This service accepts protocol version 2.",
        ));
    }
    match request.op.as_str() {
        "status" | "list" if request.identity.is_some() || request.signal.is_some() => Err(ApiError::new(
            "BAD_REQUEST",
            "Only signal accepts identity and signal fields.",
        )),
        "status" => Ok(Operation::Status),
        "list" => Ok(Operation::List),
        "signal" => {
            let identity = request
                .identity
                .ok_or_else(|| ApiError::new("BAD_REQUEST", "signal requires an identity copied from list."))?;
            if identity.pid <= 1 || identity.birth.is_empty() || identity.birth.len() > 128 {
                return Err(ApiError::new("BAD_REQUEST", "Invalid process identity."));
            }
            Ok(Operation::Signal(identity, request.signal.unwrap_or_default()))
        }
        _ => Err(ApiError::new(
            "UNKNOWN_OPERATION",
            "Supported operations: status, list, signal.",
        )),
    }
}

#[derive(Serialize)]
struct Success<T: Serialize> {
    v: u8,
    ok: bool,
    result: T,
}

#[derive(Serialize)]
struct Failure {
    v: u8,
    ok: bool,
    error: ApiError,
}

struct BoundedBytes(Vec<u8>);

impl Write for BoundedBytes {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        if bytes.len() > (MAX_RESPONSE_BYTES - 1).saturating_sub(self.0.len()) {
            return Err(io::Error::other("response exceeds 4 MiB"));
        }
        self.0.extend_from_slice(bytes);
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
pub(crate) fn value(value: impl Serialize) -> Result<Value, ApiError> {
    serde_json::to_value(value).map_err(|_| ApiError::new("INTERNAL", "Could not serialize the service response."))
}

pub(crate) fn encode<T: Serialize>(result: Result<T, ApiError>) -> Vec<u8> {
    let mut out = BoundedBytes(Vec::new());
    let encoded = match result {
        Ok(result) => serde_json::to_writer(
            &mut out,
            &Success {
                v: VERSION,
                ok: true,
                result,
            },
        ),
        Err(error) => serde_json::to_writer(
            &mut out,
            &Failure {
                v: VERSION,
                ok: false,
                error,
            },
        ),
    };
    if encoded.is_err() {
        return b"{\"v\":2,\"ok\":false,\"error\":{\"code\":\"RESPONSE_TOO_LARGE\",\"message\":\"Response exceeds 4 MiB; no complete result was sent.\"}}\n".to_vec();
    }
    out.0.push(b'\n');
    out.0
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

    use super::*;

    #[test]
    fn rejects_unknown_fields_versions_and_ambiguous_signal_requests() {
        for input in [
            r#"{"v":1,"op":"list"}"#,
            r#"{"v":2,"op":"signal"}"#,
            r#"{"v":2,"op":"signal","identity":{"pid":42,"birth":"x"},"signal":"stop"}"#,
            r#"{"v":2,"op":"list","identity":{"pid":42,"birth":"x"}}"#,
            r#"{"v":2,"op":"list","extra":true}"#,
            r#"{"v":2,"op":"stop","identity":{"pid":42,"birth":"x"}}"#,
        ] {
            assert!(parse(input.as_bytes()).is_err(), "{input}");
        }
        assert!(matches!(parse(br#"{"v":2,"op":"list"}"#), Ok(Operation::List)));
    }

    #[test]
    fn response_overflow_is_a_bounded_failure_not_truncated_success() {
        let response = encode(Ok("x".repeat(MAX_RESPONSE_BYTES)));
        assert!(response.len() < MAX_RESPONSE_BYTES);
        let value: Value = serde_json::from_slice(&response).unwrap();
        assert_eq!(value["ok"], false);
        assert_eq!(value["error"]["code"], "RESPONSE_TOO_LARGE");
        assert!(value.get("result").is_none());
    }

    #[test]
    fn defaults_to_term_and_retains_the_full_identity() {
        let parsed = parse(br#"{"v":2,"op":"signal","identity":{"pid":42,"birth":"boot:123"}}"#).unwrap();
        assert!(matches!(parsed, Operation::Signal(Identity { pid: 42, birth }, Signal::Term) if birth == "boot:123"));
    }
}
