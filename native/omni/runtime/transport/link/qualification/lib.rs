//! Isolated LIB1 qualification. This package is not a production dependency.
//! Only the complete out-of-band verification is exercised. No discovery,
//! abbreviated user code, saved sessions, or fallback cipher suite.
use crypto_provider_rustcrypto::RustCrypto;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::time::Instant;
use ukey2_connections::{
    D2DConnectionContextV1, D2DHandshakeContext, HandshakeImplementation, InitiatorD2DHandshakeContext, NextProtocol,
    ServerD2DHandshakeContext,
};

const SUITE: NextProtocol = NextProtocol::Aes256GcmSiv;
const HANDSHAKE_MAX: usize = 64 * 1024;
const MAX_PLAINTEXT: usize = 1 << 20;
const MAX_ENVELOPE: usize = MAX_PLAINTEXT + 4096;

/// Abort this connection. No partial grants or downgrade.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Rejected;

fn checked<T>(step: impl FnOnce() -> Result<T, Rejected>) -> Result<T, Rejected> {
    catch_unwind(AssertUnwindSafe(step)).map_err(|_| Rejected)?
}

fn valid(deadline: Instant, bytes: &[u8]) -> Result<(), Rejected> {
    if Instant::now() >= deadline || bytes.is_empty() || bytes.len() > HANDSHAKE_MAX {
        return Err(Rejected);
    }
    Ok(())
}

/// Client before server hello.
pub struct Client(InitiatorD2DHandshakeContext<RustCrypto>, Instant);
/// Owner waiting for the final UKEY2 message.
pub struct Server(ServerD2DHandshakeContext<RustCrypto>, Instant);

impl Client {
    /// Start the sole candidate suite.
    pub fn start(deadline: Instant) -> Result<(Self, Vec<u8>), Rejected> {
        checked(|| {
            let c = InitiatorD2DHandshakeContext::new(HandshakeImplementation::Spec, vec![SUITE]);
            let hello = c.get_next_handshake_message().ok_or(Rejected)?;
            valid(deadline, &hello)?;
            Ok((Self(c, deadline), hello))
        })
    }

    /// Return the final handshake bytes and a pending verification.
    pub fn finish(mut self, reply: &[u8]) -> Result<(Pending, Vec<u8>), Rejected> {
        checked(|| {
            valid(self.1, reply)?;
            self.0.handle_handshake_message(reply).map_err(|_| Rejected)?;
            let finish = self.0.get_next_handshake_message().ok_or(Rejected)?;
            valid(self.1, &finish)?;
            Ok((Pending::new(self.0, self.1)?, finish))
        })
    }
}

impl Server {
    /// Accept an initiator hello and issue the server reply.
    pub fn accept(hello: &[u8], deadline: Instant) -> Result<(Self, Vec<u8>), Rejected> {
        checked(|| {
            valid(deadline, hello)?;
            let mut s = ServerD2DHandshakeContext::new(HandshakeImplementation::Spec, &[SUITE]);
            s.handle_handshake_message(hello).map_err(|_| Rejected)?;
            let reply = s.get_next_handshake_message().ok_or(Rejected)?;
            valid(deadline, &reply)?;
            Ok((Self(s, deadline), reply))
        })
    }

    /// No traffic is released as a result of this step.
    pub fn finish(mut self, last: &[u8]) -> Result<Pending, Rejected> {
        checked(|| {
            valid(self.1, last)?;
            self.0.handle_handshake_message(last).map_err(|_| Rejected)?;
            Pending::new(self.0, self.1)
        })
    }
}

/// Both peers must consult an independent, authenticated host before approval.
pub struct Pending {
    state: Box<dyn D2DHandshakeContext>,
    deadline: Instant,
    check: [u8; 32],
}

impl Pending {
    fn new(state: impl D2DHandshakeContext + 'static, deadline: Instant) -> Result<Self, Rejected> {
        let completed = state.completed_handshake().map_err(|_| Rejected)?;
        if completed.next_protocol != SUITE {
            return Err(Rejected);
        }
        let check = completed
            .auth_string::<RustCrypto>()
            .derive_array::<32>()
            .ok_or(Rejected)?;
        Ok(Self {
            state: Box::new(state),
            deadline,
            check,
        })
    }

    /// Complete AUTH_STRING for the trusted host's independent comparison.
    /// Do not send this on the pending channel, nor to a model or logs.
    pub fn verification(&self) -> &[u8; 32] {
        &self.check
    }

    /// The external authorizer compares both checks and confirms the exact
    /// instance, subject, purpose and scope represented by the binding.
    pub fn confirm(
        mut self,
        binding: Vec<u8>,
        authorize: impl FnOnce(&[u8; 32], &[u8]) -> bool,
    ) -> Result<(Confirmation, Vec<u8>), Rejected> {
        checked(|| {
            valid(self.deadline, &binding)?;
            if !authorize(&self.check, &binding) || Instant::now() >= self.deadline {
                return Err(Rejected);
            }
            let context = self.state.to_connection_context().map_err(|_| Rejected)?;
            let mut channel = Channel {
                context: Some(context),
                binding,
            };
            let hello = channel.seal(b"HuGR-Fabric/link/1/confirm")?;
            Ok((Confirmation(channel, self.deadline), hello))
        })
    }
}

/// A successful handshake alone cannot yield an application channel.
pub struct Confirmation(Channel, Instant);
impl Confirmation {
    /// Verify peer confirmation on this D2D channel and recheck current
    /// authority at acceptance. This consumes the pending grant exactly once.
    pub fn accept(mut self, peer: &[u8], consume: impl FnOnce(&[u8]) -> bool) -> Result<Channel, Rejected> {
        if self.0.open(peer)? != b"HuGR-Fabric/link/1/confirm"
            || Instant::now() >= self.1
            || !consume(&self.0.binding)
            || Instant::now() >= self.1
        {
            return Err(Rejected);
        }
        Ok(self.0)
    }
}

/// A bounded connection with no API for copying or persisting secret state.
pub struct Channel {
    context: Option<D2DConnectionContextV1>,
    binding: Vec<u8>,
}

impl Channel {
    /// Seal one complete message. Errors permanently discard the context.
    pub fn seal(&mut self, message: &[u8]) -> Result<Vec<u8>, Rejected> {
        let mut context = self.context.take().ok_or(Rejected)?;
        if message.len() > MAX_PLAINTEXT || context.encode_seq_num() >= i32::MAX - 1 {
            return Err(Rejected);
        }
        let wire =
            checked(|| Ok(context.encode_message_to_peer::<RustCrypto>(message, Some(self.binding.as_slice()))))?;
        if wire.len() > MAX_ENVELOPE {
            return Err(Rejected);
        }
        self.context = Some(context);
        Ok(wire)
    }

    /// An invalid, duplicate or out-of-order message terminates this connection.
    pub fn open(&mut self, wire: &[u8]) -> Result<Vec<u8>, Rejected> {
        let mut context = self.context.take().ok_or(Rejected)?;
        if wire.len() > MAX_ENVELOPE || context.decode_seq_num() >= i32::MAX - 1 {
            return Err(Rejected);
        }
        let plain = checked(|| {
            context
                .decode_message_from_peer::<RustCrypto>(wire, Some(self.binding.as_slice()))
                .map_err(|_| Rejected)
        })?;
        if plain.len() > MAX_PLAINTEXT {
            return Err(Rejected);
        }
        self.context = Some(context);
        Ok(plain)
    }
}

#[cfg(test)]
mod tests;
