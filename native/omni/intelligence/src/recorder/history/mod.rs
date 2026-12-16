//! Stateless bounded lookups. The caller supplies current authorization per participant.
use super::*;
use crate::{
    Access,
    read::{
        inspect::{Evidence, Reference, Selection, View, inspect},
        trace::Event,
    },
};
use store::{Index, lane};

/// Data and action requested by this reader. The host must bind its participant.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Part {
    /// Authorized links, root, tree and event references.
    Events,
    /// Output from this channel.
    Text(Channel),
    /// Original artifact identified by the exact producer event.
    Artifact(u64),
}
/// Policy of one authenticated participant. Never stored in an Inspector reference.
pub trait Authority {
    /// Current trusted time, independent of request expiry.
    fn now(&self) -> u64;
    /// Recheck the exact recording, participant and action. Missing local proof requires reconnection.
    fn check(&self, key: &Key, part: Part) -> Access;
}
fn allow(r: &Recording, a: &impl Authority, part: Part) -> Result<()> {
    let p = r.policy();
    if a.now() >= p.expires {
        return Err(Error::Expired);
    }
    match a.check(&p.key, part) {
        Access::Allowed => Ok(()),
        Access::Reconnect => Err(Error::Reconnect),
        Access::Denied => Err(Error::Denied),
    }
}
/// Fixed-size synopsis of confirmed facts. No bytes are opened from external files.
#[derive(Debug, Default, Clone)]
pub struct Summary {
    /// First confirmed event. None means metadata only.
    pub first: Option<u64>,
    /// Last confirmed event.
    pub last: Option<u64>,
    /// Sequence holes in known coverage.
    pub missing: u64,
    /// Original root outcome.
    pub root: Option<Event>,
    /// Independent tree confirmation.
    pub cleanup: Option<Event>,
    /// Earliest confirmed file reference.
    pub first_reference: Option<Event>,
    /// Count of references. Read further details by sequence.
    pub references: usize,
    /// Original request result when confirmed.
    pub result: Option<String>,
    /// None means the final seal was absent or invalid.
    pub events: Option<End>,
    /// Coverage from a verified final seal only.
    pub outputs: Vec<Coverage>,
}
impl Summary {
    /// All sources explicitly drained. Inspect coverage separately for cuts, losses and late joins.
    pub fn drained(&self) -> bool {
        self.events == Some(End::Complete) && self.outputs.iter().all(|o| o.end == End::Complete)
    }
}
/// Cost of the initial validation pass, shared by all readers.
#[derive(Debug, Default, Clone, Copy)]
pub struct Validation {
    /// Number of intact frames.
    pub frames: usize,
    /// Total nanoseconds including index work.
    pub elapsed_ns: u128,
    /// Index checking and construction within the pass.
    pub index_ns: u128,
    /// At least one event location required reconstruction.
    pub rebuilt: bool,
    /// First bad frame stopped that stream. Order is events, stdout, stderr, PTY.
    pub damaged: [bool; 4],
}
/// One validated copy. Keep this index shared. Selections belong to callers.
pub struct History {
    recording: Recording,
    index: Index,
    _memory: Permit,
}
impl Recording {
    /// Validate a selected copy on a worker. The caller must disambiguate copies by key.
    pub fn open(&self, key: &Key, a: &impl Authority) -> Result<History> {
        if key != &self.policy().key {
            return Err(Error::Invalid);
        }
        allow(self, a, Part::Events)?;
        let _slot = self.0.budget.worker()?;
        let memory = self
            .0
            .budget
            .memory((1 + self.policy().outputs.len()) * MAX_FRAMES * 128 + 16 * BATCH)?;
        let index = store::scan(self)?;
        allow(self, a, Part::Events)?;
        Ok(History {
            recording: self.clone(),
            index,
            _memory: memory,
        })
    }
}
impl History {
    /// Read no output or external files.
    pub fn summary(&self, a: &impl Authority) -> Result<(&Policy, &Summary, Validation)> {
        allow(&self.recording, a, Part::Events)?;
        Ok((self.recording.policy(), &self.index.summary, self.index.validation))
    }
    /// Use the same inclusive Inspector selection for up to two frames, including a hole
    /// between frames. Context within the view is local to those frames. See summary for the root.
    /// Returns the number of frames read.
    pub fn select(&self, a: &impl Authority, s: &Selection, deliver: impl FnOnce(View<'_>)) -> Result<usize> {
        let r = &self.recording;
        let (p, summary, _) = self.summary(a)?;
        let lower = p.first.or(summary.first).ok_or(Error::Missing)?;
        if s.stream_id != p.key.copy
            || s.from_seq < lower
            || s.from_seq > s.last()
            || s.last() > summary.last.ok_or(Error::Missing)?
        {
            return Err(Error::Missing);
        }
        let _slot = r.0.budget.worker()?;
        let _memory = r.0.budget.memory(24 * BATCH)?;
        let idx = &self.index.lanes[0];
        let start = idx.partition_point(|f| f.last < s.from_seq);
        let end = idx.partition_point(|f| f.last < s.last());
        if end > start + 1 {
            return Err(Error::Limit);
        }
        let mut events = vec![];
        for j in start..=end {
            events.extend(store::events(&self.index.read(r, 0, j)?)?);
        }
        let key = &p.key.attempt;
        let from = start.checked_sub(1).map_or(lower, |i| idx[i].last + 1);
        let evidence =
            Evidence::window(&key.origin, &p.key.copy, &p.execution, &events, from).map_err(|_| Error::Invalid)?;
        let mut reference = Reference::whole(&key.origin, &key.target, &key.execution);
        reference.session_id = Some(key.session.clone());
        reference.selection = Some(s.clone());
        let view = inspect(&[evidence], &reference, |_| Access::Allowed).map_err(|_| Error::Invalid)?;
        allow(r, a, Part::Events)?;
        deliver(view);
        Ok(end - start + 1)
    }
    /// Read one bounded, contiguous raw fragment by ordinal. The second callback parameter flags a gap before this fragment. Reset decoders at every
    /// discontinuity. No terminal actions are performed. None means no further confirmed data.
    pub fn fragment(
        &self,
        a: &impl Authority,
        c: Channel,
        ordinal: usize,
        deliver: impl FnOnce(u64, bool, &[u8]),
    ) -> Result<Option<usize>> {
        let r = &self.recording;
        allow(r, a, Part::Text(c))?;
        if !r.policy().outputs.iter().any(|g| g.channel == c) {
            return Err(Error::Denied);
        }
        let Some(pos) = self.index.lanes[lane(c)].get(ordinal) else {
            return Ok(None);
        };
        let _slot = r.0.budget.worker()?;
        let _memory = r.0.budget.memory(BATCH)?;
        let bytes = self.index.read(r, lane(c), ordinal)?;
        allow(r, a, Part::Text(c))?;
        deliver(pos.first, pos.gap, &bytes);
        Ok(Some(ordinal + 1))
    }
    /// Recheck copy and version access from B1's delivery callback, including between blocks.
    pub fn artifact_access(&self, a: &impl Authority, seq: u64) -> Access {
        match allow(&self.recording, a, Part::Events).and_then(|_| allow(&self.recording, a, Part::Artifact(seq))) {
            Ok(()) => Access::Allowed,
            Err(Error::Reconnect) => Access::Reconnect,
            Err(_) => Access::Denied,
        }
    }
}
