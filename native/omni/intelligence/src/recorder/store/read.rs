//! One forward validation pass. Only frame locations, hashes and a fixed summary survive.
use super::*;
use crate::read::trace::{Detail, Event};
use std::{
    io::{Seek, SeekFrom},
    time::Instant,
};

#[derive(Clone, Copy)]
pub(in crate::recorder) struct Position {
    pub first: u64,
    pub last: u64,
    pub gap: bool,
    offset: u64,
    prior: Hash,
    digest: Hash,
}
pub(in crate::recorder) struct Index {
    pub lanes: [Vec<Position>; 4],
    pub summary: Summary,
    pub validation: Validation,
}
struct Frame {
    position: Position,
    data: Vec<u8>,
}
fn frame(file: &mut File, prior: Hash, offset: u64) -> Result<Frame> {
    let mut h = [0; HEADER];
    file.read_exact(&mut h)?;
    let first = u64::from_le_bytes(h[..8].try_into().map_err(|_| Error::Invalid)?);
    let last = u64::from_le_bytes(h[8..16].try_into().map_err(|_| Error::Invalid)?);
    let n = u32::from_le_bytes(h[16..20].try_into().map_err(|_| Error::Invalid)?) as usize;
    if h[20] > 1 || n == 0 || n > BATCH || last < first {
        return Err(Error::Invalid);
    }
    let mut data = vec![0; n];
    file.read_exact(&mut data)?;
    let mut digest = [0; 32];
    file.read_exact(&mut digest)?;
    if digest != hash(&[&prior, &h, &data]) {
        return Err(Error::Invalid);
    }
    Ok(Frame {
        position: Position {
            first,
            last,
            offset,
            gap: h[20] != 0,
            prior,
            digest,
        },
        data,
    })
}
pub(in crate::recorder) fn events(data: &[u8]) -> Result<Vec<Event>> {
    let mut events = vec![];
    for line in data.split_inclusive(|b| *b == b'\n') {
        if events.len() >= 2048 || line.len() > 4096 || line.last() != Some(&b'\n') {
            return Err(Error::Invalid);
        }
        events.push(serde_json::from_slice(line)?);
    }
    Ok(events)
}
fn small(r: &Recording, name: &str, seed: Option<Hash>) -> Result<Vec<u8>> {
    let mut bytes = Vec::new();
    File::open(r.directory().join(name))?
        .take(16385)
        .read_to_end(&mut bytes)?;
    if bytes.len() < 32 || bytes.len() > 16384 {
        return Err(Error::Invalid);
    }
    let data = bytes.len() - 32;
    let digest = match seed {
        Some(s) => hash(&[&s, &bytes[..data]]),
        None => root(r)?,
    };
    if digest != bytes[data..] {
        return Err(Error::Invalid);
    }
    bytes.truncate(data);
    Ok(bytes)
}
fn facts(summary: &mut Summary, f: &Frame, p: &Policy) -> Result<()> {
    let events = events(&f.data)?;
    if events.first().map(|e| e.seq) != Some(f.position.first) || events.last().map(|e| e.seq) != Some(f.position.last)
    {
        return Err(Error::Invalid);
    }
    let mut next = summary.clone();
    for e in events {
        let from = next.last.map_or_else(|| p.first.unwrap_or(e.seq), |seq| seq + 1);
        if e.seq < from || e.seq >= 1 << 53 || (e.seq == 1) != matches!(e.detail, Detail::Started) {
            return Err(Error::Invalid);
        }
        next.first.get_or_insert(e.seq);
        next.last = Some(e.seq);
        next.missing += e.seq - from;
        match &e.detail {
            Detail::RootExited(_) if next.root.is_none() && next.cleanup.is_none() => next.root = Some(e),
            Detail::TreeStopped if next.cleanup.is_none() => next.cleanup = Some(e),
            Detail::Artifact(_) => {
                next.references += 1;
                if next.first_reference.is_none() {
                    next.first_reference = Some(e)
                }
            }
            Detail::Started | Detail::Sample(_) => {}
            _ => return Err(Error::Invalid),
        }
    }
    *summary = next;
    Ok(())
}
impl Index {
    pub fn read(&self, r: &Recording, i: usize, j: usize) -> Result<Vec<u8>> {
        let pos = self.lanes[i].get(j).ok_or(Error::Missing)?;
        let mut file = File::open(r.directory().join(FILES[i]))?;
        file.seek(SeekFrom::Start(pos.offset))?;
        let f = frame(&mut file, pos.prior, pos.offset)?;
        if pos.digest != f.position.digest {
            return Err(Error::Invalid);
        }
        Ok(f.data)
    }
    fn lane(&mut self, r: &Recording, i: usize, tip: &mut Hash) -> Result<()> {
        let dir = r.directory();
        let mut file = match File::open(dir.join(FILES[i])) {
            Ok(f) => f,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(_) => return Err(Error::Storage),
        };
        let size = file.metadata()?.len();
        let mut index = (i == 0).then(|| File::open(dir.join("index")).ok()).flatten();
        let g = r.policy().outputs.iter().find(|g| lane(g.channel) == i);
        let mut prev = g.and_then(|g| g.start).unwrap_or(0);
        let mut offset = 0;
        let mut bytes = 0;
        while offset < size {
            if self.lanes[i].len() == MAX_FRAMES {
                return Err(Error::Limit);
            }
            let f = frame(&mut file, *tip, offset)?;
            let mut pos = f.position;
            let n = f.data.len();
            bytes += n;
            if i == 0 {
                if pos.gap || bytes > EVENT_BYTES {
                    return Err(Error::Limit);
                }
                facts(&mut self.summary, &f, r.policy())?;
                let tick = Instant::now();
                let mut h = [0; HEADER];
                if !index
                    .as_mut()
                    .is_some_and(|f| f.read_exact(&mut h).is_ok() && h == header(pos.first, pos.last, n, false))
                {
                    self.validation.rebuilt = true;
                }
                self.validation.index_ns += tick.elapsed().as_nanos();
            } else if pos.first < prev || pos.last - pos.first != n as u64 || bytes > 2 * g.ok_or(Error::Invalid)?.edge
            {
                return Err(Error::Invalid);
            }
            let tick = Instant::now();
            pos.gap |= i != 0 && pos.first != prev;
            *tip = pos.digest;
            prev = pos.last;
            self.lanes[i].push(pos);
            self.validation.index_ns += tick.elapsed().as_nanos();
            offset += (n + OVERHEAD) as u64;
            self.validation.frames += 1;
        }
        if index.is_some_and(|mut f| f.read(&mut [0]).ok() != Some(0)) {
            self.validation.rebuilt = true;
        }
        Ok(())
    }
}
pub(super) fn metadata(r: &Recording) -> Result<()> {
    let bytes = small(r, "meta", None)?;
    if bytes != serde_json::to_vec(r.policy())? {
        return Err(Error::Invalid);
    }
    Ok(())
}
pub(in crate::recorder) fn scan(r: &Recording) -> Result<Index> {
    let start = Instant::now();
    metadata(r)?;
    let p = r.policy();
    let seed = root(r)?;
    let mut tips = seeds(seed);
    let mut idx = Index {
        summary: Summary::default(),
        lanes: Default::default(),
        validation: Validation::default(),
    };
    for (i, tip) in tips.iter_mut().enumerate() {
        if i != 0 && !p.outputs.iter().any(|g| lane(g.channel) == i) {
            continue;
        }
        if idx.lane(r, i, tip).is_err() {
            idx.validation.damaged[i] = true;
        }
    }
    if !idx.validation.damaged.contains(&true)
        && let Ok(raw) = small(r, "seal", Some(seed))
        && let Ok(seal) = serde_json::from_slice::<Seal>(&raw)
        && seal.tips == tips
        && seal.finish.events != End::Unknown
        && seal.finish.outputs.len() == p.outputs.len()
        && seal
            .finish
            .outputs
            .iter()
            .zip(&p.outputs)
            .all(|(a, b)| a.channel == b.channel && a.end != End::Unknown)
    {
        let s = &mut idx.summary;
        s.events = Some(seal.finish.events);
        s.outputs = seal.finish.outputs;
        s.result = seal.finish.result;
    }
    idx.validation.elapsed_ns = start.elapsed().as_nanos();
    Ok(idx)
}
