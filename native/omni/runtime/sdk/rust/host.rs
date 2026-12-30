//! One host-issued VINC1 observation per supervised child.
//!
//! The trusted host selects the executable and grants its private stdin and
//! stdout a single request scope. The arguments only check that association.
//! Never use terminal input, a named path or untrusted redirected stdio as
//! proof of host identity. Only stderr is available for diagnostics.
use crate::Client;
use std::io::{self, Read, Write};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};
use std::task::{Poll, Waker};

/// Custody of the original capacity debit, independent of process outcome.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Debit {
    /// Cleanup has not been proved.
    Outstanding,
    /// The owner confirmed no launch.
    Prevented,
    /// The owner confirmed the tree stopped.
    Cleaned,
}

/// Aggregate decision, never inferred from one root exit.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    /// There is insufficient evidence to decide.
    Unknown,
    /// All required execution evidence succeeded.
    Success,
    /// At least one stage failed.
    Failure,
    /// Cancellation won the race.
    Cancelled,
    /// The total deadline expired.
    Timeout,
    /// Capture exceeded a configured bound.
    OutputLimit,
}

/// Facts reported by the host for the original request.
#[derive(Debug)]
pub struct Observation {
    /// Monotone obligation identifier in this origin.
    pub obligation: u64,
    /// Generation at admission, even after recovery.
    pub owner: u64,
    /// Capacity status.
    pub debit: Debit,
    /// None denotes an unknown start.
    pub started: Option<bool>,
    /// The current owner observed live custody.
    pub live: bool,
    /// Native root code if present.
    pub code: Option<u32>,
    /// Aggregate outcome.
    pub outcome: Outcome,
}

impl Client {
    /// Observe one host-selected request over private inherited stdio.
    /// The host must supervise this process and enforce a deadline. A lost
    /// response requires a fresh grant for the same key. No job is replayed.
    pub async fn observe_host(&self, origin: &str, key: &str, generation: u64) -> io::Result<Option<Observation>> {
        exchange(origin, key, generation, 1, observe).await
    }

    /// Ask the host to stop its selected request. Acknowledgment is not
    /// proof of cleanup. A read-only grant cannot authorize a stop.
    pub async fn stop_host(&self, origin: &str, key: &str, generation: u64) -> io::Result<bool> {
        exchange(origin, key, generation, 2, |reader| match one(reader)? {
            0 => Ok(false),
            1 => Ok(true),
            _ => Err(invalid()),
        })
        .await
    }
}

fn invalid() -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, "Invalid Fabric host association or reply")
}

fn one(reader: &mut dyn Read) -> io::Result<u8> {
    let mut b = [0u8];
    reader.read_exact(&mut b)?;
    Ok(b[0])
}

fn observe(reader: &mut dyn Read) -> io::Result<Option<Observation>> {
    let debit = match one(reader)? {
        0 => return Ok(None),
        1 => Debit::Outstanding,
        2 => Debit::Prevented,
        3 => Debit::Cleaned,
        _ => return Err(invalid()),
    };
    let mut read_id = || {
        let mut bytes = [0u8; 8];
        reader.read_exact(&mut bytes)?;
        let id = u64::from_be_bytes(bytes);
        (id != 0).then_some(id).ok_or_else(invalid)
    };
    let obligation = read_id()?;
    let owner = read_id()?;
    let flags = one(reader)?;
    if flags >= 32 || flags & 3 == 1 || flags & 12 == 12 {
        return Err(invalid());
    }
    let mut exit = [0u8; 4];
    reader.read_exact(&mut exit)?;
    let decision = one(reader)?;
    let live = decision & 8 != 0;
    if decision >= 16 || live && (flags & 1 == 0 || debit != Debit::Outstanding) {
        return Err(invalid());
    }
    let outcome = match decision & 7 {
        0 => Outcome::Unknown,
        1 => Outcome::Success,
        2 => Outcome::Failure,
        3 => Outcome::Cancelled,
        4 => Outcome::Timeout,
        5 => Outcome::OutputLimit,
        _ => return Err(invalid()),
    };
    if (flags & 4 != 0) != (outcome == Outcome::Cancelled) || (flags & 8 != 0) != (outcome == Outcome::Timeout) {
        return Err(invalid());
    }
    Ok(Some(Observation {
        obligation,
        owner,
        debit,
        started: (flags & 2 != 0).then_some(flags & 1 != 0),
        live,
        code: (flags & 16 != 0).then_some(u32::from_be_bytes(exit)),
        outcome,
    }))
}

async fn exchange<T: Send + 'static>(
    origin: &str,
    key: &str,
    generation: u64,
    op: u8,
    receive: fn(&mut dyn Read) -> io::Result<T>,
) -> io::Result<T> {
    let mut hello = Vec::from(b"HuGR-Fabric/2".as_slice());
    for field in [origin, key] {
        let len = u16::try_from(field.len()).map_err(|_| invalid())?;
        if len == 0 || generation == 0 {
            return Err(invalid());
        }
        hello.extend(len.to_be_bytes());
        hello.extend(field.as_bytes());
    }
    hello.extend(generation.to_be_bytes());
    hello.push(0);
    // A partial exchange poisons this one-shot channel. Never attach a second
    // observer to leftover bytes or submit another operation automatically.
    static USED: AtomicBool = AtomicBool::new(false);
    if USED.swap(true, Ordering::AcqRel) {
        return Err(io::Error::new(
            io::ErrorKind::AlreadyExists,
            "Host channel already used",
        ));
    }
    let delivery = Arc::new(Mutex::new((None, None::<Waker>)));
    let pending = delivery.clone();
    std::thread::Builder::new()
        .name("fabric-host-link".into())
        .spawn(move || {
            let result = transact(hello, op, receive);
            let wake = {
                let mut slot = pending.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
                slot.0 = Some(result);
                slot.1.take()
            };
            if let Some(waker) = wake {
                waker.wake();
            }
        })?;
    std::future::poll_fn(|cx| {
        let next = cx.waker().clone();
        let mut slot = delivery.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(reply) = slot.0.take() {
            return Poll::Ready(reply);
        }
        let previous = slot.1.replace(next);
        drop(slot);
        drop(previous);
        Poll::Pending
    })
    .await
}

fn transact<T>(hello: Vec<u8>, op: u8, receive: fn(&mut dyn Read) -> io::Result<T>) -> io::Result<T> {
    use std::io::IsTerminal;
    if io::stdin().is_terminal() || io::stdout().is_terminal() {
        return Err(invalid());
    }
    let mut input = io::stdin().lock();
    let mut output = io::stdout().lock();
    let len = (hello.len() as u32).to_be_bytes();
    output.write_all(&len)?;
    output.write_all(&hello)?;
    output.flush()?;
    let mut header = [0u8; 4];
    input.read_exact(&mut header)?;
    if header != len {
        return Err(invalid());
    }
    let mut answer = vec![0; hello.len()];
    input.read_exact(&mut answer)?;
    if answer != hello {
        return Err(invalid());
    }
    output.write_all(&[op])?;
    output.flush()?;
    let result = receive(&mut input)?;
    output.write_all(&[0])?;
    output.flush()?;
    Ok(result)
}
