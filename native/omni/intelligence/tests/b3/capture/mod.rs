use super::*;

#[test]
fn off_events_and_one_channel() {
    let dir = Dir::new();
    let budget = Budget::new(LIMIT);
    let mut drains = 0;
    let mut subscriptions = 0;
    let mut accessed = 0;
    for (i, choice) in [None, Some(policy("only", 0)), Some(policy("out", 128))]
        .into_iter()
        .enumerate()
    {
        let path = dir.0.join(i.to_string());
        let mut session = budget.start(path.clone(), choice, 0).unwrap();
        assert!(!path.exists());
        drains += 1;
        if let Some((r, c, w)) = &mut session {
            subscriptions += 1;
            send(r, c, trace().events());
            for (channel, marker) in [
                (Stdout, b"OUT-PRIVATE"),
                (Stderr, b"ERR-PRIVATE"),
                (Pty, b"PTY-PRIVATE"),
            ] {
                let mut b = block(r, 1, 0, marker, Complete);
                b.channel = channel;
                if c.wants(channel) {
                    accessed += 1;
                    c.block(&b, 1).unwrap();
                } else {
                    assert_eq!(c.block(&b, 1), Err(Error::Denied))
                }
            }
            assert_eq!(c.pending().unwrap().text, if i == 1 { 0 } else { 11 });
            c.end_events(Complete, None).unwrap();
            finish(w);
            let mut matches = 0;
            for entry in fs::read_dir(path).unwrap() {
                let bytes = fs::read(entry.unwrap().path()).unwrap();
                for piece in bytes.windows(11) {
                    assert_ne!(piece, b"ERR-PRIVATE");
                    assert_ne!(piece, b"PTY-PRIVATE");
                    matches += usize::from(piece == b"OUT-PRIVATE");
                }
            }
            assert_eq!(matches, usize::from(i == 2));
        } else {
            assert_eq!(budget.usage(), Usage::default());
        }
        drop(session);
        assert_eq!(budget.usage(), Usage::default());
    }
    assert_eq!((drains, subscriptions, accessed), (3, 2, 1));
}
#[test]
fn revoke_pending_but_keep_events() {
    let dir = Dir::new();
    let (r, mut c, mut w) = setup(&dir, policy("revoked", 32));
    c.block(&block(&r, 1, 0, b"never-write", Unknown), 1).unwrap();
    c.revoke(Stdout).unwrap();
    assert!(!c.wants(Stdout));
    assert_eq!(c.pending().unwrap().text, 0);
    assert_eq!(c.block(&block(&r, 2, 11, b"denied", Complete), 2), Err(Error::Denied));
    send(&r, &mut c, trace().events());
    c.end_events(Complete, None).unwrap();
    finish(&mut w);
    let h = history(&r);
    let a = Reader::new();
    let (_, s, _) = h.summary(&a).unwrap();
    assert_eq!(s.last, Some(5));
    assert!(s.outputs[0].revoked && !s.drained());
    assert!(fragments(&h).is_empty());
}
#[test]
fn joins_are_local_and_refusal_releases_capacity() {
    let dir = Dir::new();
    let budget = Budget::new(Usage { memory: 1, ..LIMIT });
    assert!(matches!(
        budget.start(dir.0.join("none"), Some(policy("none", 0)), 0),
        Err(Error::Limit)
    ));
    assert_eq!(budget.usage(), Usage::default());
    let mut p = policy("late", 16);
    p.first = Some(3);
    p.outputs[0].start = None;
    p.outputs[0].dropped = None;
    let (r, mut c, mut w) = setup(&dir, p);
    let t = trace();
    assert_eq!(c.event(&r.policy().key.attempt, &t.events()[0], 0), Err(Error::Invalid));
    send(&r, &mut c, &t.events()[2..]);
    c.block(&block(&r, 93, 900, b"ok", Complete), 1).unwrap();
    c.end_events(Complete, None).unwrap();
    finish(&mut w);
    let h = history(&r);
    let a = Reader::new();
    let (_, s, _) = h.summary(&a).unwrap();
    assert_eq!((s.first, s.missing, s.outputs[0].lag), (Some(3), 0, 0));
    assert_eq!(fragments(&h), [(900, b"ok".to_vec())]);
    assert_eq!(
        h.select(&a, &Selection::new("late", 2, 2), |_| panic!()),
        Err(Error::Missing)
    );
}
#[test]
fn shared_window_survives_detach() {
    use fabric_intelligence::live::{Grant, readers::Readers};
    let dir = Dir::new();
    let (r, mut c, w) = setup(&dir, policy("one", 16));
    let mut readers = Readers::new(r.policy().key.attempt.clone(), Stdout, 1, 64).unwrap();
    let g = Grant {
        group: 1,
        access: Access::Allowed,
    };
    let reader = readers.join(g).unwrap();
    let b = block(&r, 1, 0, b"one", Unknown);
    assert!(readers.queue(reader, g, &b).unwrap());
    c.block(&b, 0).unwrap();
    let receipt = readers.pending(reader, g).unwrap().unwrap().receipt;
    readers.ack(reader, g, receipt).unwrap();
    c.cancel();
    drop(w);
    assert!(readers.queue(reader, g, &block(&r, 2, 3, b"two", Complete)).unwrap());
    assert_eq!(readers.pending(reader, g).unwrap().unwrap().bytes, b"two");
}
