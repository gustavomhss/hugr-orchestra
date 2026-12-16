use super::*;
use fabric_intelligence::{
    live::{Error, readers::*},
    read::{
        inspect::{Evidence, Selection},
        trace::Trace,
    },
};
use std::sync::{
    Arc,
    atomic::{AtomicUsize, Ordering},
};
use std::task::Wake;

fn block<'a>(a: &'a Attempt, id: u64, start: u64, data: &'a [u8]) -> Block<'a> {
    Block {
        attempt: a,
        channel: Channel::Stdout,
        id,
        start,
        data,
        lost_before: Some(0),
        dropped: Some(0),
        end: End::Unknown,
    }
}

#[test]
fn slow_reader_loses_only_evicted_bytes() {
    let a = attempt("81");
    let mut pool = Readers::new(a.clone(), Channel::Stdout, 2, 65536).unwrap();
    let fast = pool.join(G).unwrap();
    let slow = pool.join(G).unwrap();
    let data = vec![7; 65536];
    for i in 0..32 {
        let b = block(&a, i + 1, i * 65536, &data);
        for id in [fast, slow] {
            if id == slow && i >= 4 {
                continue;
            }
            assert!(pool.queue(id, G, &b).unwrap());
            let p = pool.pending(id, G).unwrap().unwrap();
            assert_eq!(p.bytes, data);
            assert_eq!((p.lag, p.lost), (0, Some(0)));
            let receipt = p.receipt;
            pool.ack(id, G, receipt).unwrap();
        }
    }
    let b = block(&a, 17, 1024 * 1024, &data);
    pool.queue(slow, G, &b).unwrap();
    let p = pool.pending(slow, G).unwrap().unwrap();
    assert_eq!((p.lag, p.lost), (768 * 1024, Some(0)));
    assert_eq!(pool.usage(), (131072, 65536));
    assert!(matches!(pool.pending(slow, NO), Err(Error::Denied)));
    assert_eq!(pool.usage(), (65536, 0));
    pool.leave(fast);
    assert_eq!(pool.usage(), (0, 0));
}

#[test]
fn pending_is_not_consumed_and_final_loss_is_counted_once() {
    let a = attempt("81");
    let mut pool = Readers::new(a.clone(), Channel::Stdout, 1, 64).unwrap();
    let id = pool.join(G).unwrap();
    let first = block(&a, 1, 0, b"REA");
    pool.queue(id, G, &first).unwrap();
    let stale = pool.pending(id, G).unwrap().unwrap().receipt;
    pool.disconnect(id);
    assert!(pool.queue(id, G, &first).unwrap());
    assert_eq!(pool.ack(id, G, stale), Err(Error::Stale));
    let mut lines = Lines::default();
    let mut out = vec![];
    let p = pool.pending(id, G).unwrap().unwrap();
    assert_eq!(p.bytes, b"REA");
    lines.push(p, |s| out.push(s.to_owned()));
    let receipt = p.receipt;
    pool.ack(id, G, receipt).unwrap();
    let gap = Block {
        lost_before: Some(64),
        dropped: Some(64),
        ..block(&a, 2, 3, b"DY\n")
    };
    pool.queue(id, G, &gap).unwrap();
    let p = pool.pending(id, G).unwrap().unwrap();
    lines.push(p, |s| out.push(s.to_owned()));
    assert_eq!(out, ["DY"]);
    assert_eq!(p.lost, Some(64));
    let receipt = p.receipt;
    pool.ack(id, G, receipt).unwrap();
    pool.leave(id);
    let id = pool.join(G).unwrap();
    let last = Block {
        lost_before: Some(64),
        dropped: Some(64),
        end: End::Complete,
        ..block(&a, 1, 0, b"")
    };
    pool.queue(id, G, &last).unwrap();
    let p = pool.pending(id, G).unwrap().unwrap();
    assert_eq!((p.end, p.lost, p.bytes.len()), (End::Complete, Some(64), 0));
    let receipt = p.receipt;
    pool.ack(id, G, receipt).unwrap();
    assert!(!pool.queue(id, G, &last).unwrap());
    pool.leave(id);
    let new = pool.join(G).unwrap();
    let missing = Block {
        lost_before: None,
        dropped: None,
        ..block(&a, 3, 7, b"x")
    };
    pool.queue(new, G, &missing).unwrap();
    assert_eq!(pool.pending(new, G).unwrap().unwrap().lost, None);
}

#[test]
fn pinned_point_survives_window_eviction() {
    let data = std::str::from_utf8(TRACE)
        .unwrap()
        .replace("1790000000015", "1790000000600")
        .replace("1790000000040", "1790000000900");
    let t = Trace::read(data.as_bytes(), 4096).unwrap();
    let key = Attempt::from_trace("local", t.execution());
    let mut human = Timeline::new(&key, G).unwrap();
    let mut agent = Timeline::new(&key, G).unwrap();
    human.select(Selection::new("trace", 2, 2));
    let w = Evidence::window("local", "trace", t.execution(), &t.events()[..2], 1).unwrap();
    assert!(!human.read(&w, G).unwrap().1);
    let w = Evidence::window("local", "trace", t.execution(), &t.events()[..3], 1).unwrap();
    let (v, newer) = human.read(&w, G).unwrap();
    assert!(newer);
    assert_eq!(v.events[0].at_ms - v.started_ms.unwrap(), 600);
    assert_eq!(agent.read(&w, G).unwrap().0.events[0].seq, 3);
    assert_eq!(agent.consume(&w, G), Ok(0));
    assert_eq!((human.cursor(), agent.cursor()), (0, 3));
    let w = Evidence::window("local", "trace", t.execution(), &t.events()[2..], 3).unwrap();
    assert!(matches!(human.read(&w, G), Err(Error::Unavailable)));
    assert!(matches!(human.read(&w, NO), Err(Error::Denied)));
    human.present();
    assert_eq!(human.read(&w, G).unwrap().0.events[0].seq, 5);
    assert_eq!(human.consume(&w, G), Ok(2));
}

struct Signal(AtomicUsize);
impl Wake for Signal {
    fn wake(self: Arc<Self>) {
        self.0.fetch_add(1, Ordering::SeqCst);
    }
}
#[test]
fn independent_waiters_cannot_miss_registration() {
    let mut h = Actions::default();
    let a = h.join(URL, G).unwrap();
    let b = h.join(URL, G).unwrap();
    let signal = Arc::new(Signal(AtomicUsize::new(0)));
    let waker = Waker::from(signal.clone());
    let cx = Context::from_waker(&waker);
    round(&mut h, a, 0, None, vec![job(1, 1, None)]);
    assert!(h.poll(a, G, &cx).is_ready());
    consume(&mut h, a, 0);
    assert!(h.poll(a, G, &cx).is_pending());
    round(&mut h, b, 5000, None, vec![job(1, 1, None)]);
    assert_eq!(signal.0.load(Ordering::SeqCst), 0);
    round(&mut h, b, 10000, None, vec![job(1, 1, Some("failure"))]);
    assert_eq!(signal.0.load(Ordering::SeqCst), 1);
    assert!(consume(&mut h, a, 10000).contains("Windows"));
    let Poll::Ready(Ok(update)) = h.poll(b, G, &cx) else {
        panic!("missing update")
    };
    assert!(update.skipped);
    h.leave(b);
    assert_eq!(h.usage(), (1, 1, 1));
    h.leave(a);
    assert_eq!(h.usage(), (0, 0, 1));
}
