use super::*;

#[test]
fn edges_never_overlap() {
    let dir = Dir::new();
    let edge = M / 2;
    let bytes: Vec<_> = (0..3 * M).map(|i| ((i * 37) ^ (i >> 14)) as u8).collect();
    for n in [13, M - 1, M, M + 1, 3 * M] {
        let (r, mut c, mut w) = setup(&dir, policy(&format!("n{n}"), edge));
        for (i, b) in bytes[..n].chunks(8191).enumerate() {
            let start = i * 8191;
            c.block(
                &block(
                    &r,
                    i as u64 + 1,
                    start as u64,
                    b,
                    if start + b.len() == n { Complete } else { Unknown },
                ),
                1,
            )
            .unwrap();
        }
        assert_eq!(c.pending().unwrap().text, n.min(M));
        send(&r, &mut c, trace().events());
        c.end_events(Complete, None).unwrap();
        finish(&mut w);
        let h = history(&r);
        let a = Reader::new();
        let (_, s, _) = h.summary(&a).unwrap();
        assert!(s.drained());
        assert_eq!(
            (s.outputs[0].cut, s.outputs[0].lost, s.last),
            (n.saturating_sub(M) as u64, Some(0), Some(5))
        );
        let mut received = vec![];
        for (offset, data) in fragments(&h) {
            let start = offset as usize;
            assert_eq!(
                start,
                received.len() + if received.len() >= edge { n.saturating_sub(M) } else { 0 }
            );
            assert_eq!(data, bytes[start..start + data.len()]);
            received.extend(data)
        }
        assert_eq!(received.len(), n.min(M));
        assert_eq!(&received[..edge.min(n)], &bytes[..edge.min(n)]);
        assert_eq!(&received[received.len() - edge.min(n)..], &bytes[n - edge.min(n)..n]);
    }
}
#[test]
fn terminal_drop_once_and_unknown_gap_splits_markers() {
    let dir = Dir::new();
    for unknown in [false, true] {
        let (r, mut c, mut w) = setup(&dir, policy(if unknown { "unknown" } else { "known" }, 64));
        c.block(&block(&r, 1, 0, b"REA", Unknown), 0).unwrap();
        let mut next = block(&r, 2, 3, b"DY\n", Unknown);
        if unknown {
            next.lost_before = None;
            next.dropped = None;
        }
        c.block(&next, 1).unwrap();
        let mut b = block(&r, 3, 6, b"", Complete);
        b.dropped = Some(64);
        b.lost_before = Some(64);
        c.block(&b, 2).unwrap();
        assert!(c.block(&b, 3).is_err());
        c.end_events(Complete, None).unwrap();
        finish(&mut w);
        let h = history(&r);
        let a = Reader::new();
        let o = &h.summary(&a).unwrap().1.outputs[0];
        assert_eq!((o.lost, o.lag, o.cut), (if unknown { None } else { Some(64) }, 0, 0));
        let chunks = fragments(&h);
        if unknown {
            h.fragment(&a, Stdout, 1, |_, gap, _| assert!(gap)).unwrap();
        }
        if unknown {
            assert_eq!(chunks, [(0, b"REA".to_vec()), (3, b"DY\n".to_vec())]);
        } else {
            assert_eq!(chunks, [(0, b"READY\n".to_vec())]);
        }
    }
}
#[test]
fn external_lag_never_charges_recorder() {
    use fabric_intelligence::live::{Grant, readers::Readers};
    let dir = Dir::new();
    let (r, mut c, mut w) = setup(&dir, policy("lag", 8));
    let g = Grant {
        group: 1,
        access: Access::Allowed,
    };
    let mut other = Readers::new(r.policy().key.attempt.clone(), Stdout, 1, 16).unwrap();
    let reader = other.join(g).unwrap();
    let n = 768 * 1024;
    c.block(&block(&r, 1, 0, &vec![1; n], Unknown), 0).unwrap();
    let b = block(&r, 2, n as u64, b"x", Complete);
    c.block(&b, 1).unwrap();
    assert!(other.queue(reader, g, &b).unwrap());
    assert_eq!(other.pending(reader, g).unwrap().unwrap().lag, n as u64);
    c.end_events(Complete, None).unwrap();
    finish(&mut w);
    let h = history(&r);
    let a = Reader::new();
    let o = &h.summary(&a).unwrap().1.outputs[0];
    assert_eq!((o.lag, o.lost, o.cut), (0, Some(0), n as u64 + 1 - 16));
}
#[test]
fn event_pressure_is_an_interruption() {
    let dir = Dir::new();
    let (r, mut c, mut w) = setup(&dir, policy("pressure", 4));
    c.block(&block(&r, 1, 0, &[1; 1024], Complete), 0).unwrap();
    let mut e = sample(2);
    while c.event(&r.policy().key.attempt, &e, 0).is_ok() {
        e.seq += 1;
        assert!(e.seq < 4096);
    }
    assert!(c.pending().unwrap().events <= 131072);
    finish(&mut w);
    let h = history(&r);
    let a = Reader::new();
    let s = h.summary(&a).unwrap().1;
    assert_eq!((s.events, s.last), (Some(Interrupted), Some(e.seq - 1)));
    assert!(!s.drained());
}

#[test]
fn own_cursor_lag_is_not_source_loss_or_a_cut() {
    let dir = Dir::new();
    let (r, mut c, mut w) = setup(&dir, policy("own", 16));
    c.block(&block(&r, 1, 0, b"first", Unknown), 0).unwrap();
    let mut next = block(&r, 3, 100, b"last", Complete);
    next.dropped = Some(10);
    next.lost_before = Some(4);
    c.block(&next, 1).unwrap();
    c.end_events(Complete, None).unwrap();
    finish(&mut w);
    let h = history(&r);
    let a = Reader::new();
    let o = &h.summary(&a).unwrap().1.outputs[0];
    assert_eq!((o.lag, o.lost, o.cut), (95, Some(10), 0));
    assert_eq!(
        h.fragment(&a, Stdout, 1, |at, gap, b| assert_eq!(
            (at, gap, b),
            (100, true, &b"last"[..])
        )),
        Ok(Some(2))
    );
}
