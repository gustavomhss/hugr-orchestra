//! Inject faults only in the private test build, never via a production switch.
use super::*;
use crate::read::trace::Trace;
use std::{sync::mpsc, time::Duration};
const TIMEOUT: Duration = Duration::from_secs(10);
fn begin(name: &str, budget: &Budget) -> Result<(Recording, Capture, Writer)> {
    let t = Trace::read(
        &include_bytes!("../../../../contracts/fixtures/windows-failure.json")[..],
        65536,
    )
    .map_err(|_| Error::Invalid)?;
    let attempt = Attempt::from_trace("origin", t.execution());
    let key = Key {
        copy: name.into(),
        attempt,
    };
    let p = Policy::events(key, t.execution().clone(), 9999);
    let path = std::env::temp_dir().join(format!("b3-{}-{name}", std::process::id()));
    let (r, mut c, mut w) = budget.start(path, Some(p), 0)?.ok_or(Error::Invalid)?;
    assert_eq!(w.step(0)?, Step::Opened);
    for e in t.events() {
        c.event(&r.policy().key.attempt, e, 0)?
    }
    Ok((r, c, w))
}
fn pool() -> Budget {
    Budget::new(Usage {
        memory: 8 << 20,
        disk: 32 << 20,
        io: 2,
    })
}
#[test]
fn full_volume_and_failed_sync_never_confirm() -> Result<()> {
    for fail_sync in [false, true] {
        let budget = pool();
        let (r, mut c, mut w) = begin(if fail_sync { "sync" } else { "full" }, &budget)?;
        w.fault = Some(Box::new(move |sync| {
            if fail_sync != sync {
                return Ok(());
            }
            Err(if sync {
                std::io::Error::other("sync")
            } else {
                std::io::ErrorKind::StorageFull.into()
            })
        }));
        assert_eq!(w.step(100), Err(Error::Storage));
        assert_eq!(w.step(101), Err(Error::Stopped));
        assert_eq!(c.end_events(End::Complete, None), Err(Error::Stopped));
        let idx = scan(&r)?;
        assert!(idx.summary.last.is_none() && idx.summary.events.is_none());
        assert_eq!(budget.usage().io, 0);
        r.expire(9999)?;
    }
    Ok(())
}
#[test]
fn rollback_preserves_confirmed_prefix() -> Result<()> {
    let budget = pool();
    let (r, mut c, mut w) = begin("prefix", &budget)?;
    assert!(matches!(w.step(100)?, Step::Confirmed { through: 5, .. }));
    let path = r.directory().join("events");
    let confirmed = fs::read(&path)?;
    let mut next = Trace::read(
        &include_bytes!("../../../../contracts/fixtures/windows-failure.json")[..],
        65536,
    )
    .map_err(|_| Error::Invalid)?
    .events()[4]
        .clone();
    next.seq = 6;
    c.event(&r.policy().key.attempt, &next, 101)?;
    w.fault = Some(Box::new(|sync| {
        if sync {
            Err(std::io::Error::other("sync"))
        } else {
            Ok(())
        }
    }));
    assert_eq!(w.step(201), Err(Error::Storage));
    assert_eq!(fs::read(path)?, confirmed);
    let idx = scan(&r)?;
    assert_eq!((idx.summary.last, idx.summary.events), (Some(5), None));
    assert!(!idx.validation.damaged[0]);
    r.expire(9999)?;
    Ok(())
}
#[test]
fn blocked_a_does_not_serialize_b_or_control() -> Result<()> {
    let budget = pool();
    let (a, mut ca, mut wa) = begin("blocked", &budget)?;
    let (b, _cb, mut wb) = begin("free", &budget)?;
    let pending = ca.pending()?.events;
    let (entered, wait) = mpsc::channel();
    let (release, resume) = mpsc::channel();
    wa.fault = Some(Box::new(move |sync| {
        if !sync {
            entered.send(()).map_err(std::io::Error::other)?;
            resume.recv_timeout(TIMEOUT).map_err(std::io::Error::other)?;
        }
        Ok(())
    }));
    let worker = std::thread::spawn(move || wa.step(100));
    wait.recv_timeout(TIMEOUT).map_err(|_| Error::Stopped)?;
    assert_eq!(budget.usage().io, 1);
    assert_eq!(
        ca.pending()?,
        Pending {
            events: 0,
            text: 0,
            writing: pending
        }
    );
    ca.end_events(End::Complete, Some("failed".into()))?;
    let source = a.directory().join("independent");
    {
        let mut file = File::create_new(&source)?;
        file.write_all(b"control")?;
        file.sync_all()?;
    }
    assert!(matches!(wb.step(100)?, Step::Confirmed { through: 5, .. }));
    assert_eq!(fs::read(&source)?, b"control");
    release.send(()).map_err(|_| Error::Stopped)?;
    assert!(matches!(
        worker.join().map_err(|_| Error::Stopped)??,
        Step::Confirmed { through: 5, .. }
    ));
    assert_eq!(budget.usage().io, 0);
    fs::remove_file(source)?;
    a.expire(9999)?;
    b.expire(9999)?;
    Ok(())
}

#[path = "../../b5/pressure/blocked.rs"]
mod blocked;
