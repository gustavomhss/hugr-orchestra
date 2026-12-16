use super::*;
use std::sync::Barrier;

#[test]
fn concurrent_edit_survives() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    let target = d.target(&area.public, true).unwrap();
    let meta = artifact("report", b"hello");
    let asset = stable(&d, version(&meta, "105"), &area.source);
    let a = Auth::new();
    let path = area.public.join("report.html");
    let out = [output(&asset, "report.html")];
    let batch = target.prepare(&out, &a, &mut Usage::default()).unwrap();
    assert!(!path.exists());
    let (ready, wait) = std::sync::mpsc::channel();
    std::thread::scope(|scope| {
        let editor = scope.spawn(|| {
            fs::write(&path, b"edited").unwrap();
            assert_eq!(fs::read(&path).unwrap(), b"edited");
            ready.send(()).unwrap();
        });
        wait.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
        let delivery = batch.publish(&a, |_, _| true);
        editor.join().unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"edited");
        assert_eq!(delivery.effects, [Effect::Occupied]);
        assert_eq!((delivery.attempts, delivery.pending), (1, 0));
        assert_eq!(delivery.failure, Some(Error::Occupied));
    });
    assert_eq!(area.count(), 0);
    assert_eq!(budget.usage(), Caps::default());
}
#[test]
fn two_requests_one_winner() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    let target = d.target(&area.public, true).unwrap();
    let other = area.root.join("second");
    fs::write(&other, b"world").unwrap();
    let one = artifact("one", b"hello");
    let two = artifact("two", b"world");
    let first = stable(&d, version(&one, "104"), &area.source);
    let second = stable(&d, version(&two, "105"), &other);
    let a = Auth::new();
    let ready = Barrier::new(2);
    let first = target
        .prepare(&[output(&first, "same")], &a, &mut Usage::default())
        .unwrap();
    let second = target
        .prepare(&[output(&second, "same")], &a, &mut Usage::default())
        .unwrap();
    let pair = std::thread::scope(|s| {
        let left = s.spawn(|| {
            ready.wait();
            first.publish(&Auth::new(), |_, _| true)
        });
        ready.wait();
        let right = second.publish(&a, |_, _| true);
        (left.join().unwrap(), right)
    });
    assert_eq!(pair.0.attempts + pair.1.attempts, 2);
    let expected = match (pair.0.effects[0], pair.1.effects[0]) {
        (Effect::Published, Effect::Occupied) => b"hello",
        (Effect::Occupied, Effect::Published) => b"world",
        _ => panic!("expected one winner"),
    };
    assert_eq!(fs::read(area.public.join("same")).unwrap(), *expected);
    assert_eq!(budget.usage(), Caps::default());
}
#[test]
fn immutable_copy_is_not_the_editable_inode() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    let target = d.target(&area.public, true).unwrap();
    let meta = artifact("report", b"hello");
    let v = version(&meta, "81");
    let a = Auth::new();
    let mut u = Usage::default();
    let file = d.preserve(v, source(v, &area.source), copy(), &a, &mut u).unwrap();
    let out = [output(&file, "report")];
    let batch = target.prepare(&out, &a, &mut u).unwrap();
    assert_eq!((u.read, u.staged, budget.usage().disk), (5, 5, 10));
    let delivery = batch.publish(&a, |_, _| true);
    assert_eq!(delivery.effects, [Effect::Published]);
    let path = area.public.join("report");
    assert_eq!(fs::read(&path).unwrap(), b"hello");
    assert_eq!(target.preflight(&["report"]), Err(Error::Occupied));
    assert_eq!(fs::read(&path).unwrap(), b"hello");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
    }
    fs::write(&path, b"edit").unwrap();
    assert_eq!(target.preflight(&["report"]), Err(Error::Occupied));
    assert_eq!(read(&file, &a).unwrap(), b"hello");
    assert_eq!(fs::read(&area.source).unwrap(), b"hello");
    drop(file);
    assert_eq!(fs::read(&path).unwrap(), b"edit");
    assert_eq!(budget.usage(), Caps::default());
}
#[test]
fn all_prepared_before_first_link() {
    let area = Area::new();
    let meta = artifact("report", b"hello");
    let bad = artifact("different", b"other");
    for disk in [9, 10] {
        let budget = Budget::new(Caps { disk, ..CAPS });
        let d = area.depot(&budget);
        let target = d.target(&area.public, true).unwrap();
        let first = stable(&d, version(&meta, "105"), &area.source);
        let second = stable(&d, version(&bad, "105"), &area.source);
        let out = [output(&first, "first"), output(&second, "second")];
        let a = Auth::new();
        let mut u = Usage::default();
        let error = target.prepare(&out, &a, &mut u).err().unwrap();
        if disk < 10 {
            assert_eq!((error, u.read), (Error::Limit, 0))
        } else {
            assert_eq!((error, u.read), (Error::Verify(verify::Error::Changed), 10))
        }
        assert_eq!(fs::read_dir(&area.public).unwrap().count(), 0);
        assert_eq!((a.calls.get(), area.count()), (0, 0));
        assert_eq!(budget.usage(), Caps::default());
    }
}
#[test]
fn partial_delivery_never_erases_first_effect() {
    for reason in ["race", "revoke", "cancel", "uncertain", "expire"] {
        let area = Area::new();
        let budget = Budget::new(CAPS);
        let d = area.depot(&budget);
        let target = d.target(&area.public, true).unwrap();
        let meta = artifact("report", b"hello");
        let asset = stable(&d, version(&meta, "105"), &area.source);
        let a = Auth::new();
        let batch = target
            .prepare(
                &[output(&asset, "first"), output(&asset, "second")],
                &a,
                &mut Usage::default(),
            )
            .unwrap();
        let path = area.public.join("second");
        let delivery = batch.publish(&a, |i, e| {
            if i == 0 {
                assert_eq!(e, Effect::Published);
                assert_eq!(fs::read(area.public.join("first")).unwrap(), b"hello");
                match reason {
                    "race" => fs::write(&path, b"user").unwrap(),
                    "revoke" => a.access.set(Access::Denied),
                    "cancel" => a.stop.set(true),
                    "expire" => a.now.set(100),
                    _ => return false,
                }
            }
            true
        });
        assert_eq!(fs::read(area.public.join("first")).unwrap(), b"hello");
        assert_eq!(delivery.attempts, if reason == "race" { 2 } else { 1 });
        if reason == "race" {
            assert_eq!(fs::read(path).unwrap(), b"user");
            assert_eq!(delivery.effects, [Effect::Published, Effect::Occupied]);
        } else {
            assert!(!path.exists());
            if reason == "uncertain" {
                assert_eq!(delivery.effects, [Effect::Unknown, Effect::NotAttempted])
            } else {
                assert_eq!(delivery.effects, [Effect::Published, Effect::Refused])
            }
        }
        assert_eq!(
            delivery.failure,
            Some(match reason {
                "race" => Error::Occupied,
                "revoke" => Error::Verify(verify::Error::Denied),
                "cancel" => Error::Cancelled,
                "expire" => Error::Expired,
                _ => Error::Unknown,
            })
        );
        assert_eq!((area.count(), budget.usage()), (0, Caps::default()));
    }
}
#[test]
fn qualified_directory_and_equivalent_names() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    assert!(matches!(d.target(&area.public, false), Err(Error::Unsupported)));
    let target = d.target(&area.public, true).unwrap();
    for name in ["", "..", "../escape", "a/b", "a\\b", "name.", "c:bad"] {
        assert_eq!(target.preflight(&[name]), Err(Error::Destination));
    }
    assert_eq!(target.preflight(&["a", "a"]), Err(Error::Destination));
    let meta = artifact("report", b"hello");
    let asset = stable(&d, version(&meta, "105"), &area.source);
    let a = Auth::new();
    let batch = target
        .prepare(&[output(&asset, "case")], &a, &mut Usage::default())
        .unwrap();
    fs::write(area.public.join("CASE"), b"user").unwrap();
    let equivalent = area.public.join("case").exists();
    let result = batch.publish(&a, |_, _| true);
    assert_eq!(
        result.effects,
        [if equivalent {
            Effect::Occupied
        } else {
            Effect::Published
        }]
    );
    assert_eq!(fs::read(area.public.join("CASE")).unwrap(), b"user");
    let batch = target
        .prepare(&[output(&asset, "other")], &a, &mut Usage::default())
        .unwrap();
    let moved = fs::rename(&area.public, area.root.join("moved"));
    #[cfg(unix)]
    {
        moved.unwrap();
        fs::create_dir(&area.public).unwrap();
        let result = batch.publish(&a, |_, _| true);
        assert_eq!(result.failure, Some(Error::Unsupported));
        assert_eq!(result.attempts, 0);
    }
    #[cfg(windows)]
    {
        assert!(moved.is_err());
        drop(batch);
    }
    assert!(!area.public.join("other").exists());
    assert_eq!(area.count(), 0);
}

#[test]
fn cleanup_retry_keeps_disk_charge_and_user_bytes() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    let target = d.target(&area.public, true).unwrap();
    let a = Auth::new();
    let meta = artifact("report", b"hello");
    let asset = stable(&d, version(&meta, "105"), &area.source);
    let path = area.public.join("report");
    let batch = target
        .prepare(&[output(&asset, "report")], &a, &mut Usage::default())
        .unwrap();
    // An open handle to the public link need not prevent unlinking another name.
    // Obstruct the private leaf deterministically and verify cleanup refuses the substitute.
    let private = fs::read_dir(&area.private).unwrap().next().unwrap().unwrap().path();
    let moved = area.private.join("paused");
    let marker = private.join("unrelated");
    let result = batch.publish(&a, |_, effect| {
        assert_eq!(effect, Effect::Published);
        fs::rename(&private, &moved).unwrap();
        fs::create_dir(&private).unwrap();
        fs::write(&marker, b"untouched").unwrap();
        true
    });
    assert_eq!((result.pending, d.pending(), budget.usage().disk), (1, 1, 5));
    assert_eq!(result.effects, [Effect::Published]);
    assert_eq!(d.retry(), Ok(1));
    assert_eq!(budget.usage().disk, 5);
    assert_eq!(fs::read(&marker).unwrap(), b"untouched");
    fs::remove_file(marker).unwrap();
    fs::remove_dir(&private).unwrap();
    fs::rename(&moved, &private).unwrap();
    fs::write(&path, b"edited").unwrap();
    assert_eq!(d.retry(), Ok(0));
    assert_eq!(fs::read(path).unwrap(), b"edited");
    assert_eq!((area.count(), budget.usage()), (0, Caps::default()));
}

#[test]
fn modified_temporary_is_refused() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    let target = d.target(&area.public, true).unwrap();
    let a = Auth::new();
    let meta = artifact("report", b"hello");
    let asset = stable(&d, version(&meta, "105"), &area.source);
    let batch = target
        .prepare(&[output(&asset, "report")], &a, &mut Usage::default())
        .unwrap();
    let temp = fs::read_dir(&area.private).unwrap().next().unwrap().unwrap().path();
    fs::write(&temp, b"other").unwrap();
    fs::File::options()
        .write(true)
        .open(&temp)
        .unwrap()
        .set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_secs(1_000_000_000))
        .unwrap();
    let result = batch.publish(&a, |_, _| true);
    assert_eq!(result.failure, Some(Error::Verify(verify::Error::Changed)));
    assert_eq!(result.attempts, 0);
    assert!(!area.public.join("report").exists());
    assert_eq!((area.count(), budget.usage()), (0, Caps::default()));
}

#[test]
fn batch_keeps_its_worker_until_release() {
    let area = Area::new();
    let budget = Budget::new(Caps { io: 1, ..CAPS });
    let d = area.depot(&budget);
    let target = d.target(&area.public, true).unwrap();
    let a = Auth::new();
    let meta = artifact("report", b"hello");
    let asset = stable(&d, version(&meta, "105"), &area.source);
    let mut usage = Usage::default();
    let batch = target.prepare(&[output(&asset, "a")], &a, &mut usage).unwrap();
    assert_eq!((budget.usage().io, budget.usage().disk), (1, 5));
    assert!(matches!(
        target.prepare(&[output(&asset, "b")], &a, &mut usage),
        Err(Error::Limit)
    ));
    assert_eq!(usage.read, 0);
    drop(batch);
    assert_eq!((area.count(), budget.usage()), (0, Caps::default()));
    assert_eq!(fs::read_dir(&area.public).unwrap().count(), 0);
}

#[test]
fn open_recipient_does_not_change_delivery() {
    let area = Area::new();
    let budget = Budget::new(CAPS);
    let d = area.depot(&budget);
    let target = d.target(&area.public, true).unwrap();
    let a = Auth::new();
    let meta = artifact("report", b"hello");
    let asset = stable(&d, version(&meta, "105"), &area.source);
    let path = area.public.join("report");
    let batch = target
        .prepare(&[output(&asset, "report")], &a, &mut Usage::default())
        .unwrap();
    let mut hold = None;
    let result = batch.publish(&a, |_, effect| {
        assert_eq!(effect, Effect::Published);
        let mut options = fs::File::options();
        options.read(true);
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            options.share_mode(0);
        }
        hold = Some(options.open(&path).unwrap());
        true
    });
    assert_eq!(result.effects, [Effect::Published]);
    let remaining = area.count();
    assert_eq!(
        (result.pending, d.pending(), budget.usage().disk),
        (remaining, remaining, 5 * remaining)
    );
    drop(hold);
    assert_eq!(d.retry(), Ok(0));
    assert_eq!(fs::read(&path).unwrap(), b"hello");
    assert_eq!((area.count(), budget.usage()), (0, Caps::default()));
}
