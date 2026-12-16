//! Transfer the caller's environment by name; restore absence as well as values at exec.

use std::collections::BTreeSet;
use std::ffi::OsString;
use std::path::PathBuf;

use crate::model::ApiError;

const KEY_LIMIT: usize = 1024;
const KEY_BYTES: usize = 32 * 1024;

pub(crate) struct Context {
    pub cwd: PathBuf,
    pub umask: u32,
    pub keys: Vec<String>,
    pub encoded_keys: String,
}

fn incompatible() -> ApiError {
    ApiError::new(
        "SESSION_ENVIRONMENT",
        "Managed session environment requires valid UTF-8 and POSIX variable names; exported shell functions are unsupported.",
    )
}

fn valid_key(key: &str) -> bool {
    let mut bytes = key.bytes();
    bytes
        .next()
        .is_some_and(|first| first.is_ascii_alphabetic() || first == b'_')
        && bytes.all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
}

fn activation_key(key: &str) -> bool {
    matches!(
        key,
        "INVOCATION_ID" | "JOURNAL_STREAM" | "NOTIFY_SOCKET" | "SYSTEMD_EXEC_PID" | "FABRIC_SESSION_ID"
    ) || key.starts_with("LISTEN_")
        || key.starts_with("WATCHDOG_")
}

fn encode(keys: &[String]) -> Result<String, ApiError> {
    let value = serde_json::to_string(keys).map_err(|_| incompatible())?;
    if keys.len() > KEY_LIMIT || value.len() > KEY_BYTES {
        return Err(ApiError::new(
            "SESSION_ENVIRONMENT",
            "Environment key manifest exceeds 1024 names or 32 KiB.",
        ));
    }
    Ok(value)
}

pub(crate) fn capture() -> Result<Context, ApiError> {
    let mut keys = Vec::new();
    let mut size = 0usize;
    for (key, value) in std::env::vars_os() {
        let key = key.to_str().filter(|key| valid_key(key)).ok_or_else(incompatible)?;
        let value = value.to_str().ok_or_else(incompatible)?;
        size += key.len() + value.len() + 2;
        if size > 1024 * 1024 {
            return Err(ApiError::new(
                "SESSION_ENVIRONMENT",
                "Environment exceeds the 1 MiB transfer bound.",
            ));
        }
        if !activation_key(key) {
            keys.push(key.into())
        }
    }
    keys.sort_unstable();
    let encoded_keys = encode(&keys)?;
    let cwd = std::env::current_dir()
        .map_err(|_| ApiError::new("SESSION_CONTEXT", "Caller working directory is unavailable."))?;
    if cwd.to_str().is_none() {
        return Err(ApiError::new(
            "SESSION_CONTEXT",
            "Managed session cwd must be UTF-8 for systemd transport.",
        ));
    }
    let umask = crate::sys::linux::session::umask()
        .map_err(|_| ApiError::new("SESSION_CONTEXT", "Caller umask is unavailable."))?;
    Ok(Context {
        cwd,
        umask,
        keys,
        encoded_keys,
    })
}

pub(crate) fn arguments(arguments: &[OsString]) -> Result<(), ApiError> {
    let mut size = 0usize;
    if arguments.is_empty() || arguments[0].is_empty() {
        return Err(ApiError::new("BAD_REQUEST", "A session target program is required."));
    }
    for argument in arguments {
        let text = argument.to_str().ok_or_else(|| {
            ApiError::new(
                "SESSION_CONTEXT",
                "Managed session argv must be UTF-8 for systemd transport.",
            )
        })?;
        size += text.len() + 1;
        if size > 128 * 1024 {
            return Err(ApiError::new("BAD_REQUEST", "Session argv exceeds 128 KiB."));
        }
    }
    Ok(())
}

pub(crate) fn restored(encoded: &str, id: &str) -> Result<Vec<(String, OsString)>, ApiError> {
    if encoded.len() > KEY_BYTES {
        return Err(incompatible());
    }
    let keys: Vec<String> = serde_json::from_str(encoded).map_err(|_| incompatible())?;
    encode(&keys)?;
    let mut seen = BTreeSet::new();
    let mut values = Vec::new();
    for key in keys {
        if !valid_key(&key) || activation_key(&key) || !seen.insert(key.clone()) {
            return Err(incompatible());
        }
        let value = std::env::var_os(&key).ok_or_else(incompatible)?;
        if value.to_str().is_none() {
            return Err(incompatible());
        }
        values.push((key, value));
    }
    values.push(("FABRIC_SESSION_ID".into(), id.into()));
    Ok(values)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_portable_keys_and_no_activation_metadata_are_forwarded() {
        for valid in ["PATH", "_", "a_1"] {
            assert!(valid_key(valid))
        }
        for invalid in ["", "1A", "BASH_FUNC_x%%", "A-B", "A=B", "λ"] {
            assert!(!valid_key(invalid))
        }
        for key in [
            "INVOCATION_ID",
            "LISTEN_FDS",
            "JOURNAL_STREAM",
            "WATCHDOG_PID",
            "FABRIC_SESSION_ID",
        ] {
            assert!(activation_key(key));
        }
        assert!(!activation_key("MY_TOKEN"));
        assert!(restored("[\"PATH\",\"PATH\"]", "x").is_err());
        assert!(restored("[\"INVOCATION_ID\"]", "x").is_err());
        assert!(restored("[\"BASH_FUNC_x%%\"]", "x").is_err());
    }
}
