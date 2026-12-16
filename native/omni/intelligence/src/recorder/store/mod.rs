//! Private v1 files. One hash chain per stream, rooted in the exact policy.
//! Index bytes are disposable. A final seal binds the tips of all enabled streams.
mod read;
use super::{capture::Shared, *};
pub(super) use read::{Index, events, scan};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{Read, Seek, SeekFrom, Write},
};

type Hash = [u8; 32];
const FILES: [&str; 4] = ["events", "stdout", "stderr", "pty"];
const HEADER: usize = 21;
const OVERHEAD: usize = HEADER + 32;

pub(super) fn lane(channel: Channel) -> usize {
    match channel {
        Channel::Stdout => 1,
        Channel::Stderr => 2,
        Channel::Pty => 3,
    }
}
fn hash(parts: &[&[u8]]) -> Hash {
    let mut sha = Sha256::new();
    for part in parts {
        sha.update(part);
    }
    sha.finalize().into()
}
fn root(r: &Recording) -> Result<Hash> {
    Ok(hash(&[b"fabric-recorder-1", &serde_json::to_vec(r.policy())?]))
}
fn seeds(root: Hash) -> [Hash; 4] {
    std::array::from_fn(|i| hash(&[&root, &[i as u8]]))
}
fn header(first: u64, last: u64, n: usize, gap: bool) -> [u8; HEADER] {
    let mut bytes = [0; HEADER];
    bytes[..8].copy_from_slice(&first.to_le_bytes());
    bytes[8..16].copy_from_slice(&last.to_le_bytes());
    bytes[20] = u8::from(gap);
    bytes[16..20].copy_from_slice(&(n as u32).to_le_bytes());
    bytes
}
#[derive(Serialize, Deserialize)]
struct Seal {
    tips: [Hash; 4],
    finish: Finish,
}
pub(super) enum Batch {
    Data(usize, u64, u64, bool, Vec<u8>),
    Final(Finish),
}
/// A successful write receipt is returned only after synchronization.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    /// No stream is due.
    Idle,
    /// Metadata committed.
    Opened,
    /// One synchronized batch. Lane zero denotes events, other lanes contain output.
    Confirmed {
        /// Output channel or events.
        channel: Option<Channel>,
        /// Last event sequence or exclusive delivered offset.
        through: u64,
        /// Bytes in the frame including its header and checksum.
        bytes: usize,
    },
    /// A final coverage record was synchronized, possibly declaring interruptions.
    Sealed,
}
/// One logical writer. Drive at most once per scheduling turn on an I/O worker.
/// Call within 100 ms of the oldest pending input even when no new messages arrive.
pub struct Writer {
    shared: Arc<Shared>,
    tips: Option<[Hash; 4]>,
    counts: [usize; 4],
    turn: usize,
    stopped: bool,
    #[cfg(test)]
    fault: Option<Fault>,
}
impl Writer {
    pub(super) fn new(shared: Arc<Shared>) -> Self {
        Self {
            shared,
            tips: None,
            counts: [0; 4],
            turn: 0,
            stopped: false,
            #[cfg(test)]
            fault: None,
        }
    }
    /// Take a single I/O slot. A busy pool can be retried. Storage failure stops only this copy.
    pub fn step(&mut self, now: u64) -> Result<Step> {
        if self.stopped {
            return Err(Error::Stopped);
        }
        let _slot = self.shared.recording.0.budget.worker()?;
        let result = self.advance(now);
        if result.is_err() || result == Ok(Step::Sealed) {
            self.stopped = true;
            self.shared.stop();
        }
        result
    }
    fn advance(&mut self, now: u64) -> Result<Step> {
        let r = &self.shared.recording;
        self.shared.authorized(0)?;
        if now >= r.policy().expires {
            return Err(Error::Expired);
        }
        let dir = r.directory();
        let Some(tips) = self.tips.as_mut() else {
            let seed = root(r)?;
            fs::create_dir(dir)?;
            let mut file = File::create_new(dir.join("meta"))?;
            file.write_all(&serde_json::to_vec(r.policy())?)?;
            file.write_all(&seed)?;
            file.sync_all()?;
            self.tips = Some(seeds(seed));
            return Ok(Step::Opened);
        };
        match self.shared.next(now, &mut self.turn)? {
            None => Ok(Step::Idle),
            Some(Batch::Data(i, first, last, gap, data)) => {
                if self.counts[i] >= MAX_FRAMES {
                    return Err(Error::Limit);
                }
                let h = header(first, last, data.len(), gap);
                let digest = hash(&[&tips[i], &h, &data]);
                // One writer owns the stream. Append-only access cannot roll a failed sync
                // back on Windows. Save the committed boundary before issuing any writes.
                let mut file = File::options()
                    .create(true)
                    .truncate(false)
                    .write(true)
                    .open(dir.join(FILES[i]))?;
                let prior = file.seek(SeekFrom::End(0))?;
                if !self.shared.authorized(i)? {
                    self.shared.done()?;
                    return Ok(Step::Idle);
                }
                file.write_all(&h)?;
                file.write_all(&data)?;
                #[cfg(test)]
                if let Some(hook) = &mut self.fault {
                    hook(false)?;
                }
                file.write_all(&digest)?;
                #[cfg(test)]
                let sync = self
                    .fault
                    .as_mut()
                    .map_or(Ok(()), |hook| hook(true))
                    .and_then(|()| file.sync_all());
                #[cfg(not(test))]
                let sync = file.sync_all();
                if sync.is_err() {
                    file.set_len(prior)?;
                    file.sync_all()?;
                    return Err(Error::Storage);
                }
                self.shared.done()?;
                tips[i] = digest;
                self.counts[i] += 1;
                if i == 0 {
                    // A lost or partial hint never invalidates the confirmed event stream.
                    let _ = File::options()
                        .create(true)
                        .append(true)
                        .open(dir.join("index"))
                        .and_then(|mut f| f.write_all(&h));
                }
                Ok(Step::Confirmed {
                    channel: i.checked_sub(1).map(|k| CHANNELS[k]),
                    through: last,
                    bytes: data.len() + OVERHEAD,
                })
            }
            Some(Batch::Final(finish)) => {
                let bytes = serde_json::to_vec(&Seal { tips: *tips, finish })?;
                let mut seal = File::create_new(dir.join("seal"))?;
                seal.write_all(&bytes)?;
                seal.write_all(&hash(&[&root(r)?, &bytes]))?;
                if seal.sync_all().is_err() {
                    seal.set_len(0)?;
                    seal.sync_all()?;
                    return Err(Error::Storage);
                }
                Ok(Step::Sealed)
            }
        }
    }
}
impl Drop for Writer {
    fn drop(&mut self) {
        self.shared.stop()
    }
}

impl Recording {
    /// Remove only recognized private files in the reserved directory, metadata last.
    /// Retry pending cleanup with the same trusted catalog entry. Never follows artifact IDs.
    pub fn expire(&self, now: u64) -> Result<()> {
        if now < self.policy().expires {
            return Err(Error::Denied);
        }
        let _slot = self.0.budget.worker()?;
        let dir = self.directory();
        if !dir.try_exists()? {
            return Ok(());
        }
        if !dir.join("meta").try_exists()? {
            return fs::remove_dir(dir).map_err(|_| Error::CleanupPending);
        }
        read::metadata(self).map_err(|_| Error::CleanupPending)?;
        let mut paths = FILES.to_vec();
        paths.extend(["index", "seal", "meta"]);
        for name in paths {
            if let Err(e) = fs::remove_file(dir.join(name))
                && e.kind() != std::io::ErrorKind::NotFound
            {
                return Err(Error::CleanupPending);
            }
        }
        match fs::remove_dir(dir) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            _ => Err(Error::CleanupPending),
        }
    }
}

#[cfg(test)]
type Fault = Box<dyn FnMut(bool) -> std::io::Result<()> + Send>;
#[cfg(test)]
#[path = "../../../tests/b3/store/faults.rs"]
mod faults;
