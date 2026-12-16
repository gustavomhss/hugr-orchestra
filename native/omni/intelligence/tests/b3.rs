//! Controlled producer window and real private files. No supervisor or second drain.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
use fabric_intelligence::{
    Access,
    read::{
        inspect::Selection,
        trace::{Detail, Event, Trace},
    },
    recorder::*,
    source::{
        Attempt, Block,
        Channel::*,
        End::{self, *},
    },
};
use std::{
    cell::Cell,
    fs,
    path::PathBuf,
    sync::atomic::{AtomicUsize, Ordering},
    time::Instant,
};

#[path = "b3/buffer/mod.rs"]
mod buffer;
#[path = "b3/capture/mod.rs"]
mod capture;
#[path = "b3/cost.rs"]
mod cost;
#[path = "b3/journey/mod.rs"]
mod journey;
#[path = "b3/store/mod.rs"]
mod store;

const M: usize = 1024 * 1024;
const LIMIT: Usage = Usage {
    memory: 32 * M,
    disk: 64 * M,
    io: 2,
};
const WIN: &[u8] = include_bytes!("../../contracts/fixtures/windows-failure.json");
struct Dir(PathBuf);
impl Dir {
    fn new() -> Self {
        static N: AtomicUsize = AtomicUsize::new(0);
        let p = std::env::temp_dir().join(format!(
            "fabric-b3-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&p).unwrap();
        Self(p)
    }
}
impl Drop for Dir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
struct Reader {
    now: Cell<u64>,
    access: Cell<Access>,
}
impl Reader {
    fn new() -> Self {
        Self {
            now: Cell::new(1),
            access: Cell::new(Access::Allowed),
        }
    }
}
impl Authority for Reader {
    fn now(&self) -> u64 {
        self.now.get()
    }
    fn check(&self, _: &Key, _: Part) -> Access {
        self.access.get()
    }
}
fn policy(copy: &str, edge: usize) -> Policy {
    let t = trace();
    let key = Key {
        attempt: Attempt::from_trace("local", t.execution()),
        copy: copy.into(),
    };
    let mut p = Policy::events(key, t.execution().clone(), 1000000);
    p.request = Some("coupon".into());
    p.mission = Some("checkout".into());
    if edge > 0 {
        p.outputs.push(Output {
            channel: Stdout,
            edge,
            start: Some(0),
            dropped: Some(0),
        })
    }
    p
}
fn trace() -> Trace {
    Trace::read(WIN, 65536).unwrap()
}
fn setup(dir: &Dir, p: Policy) -> (Recording, Capture, Writer) {
    Budget::new(LIMIT)
        .start(dir.0.join(&p.key.copy), Some(p), 0)
        .unwrap()
        .unwrap()
}
fn block<'a>(r: &'a Recording, id: u64, start: u64, data: &'a [u8], end: End) -> Block<'a> {
    Block {
        attempt: &r.policy().key.attempt,
        channel: Stdout,
        id,
        start,
        data,
        end,
        lost_before: Some(0),
        dropped: Some(0),
    }
}
fn send(r: &Recording, c: &mut Capture, events: &[Event]) {
    for e in events {
        c.event(&r.policy().key.attempt, e, 0).unwrap()
    }
}
fn finish(w: &mut Writer) {
    for _ in 0..4096 {
        match w.step(500).unwrap() {
            Step::Sealed => return,
            Step::Idle => panic!("missing source end"),
            _ => {}
        }
    }
    panic!("writer did not close")
}
fn history(r: &Recording) -> History {
    r.open(&r.policy().key, &Reader::new()).unwrap()
}
fn fragments(h: &History) -> Vec<(u64, Vec<u8>)> {
    let mut out = vec![];
    let mut pos = 0;
    while let Some(next) = h
        .fragment(&Reader::new(), Stdout, pos, |start, _, b| out.push((start, b.to_vec())))
        .unwrap()
    {
        pos = next;
    }
    out
}
fn sample(seq: u64) -> Event {
    Event {
        seq,
        ..trace().events()[1].clone()
    }
}

#[path = "b5/pressure/mod.rs"]
mod pressure;
