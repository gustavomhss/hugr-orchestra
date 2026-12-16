use super::*;

#[test]
fn exact_attempt_survives_replacement() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    let a = Auth::new();
    let original = artifact("report", b"hello");
    let other = artifact("report", b"world");
    let first = version(&original, "81");
    let second = version(&other, "82");
    let mut u = Usage::default();
    let old = d
        .preserve(first, source(first, &area.source), copy(), &a, &mut u)
        .unwrap();
    assert_eq!((u.read, u.staged, area.count()), (5, 5, 1));
    fs::write(&area.source, b"world").unwrap();
    let latest = stable(&d, second, &area.source);
    assert_eq!(read(&latest, &a).unwrap(), b"world");
    assert_eq!(read(&old, &a).unwrap(), b"hello");
    assert_eq!(old.version(), first);
    assert!(matches!(
        d.preserve(first, source(second, &area.source), copy(), &a, &mut u),
        Err(Error::Verify(verify::Error::Unbound))
    ));
    assert_eq!(u.read, 0);
    assert!(matches!(
        d.preserve(first, source(first, &area.source), copy(), &a, &mut u),
        Err(Error::Verify(verify::Error::Changed))
    ));
    assert_eq!(budget.usage().disk, 5);
    assert_eq!(area.count(), 1);
    drop(old);
    assert_eq!(budget.usage(), Caps::default());
}
#[test]
fn stable_needs_no_copy_and_no_quota() {
    let area = Area::new();
    let budget = Budget::new(Caps::default());
    let d = area.depot(&budget);
    let meta = artifact("report", b"hello");
    let v = version(&meta, "81");
    let mut u = Usage::default();
    let a = Auth::new();
    fs::remove_file(&area.source).unwrap();
    let file = d
        .preserve(v, source(v, &area.source), Retention::Stable, &a, &mut u)
        .unwrap();
    assert_eq!(file.version(), v);
    assert_eq!((u.read, u.staged), (0, 0));
    assert!(matches!(
        d.preserve(v, source(v, &area.source), copy(), &a, &mut u),
        Err(Error::Limit)
    ));
    assert_eq!(area.count(), 0);
    assert_eq!(budget.usage(), Caps::default());
}
#[test]
fn incomplete_or_unbound_never_becomes_a_copy() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    let meta = artifact("report", b"hello");
    let v = version(&meta, "81");
    let mut u = Usage::default();
    let a = Auth::new();
    assert!(matches!(
        d.preserve(v, None, copy(), &a, &mut u),
        Err(Error::Verify(verify::Error::Unbound))
    ));
    a.access.set(Access::Denied);
    assert!(matches!(
        d.preserve(v, source(v, &area.source), copy(), &a, &mut u),
        Err(Error::Verify(verify::Error::Denied))
    ));
    assert_eq!(u.read, 0);
    a.access.set(Access::Allowed);
    for bytes in [b"hell".as_slice(), b"hello!", b"other"] {
        fs::write(&area.source, bytes).unwrap();
        assert!(matches!(
            d.preserve(v, source(v, &area.source), copy(), &a, &mut u),
            Err(Error::Verify(verify::Error::Changed))
        ));
        assert_eq!(u.read, bytes.len() as u64);
        assert_eq!(area.count(), 0);
        assert_eq!(budget.usage(), Caps::default());
    }
}
#[test]
fn offline_authority_and_expiry_are_independent() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    let meta = artifact("report", b"hello");
    let v = version(&meta, "81");
    let mut u = Usage::default();
    let a = Auth::new();
    let file = d.preserve(v, source(v, &area.source), copy(), &a, &mut u).unwrap();
    a.now.set(110);
    assert_eq!(read(&file, &a).unwrap(), b"hello");
    for (status, why) in [
        (Access::Denied, verify::Error::Denied),
        (Access::Reconnect, verify::Error::Reconnect),
    ] {
        a.access.set(status);
        assert_eq!(file.read(v, &a, &mut u, |_| panic!()), Err(Error::Verify(why)));
        assert_eq!(u.read, 0);
    }
    a.access.set(Access::Allowed);
    a.now.set(200);
    assert_eq!(read(&file, &a), Err(Error::Expired));
    assert_eq!(file.version(), v);
    drop(file);
    assert_eq!(budget.usage(), Caps::default());
}
#[test]
fn revocation_mid_read_blocks_the_next_chunk() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    let data = vec![42; 65536];
    fs::write(&area.source, &data).unwrap();
    let meta = artifact("report", &data);
    let v = version(&meta, "81");
    let file = stable(&d, v, &area.source);
    let mut u = Usage::default();
    let a = Auth::new();
    assert_eq!(
        file.read(v, &a, &mut u, |_| {
            a.access.set(Access::Denied);
            Ok(())
        }),
        Err(Error::Verify(verify::Error::Denied))
    );
    assert_eq!(u.delivered, 16384);
    assert_eq!(budget.usage(), Caps::default());
}
