use super::*;
use std::fs::OpenOptions;
fn truncate(path: PathBuf) {
    let file = OpenOptions::new().write(true).open(path).unwrap();
    file.set_len(file.metadata().unwrap().len() - 1).unwrap();
}
#[test]
fn cleanup_is_not_a_seal() {
    let dir = Dir::new();
    let t = trace();
    let (r, mut c, mut w) = setup(&dir, policy("late", 0));
    assert_eq!(w.step(0), Ok(Step::Opened));
    send(&r, &mut c, &t.events()[..4]);
    assert_eq!(w.step(99), Ok(Step::Idle));
    assert!(matches!(w.step(100), Ok(Step::Confirmed { through: 4, .. })));
    assert_eq!(w.step(101), Ok(Step::Idle));
    let a = Reader::new();
    let h = history(&r);
    let s = h.summary(&a).unwrap().1;
    assert_eq!(s.cleanup.as_ref(), Some(&t.events()[3]));
    assert!(s.events.is_none());
    send(&r, &mut c, &t.events()[4..]);
    c.end_events(Complete, Some("failed".into())).unwrap();
    assert!(matches!(w.step(105), Ok(Step::Confirmed { through: 5, .. })));
    let h = history(&r);
    let s = h.summary(&a).unwrap().1;
    assert!(s.events.is_none());
    assert_eq!(s.first_reference.as_ref(), Some(&t.events()[4]));
    finish(&mut w);
    let h = history(&r);
    let s = h.summary(&a).unwrap().1;
    assert!(s.drained());
    assert_eq!(s.result.as_deref(), Some("failed"));
    truncate(r.directory().join("seal"));
    let h = history(&r);
    let s = h.summary(&a).unwrap().1;
    assert_eq!((s.last, s.events), (Some(5), None));
    let path = r.directory().join("events");
    truncate(path.clone());
    let original = fs::read(&path).unwrap();
    let h = history(&r);
    let (_, s, v) = h.summary(&a).unwrap();
    assert_eq!((s.last, s.events, s.references), (Some(4), None, 0));
    assert!(v.damaged[0]);
    assert_eq!(fs::read(&path).unwrap(), original);
}
#[test]
fn before_first_batch_and_after_root() {
    let dir = Dir::new();
    for n in [0, 3] {
        let (r, mut c, mut w) = setup(&dir, policy(&format!("p{n}"), 0));
        w.step(0).unwrap();
        send(&r, &mut c, &trace().events()[..n]);
        if n == 3 {
            assert!(matches!(w.step(100), Ok(Step::Confirmed { through: 3, .. })));
        }
        drop(w);
        let h = history(&r);
        let a = Reader::new();
        let s = h.summary(&a).unwrap().1;
        assert!(s.events.is_none() && s.cleanup.is_none());
        assert_eq!(s.root.is_some(), n == 3);
        if n == 0 {
            assert!(s.last.is_none());
            assert_eq!(
                h.select(&a, &Selection::new("p0", 1, 1), |_| panic!()),
                Err(Error::Missing)
            );
        }
    }
}
#[test]
fn corruption_is_local_and_seek_rechecks_integrity() {
    let dir = Dir::new();
    let (r, mut c, mut w) = setup(&dir, policy("damage", 4));
    send(&r, &mut c, trace().events());
    c.block(&block(&r, 1, 0, b"abcdefghijk", Complete), 0).unwrap();
    c.end_events(Complete, None).unwrap();
    finish(&mut w);
    let before = history(&r);
    truncate(r.directory().join("stdout"));
    let a = Reader::new();
    assert!(before.fragment(&a, Stdout, 1, |_, _, _| panic!()).is_err());
    let h = history(&r);
    let (_, s, v) = h.summary(&a).unwrap();
    assert!(v.damaged[1]);
    assert_eq!((s.last, s.events), (Some(5), None));
    assert_eq!(fragments(&h), [(0, b"abcd".to_vec())]);
}
#[test]
fn missing_and_divergent_index_are_advisory() {
    let dir = Dir::new();
    let (r, mut c, mut w) = setup(&dir, policy("long", 0));
    w.step(0).unwrap();
    let mut e = sample(2);
    for i in 0..32 {
        for j in 0..128 {
            e.seq = 2 + i * 130 + j;
            c.event(&r.policy().key.attempt, &e, 0).unwrap();
        }
        assert!(matches!(w.step(100), Ok(Step::Confirmed { .. })));
    }
    c.end_events(Complete, None).unwrap();
    finish(&mut w);
    let path = r.directory().join("index");
    let bytes = fs::metadata(r.directory().join("events")).unwrap().len();
    assert!(bytes > 65536);
    for mode in ["present", "absent", "wrong"] {
        match mode {
            "absent" => fs::remove_file(&path).unwrap(),
            "wrong" => fs::write(&path, b"wrong").unwrap(),
            _ => {}
        }
        let h = history(&r);
        let a = Reader::new();
        let (_, s, v) = h.summary(&a).unwrap();
        assert_eq!((v.rebuilt, v.frames, s.missing), (mode != "present", 32, 63));
        let start = Instant::now();
        let n = h
            .select(&a, &Selection::new("long", e.seq, e.seq), |view| {
                assert_eq!(view.events, std::slice::from_ref(&e))
            })
            .unwrap();
        let jump = start.elapsed().as_nanos();
        assert_eq!(n, 1);
        h.select(&a, &Selection::new("long", 130, 131), |v| {
            assert_eq!((v.events.len(), v.missing), (0, 2))
        })
        .unwrap();
        println!(
            "B3-SEEK mode={mode} bytes={bytes} validation_ns={} index_ns={} jump_ns={jump} read={n} frames={}",
            v.elapsed_ns, v.index_ns, v.frames
        );
    }
}
