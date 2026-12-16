//! A single borrowed block serves both consumers. Writer dequeue is deliberately deferred.
mod report;
use super::*;
use fabric_intelligence::{
    live::{
        Grant,
        readers::{Readers, Timeline},
    },
    read::inspect::Evidence,
};

const G: Grant = Grant {
    group: 1,
    access: Access::Allowed,
};

#[test]
fn lag_loss_and_cut_survive_reopen() {
    let dir = Dir::new();
    let p = policy("bounded", M / 2);
    let (r, mut capture, mut writer) = setup(&dir, p.clone());
    let trace = trace();
    let key = &r.policy().key.attempt;
    let mut timeline = Timeline::new(key, G).unwrap();
    let evidence = Evidence::trace("local", &trace);
    timeline.select(Selection::new("trace", 3, 3));
    send(&r, &mut capture, &trace.events()[..2]);
    assert_eq!(writer.step(0), Ok(Step::Opened));
    let mut pool = Readers::new(key.clone(), Stdout, 2, 65536).unwrap();
    let slow = pool.join(G).unwrap();
    let fast = pool.join(G).unwrap();
    let bytes: Vec<_> = (0..3 * M).map(|i| ((i * 37) ^ (i >> 14)) as u8).collect();
    for (i, part) in bytes.chunks(65536).enumerate() {
        let b = block(&r, (i + 1) as u64, (i * 65536) as u64, part, Unknown);
        capture.block(&b, 1).unwrap();
        assert!(pool.queue(fast, G, &b).unwrap());
        let x = pool.pending(fast, G).unwrap().unwrap();
        assert_eq!(x.bytes, part);
        assert_eq!((x.lost, x.lag), (Some(0), 0));
        let ack = x.receipt;
        pool.ack(fast, G, ack).unwrap();
        if i <= 4 {
            assert!(pool.queue(slow, G, &b).unwrap());
            if i < 4 {
                let ack = pool.pending(slow, G).unwrap().unwrap().receipt;
                pool.ack(slow, G, ack).unwrap();
            }
        }
        if i == 31 {
            let stale = pool.pending(slow, G).unwrap().unwrap().receipt;
            pool.disconnect(slow);
            let retained = block(&r, 17, M as u64, &bytes[M..M + 65536], Unknown);
            assert!(pool.queue(slow, G, &retained).unwrap());
            assert!(pool.ack(slow, G, stale).is_err());
            let x = pool.pending(slow, G).unwrap().unwrap();
            assert_eq!((x.lag, x.lost), (768 * 1024, Some(0)));
            assert_eq!(x.bytes, retained.data);
            assert!(
                pool.pending(
                    slow,
                    Grant {
                        access: Access::Denied,
                        ..G
                    }
                )
                .is_err()
            );
        }
    }
    let last = Block {
        dropped: Some(64),
        lost_before: Some(64),
        ..block(&r, 49, bytes.len() as u64, b"", Complete)
    };
    capture.block(&last, 2).unwrap();
    assert!(pool.queue(fast, G, &last).unwrap());
    let x = pool.pending(fast, G).unwrap().unwrap();
    assert_eq!((x.lost, x.lag, x.end), (Some(64), 0, Complete));
    let ack = x.receipt;
    pool.ack(fast, G, ack).unwrap();
    assert!(!pool.queue(fast, G, &last).unwrap());
    pool.leave(fast);
    assert_eq!(pool.usage(), (0, 0));
    send(&r, &mut capture, &trace.events()[2..4]);
    let citation = timeline.read(&evidence, G).unwrap().0.citation;
    assert_eq!(citation.selection.unwrap().from_seq, 3);
    send(&r, &mut capture, &trace.events()[4..]);
    capture.end_events(Complete, Some("failed".into())).unwrap();
    assert_eq!(capture.pending().unwrap().text, M);
    finish(&mut writer);
    let location = r.directory().to_owned();
    drop((writer, capture, r));
    let budget = Budget::new(LIMIT);
    let reopened = budget.retain(location, p).unwrap();
    let h = history(&reopened);
    let who = Reader::new();
    let (_, s, _) = h.summary(&who).unwrap();
    assert!(s.drained());
    assert_eq!(s.root.as_ref(), Some(&trace.events()[2]));
    assert_eq!(s.cleanup.as_ref(), Some(&trace.events()[3]));
    assert_eq!(s.first_reference.as_ref(), Some(&trace.events()[4]));
    report::reopen(&dir, &h, &budget);
    let o = &s.outputs[0];
    assert_eq!((o.lost, o.lag, o.cut), (Some(64), 0, (2 * M) as u64));
    let mut n = 0;
    for (offset, part) in fragments(&h) {
        let at = n + if n >= M / 2 { 2 * M } else { 0 };
        assert_eq!(offset, at as u64);
        assert_eq!(part, bytes[at..at + part.len()]);
        n += part.len();
    }
    assert_eq!(n, M);
    h.select(&who, &Selection::new("bounded", 3, 3), |v| {
        assert_eq!(v.events, &trace.events()[2..3])
    })
    .unwrap();
}

#[test]
fn combined_load() {
    let mode = std::env::var("FABRIC_B5_MODE").unwrap_or_else(|_| "text".into());
    let blocks = std::env::var("FABRIC_B5_BLOCKS").map_or(256, |n| n.parse::<u64>().unwrap());
    assert!(matches!(mode.as_str(), "off" | "observe" | "events" | "text"));
    assert!(matches!(blocks, 256 | 2560));
    let dir = Dir::new();
    let t = trace();
    let a = Attempt::from_trace("local", t.execution());
    let mut fast = None;
    let mut slow = None;
    let mut pool = None;
    let mut session = None;
    let mut count = 0;
    let mut worst = 0;
    let mut first = 0;
    let mut peak = 0;
    let mut disk = 0;
    let mut reserved = 0;
    let mut budget = None;
    let start = Instant::now();
    if mode != "off" {
        let mut p = Readers::new(a.clone(), Stdout, 2, 4096).unwrap();
        fast = Some(p.join(G).unwrap());
        slow = Some(p.join(G).unwrap());
        reserved = p.usage().0;
        pool = Some(p);
        if mode != "observe" {
            let b = Budget::new(Usage {
                memory: LIMIT.memory - reserved,
                ..LIMIT
            });
            let p = policy("load", if mode == "text" { M / 2 } else { 0 });
            let (r, mut c, mut w) = b.start(dir.0.join("load"), Some(p), 0).unwrap().unwrap();
            assert_eq!(w.step(0), Ok(Step::Opened));
            send(&r, &mut c, &t.events()[..2]);
            session = Some((r, c, w));
            reserved += b.usage().memory;
            budget = Some(b);
        }
    }
    for i in 0..blocks {
        let stamp = Instant::now();
        let bytes = [(i % 251) as u8; 4096];
        std::hint::black_box(&bytes);
        let Some(p) = &mut pool else { continue };
        let b = Block {
            attempt: &a,
            channel: Stdout,
            id: i + 1,
            start: i * 4096,
            data: &bytes,
            lost_before: Some(0),
            dropped: Some(0),
            end: if i + 1 == blocks { Complete } else { Unknown },
        };
        assert_eq!(p.queue(slow.unwrap(), G, &b).unwrap(), i == 0);
        let id = fast.unwrap();
        assert!(p.queue(id, G, &b).unwrap());
        let mut live = p.usage().1;
        if let Some((_, c, _)) = &mut session {
            if c.wants(Stdout) {
                c.block(&b, i).unwrap();
            }
            let queued = c.pending().unwrap();
            live += queued.events + queued.text + queued.writing;
        }
        peak = peak.max(live);
        let x = p.pending(id, G).unwrap().unwrap();
        assert_eq!(x.bytes, bytes);
        assert_eq!((x.lag, x.lost), (0, Some(0)));
        let ack = x.receipt;
        p.ack(id, G, ack).unwrap();
        if i == 0 {
            first = start.elapsed().as_nanos();
        }
        worst = worst.max(stamp.elapsed().as_nanos());
        count += 1;
    }
    assert_eq!(count, if mode == "off" { 0 } else { blocks });
    let produce_ns = start.elapsed().as_nanos();
    let detach = Instant::now();
    if let Some(p) = &mut pool {
        assert_eq!(p.usage(), (8192, 4096));
        p.leave(slow.unwrap());
        p.leave(fast.unwrap());
        assert_eq!(p.usage(), (0, 0));
    }
    let detach_ns = detach.elapsed().as_nanos();
    if let Some((r, mut c, mut w)) = session {
        send(&r, &mut c, &t.events()[2..]);
        c.end_events(Complete, None).unwrap();
        let pending = c.pending().unwrap();
        peak = peak.max(pending.events + pending.text);
        finish(&mut w);
        disk = fs::read_dir(r.directory())
            .unwrap()
            .map(|e| e.unwrap().metadata().unwrap().len())
            .sum::<u64>();
        assert!(disk <= LIMIT.disk as u64);
        r.expire(r.policy().expires).unwrap();
    }
    assert!(peak <= reserved && reserved <= LIMIT.memory);
    assert_eq!(budget.map(|b| b.usage()).unwrap_or_default(), Usage::default());
    assert_eq!(fs::read_dir(&dir.0).unwrap().count(), 0);
    println!(
        "B5-LOAD blocks={blocks} delivered={count} peak={peak} reserved={reserved} disk={disk} first_ns={first} fast_max_ns={worst} produce_ns={produce_ns} detach_ns={detach_ns} elapsed_ns={} residual=0",
        start.elapsed().as_nanos()
    );
    #[cfg(windows)]
    if std::env::var_os("FABRIC_B5_MODE").is_some() {
        use std::io::{Read, Write};
        std::io::stdout().flush().unwrap();
        let mut ack = [0];
        std::io::stdin().read_exact(&mut ack).unwrap();
        assert_eq!(ack, [1]);
    }
}
