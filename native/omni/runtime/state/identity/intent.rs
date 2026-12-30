//! Private, versioned, unambiguous comparison of the effective request.
//! The journal sees the MAC, never the input, environment or key.

use super::Session;
use crate::owner::Error;
use hmac::{Hmac, Mac};
use sha2::Sha256;
use std::time::Duration;

/// Owner-side intent encoder. The key must be stable and specific to this purpose.
pub struct Intent(Hmac<Sha256>);

impl Intent {
    /// Start a new comparison using an origin-protected key.
    pub fn new(key: &[u8; 32]) -> Result<Self, Error> {
        let mut mac = Hmac::<Sha256>::new_from_slice(key).map_err(|_| Error::Incompatible)?;
        mac.update(b"HuGR Fabric / intent / v1\0");
        Ok(Self(mac))
    }

    /// Append one effective field. Call in canonical order for additional
    /// launch options, including byte-valued input and operating system strings.
    pub fn field(&mut self, name: &str, value: &[u8]) {
        for part in [name.as_bytes(), value] {
            self.0.update(&(part.len() as u64).to_be_bytes());
            self.0.update(part);
        }
    }

    /// Bind to stable identities, excluding display names and observer lifetimes.
    pub fn binding(&mut self, session: &Session) {
        self.field("session", session.id.as_bytes());
        self.field("version", session.version.as_bytes());
        if let Some(mission) = &session.mission {
            self.field("mission", mission.as_bytes());
        }
    }

    /// Append one program, preserving argument boundaries and pipeline order.
    pub fn command(&mut self, program: &str, args: &[String]) {
        self.field("program", program.as_bytes());
        for arg in args {
            self.field("arg", arg.as_bytes());
        }
    }

    /// Include total timeout, not remaining time or an observer's local wait.
    pub fn policy(&mut self, timeout: Option<Duration>, interactive: bool, scopes: &[String]) {
        if let Some(duration) = timeout {
            self.field("timeout_ns", &duration.as_nanos().to_be_bytes());
        }
        self.field("interactive", &[u8::from(interactive)]);
        let mut ordered: Vec<_> = scopes.iter().collect();
        ordered.sort_unstable();
        for scope in ordered {
            self.field("scope", scope.as_bytes());
        }
    }

    /// The only value the origin stores for comparison of these fields.
    pub fn finish(self) -> [u8; 32] {
        self.0.finalize().into_bytes().into()
    }
}
