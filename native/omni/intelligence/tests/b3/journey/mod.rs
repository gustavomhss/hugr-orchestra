use super::*;
use fabric_intelligence::artifacts::verify::{self, Opening, Version};

fn record(dir: &Dir, id: &str, success: bool) -> Recording {
    let mut p = policy(id, 0);
    p.execution.id = id.into();
    p.key.attempt.execution = id.into();
    let (r, mut c, mut w) = setup(dir, p);
    let mut events = trace().events().to_vec();
    if success && let Detail::RootExited(ref mut o) = events[2].detail {
        o.code = Some(0)
    }
    send(&r, &mut c, &events);
    c.end_events(Complete, Some(if success { "passed" } else { "failed" }.into()))
        .unwrap();
    finish(&mut w);
    r
}
#[test]
fn original_attempt_after_retry() {
    let dir = Dir::new();
    let first = record(&dir, "81", false);
    let second = record(&dir, "82", true);
    let person = Reader::new();
    let agent = Reader::new();
    person.now.set(600);
    agent.now.set(600);
    assert!(matches!(second.open(&first.policy().key, &person), Err(Error::Invalid)));
    let t = Instant::now();
    let h = first.open(&first.policy().key, &person).unwrap();
    let (p, s, _) = h.summary(&person).unwrap();
    assert_eq!(
        (p.mission.as_deref(), p.request.as_deref()),
        (Some("checkout"), Some("coupon"))
    );
    assert_eq!(s.result.as_deref(), Some("failed"));
    assert_eq!(
        history(&second).summary(&person).unwrap().1.result.as_deref(),
        Some("passed")
    );
    let citation = Cell::new(None);
    h.select(&person, &Selection::new("81", 3, 3), |v| {
        assert_eq!(v.events, &trace().events()[2..3]);
        citation.set(v.citation.selection);
    })
    .unwrap();
    h.select(&agent, &Selection::new("81", 5, 5), |v| {
        assert_eq!(v.events, &trace().events()[4..])
    })
    .unwrap();
    h.select(&agent, &citation.take().unwrap(), |v| {
        assert_eq!(v.citation.execution_id, "81")
    })
    .unwrap();
    let reopen = t.elapsed().as_nanos();
    let start = Instant::now();
    let log = trace();
    assert_eq!(s.root.as_ref(), Some(&log.events()[2]));
    assert_eq!(s.cleanup.as_ref(), Some(&log.events()[3]));
    assert_eq!(s.first_reference.as_ref(), Some(&log.events()[4]));
    println!(
        "B3-DIAG fixture_ns={} reopen_queries_ns={reopen} wrong_attempts=0 reruns=0",
        start.elapsed().as_nanos()
    );
    let Detail::Artifact(asset) = &s.first_reference.as_ref().unwrap().detail else {
        panic!()
    };
    let a = &p.key.attempt;
    let v = Version {
        origin: &a.origin,
        target: &a.target,
        session: &a.session,
        execution: &a.execution,
        artifact: asset,
    };
    let report = dir.0.join("user-report");
    fs::write(&report, b"hello").unwrap();
    let opening = Opening {
        directory: &dir.0,
        limit: 5,
        binding: Some(v),
    };
    let mut usage = verify::Usage::default();
    let mut delivered = vec![];
    let mut open = || {
        opening.deliver(
            v,
            || h.artifact_access(&agent, 5),
            || fs::File::open(&report),
            |b| {
                delivered.extend_from_slice(b);
                Ok(())
            },
            &mut usage,
        )
    };
    open().unwrap();
    fs::write(&report, b"other").unwrap();
    assert_eq!(open(), Err(verify::Error::Changed));
    fs::remove_file(&report).unwrap();
    assert_eq!(open(), Err(verify::Error::Source));
    assert_eq!(delivered, b"hello");
    assert_eq!(h.summary(&person).unwrap().1.references, 1);
}
#[test]
fn per_reader_revocation_expiry_and_cleanup_retry() {
    let dir = Dir::new();
    let r = record(&dir, "copy", false);
    let h = history(&r);
    let person = Reader::new();
    let agent = Reader::new();
    let sel = Selection::new("copy", 3, 3);
    for (access, err) in [(Access::Reconnect, Error::Reconnect), (Access::Denied, Error::Denied)] {
        agent.access.set(access);
        assert_eq!(h.select(&agent, &sel, |_| panic!()), Err(err));
        assert_eq!(h.artifact_access(&agent, 5), access);
        assert_eq!(h.select(&person, &sel, |v| assert_eq!(v.events.len(), 1)), Ok(1));
    }
    let file = r.directory().join("user-owned");
    fs::write(&file, b"hello").unwrap();
    person.now.set(r.policy().expires);
    assert_eq!(h.select(&person, &sel, |_| panic!()), Err(Error::Expired));
    assert_eq!(r.expire(person.now()), Err(Error::CleanupPending));
    assert!(matches!(r.open(&r.policy().key, &person), Err(Error::Expired)));
    assert_eq!(fs::read(&file).unwrap(), b"hello");
    fs::remove_file(&file).unwrap();
    r.expire(person.now()).unwrap();
}
#[test]
fn partial_copy_preserves_the_hole() {
    let dir = Dir::new();
    let (r, mut c, mut w) = setup(&dir, policy("partial", 0));
    let t = trace();
    send(&r, &mut c, &t.events()[..1]);
    send(&r, &mut c, &t.events()[3..4]);
    c.end_events(Interrupted, None).unwrap();
    finish(&mut w);
    let a = Reader::new();
    let h = history(&r);
    let s = h.summary(&a).unwrap().1;
    assert!(s.root.is_none() && s.cleanup.is_some() && s.result.is_none());
    h.select(&a, &Selection::new("partial", 2, 3), |v| {
        assert_eq!((v.missing, v.events.len()), (2, 0))
    })
    .unwrap();
    assert_eq!(
        h.select(&a, &Selection::new("other", 2, 3), |_| panic!()),
        Err(Error::Missing)
    );
}
