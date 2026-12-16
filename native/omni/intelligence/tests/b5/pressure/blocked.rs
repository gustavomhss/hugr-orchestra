//! The Recorder worker is inside its write. No timing assumptions about disk latency.
use super::*;
use crate::{
    Access,
    artifacts::{
        delivery as files,
        verify::{Usage as Work, Version},
    },
    live::{Grant, readers::Readers, source::Stream},
    read::trace::Detail,
    source::Block,
};
struct Caller;
impl files::Authority for Caller {
    fn now(&self) -> u64 {
        1
    }
    fn check(&self, _: Version<'_>, _: files::Action<'_>) -> Access {
        Access::Allowed
    }
}
fn failure<T>(_: T) -> Error {
    Error::Invalid
}

#[test]
fn control_and_delivery_while_writer_and_reader_stall() -> Result<()> {
    let budget = pool();
    let (r, mut capture, mut writer) = begin("b5", &budget)?;
    let (entered, wait) = mpsc::channel();
    let (release, resume) = mpsc::channel();
    writer.fault = Some(Box::new(move |sync| {
        if !sync {
            entered.send(()).map_err(std::io::Error::other)?;
            resume.recv_timeout(TIMEOUT).map_err(std::io::Error::other)?;
        }
        Ok(())
    }));
    let worker = std::thread::spawn(move || writer.step(100));
    wait.recv_timeout(TIMEOUT).map_err(failure)?;
    assert!(capture.pending()?.writing > 0);
    let dir = r.directory();
    let private = dir.join("private");
    let builder = fs::DirBuilder::new();
    #[cfg(unix)]
    let builder = {
        use std::os::unix::fs::DirBuilderExt;
        let mut b = builder;
        b.mode(0o700);
        b
    };
    builder.create(&private)?;
    let source = dir.join("work");
    fs::write(&source, b"hello")?;
    {
        let t = Trace::read(
            &include_bytes!("../../../../contracts/fixtures/windows-failure.json")[..],
            65536,
        )
        .map_err(failure)?;
        let Detail::Artifact(artifact) = &t.events()[4].detail else {
            return Err(Error::Invalid);
        };
        let version = Version {
            origin: "origin",
            target: "win-1",
            session: "checkout-1",
            execution: "105",
            artifact,
        };
        let depot = files::Depot::new(&private, budget.clone()).map_err(failure)?;
        let target = depot.target(dir, true).map_err(failure)?;
        let mut work = Work::default();
        let asset = depot
            .preserve(
                version,
                Some(files::Finalized {
                    binding: version,
                    source: &source,
                    until: 100,
                }),
                files::Retention::Copy { limit: 5, until: 200 },
                &Caller,
                &mut work,
            )
            .map_err(failure)?;
        fs::write(&source, b"other")?;
        let outputs = [files::Output {
            asset: &asset,
            name: "result",
            version,
        }];
        let batch = target.prepare(&outputs, &Caller, &mut work).map_err(failure)?;
        assert_eq!(budget.usage().io, 2);
        assert!(matches!(
            target.prepare(&outputs, &Caller, &mut work),
            Err(files::Error::Limit)
        ));
        assert_eq!(work.read, 0);
        let a = &r.policy().key.attempt;
        let g = Grant {
            group: 1,
            access: Access::Allowed,
        };
        let _slots = budget.memory(8192)?;
        let mut pool = Readers::new(a.clone(), Channel::Stdout, 2, 4096).map_err(failure)?;
        let slow = pool.join(g).map_err(failure)?;
        let fast = pool.join(g).map_err(failure)?;
        assert!(pool.join(g).is_err());
        for i in 0..256 {
            let bytes = [i as u8; 4096];
            let b = Block {
                attempt: a,
                channel: Channel::Stdout,
                id: i + 1,
                start: i * 4096,
                data: &bytes,
                lost_before: Some(0),
                dropped: Some(0),
                end: End::Unknown,
            };
            assert_eq!(pool.queue(slow, g, &b).map_err(failure)?, i == 0);
            assert!(pool.queue(fast, g, &b).map_err(failure)?);
            let chunk = pool.pending(fast, g).map_err(failure)?.ok_or(Error::Invalid)?;
            assert_eq!(chunk.bytes, bytes);
            let receipt = chunk.receipt;
            pool.ack(fast, g, receipt).map_err(failure)?;
        }
        let mut control = Stream::new(g).map_err(failure)?;
        control.publish(control.ticket(), 1, "stop").map_err(failure)?;
        assert_eq!(control.last(g).map_err(failure)?, Some((1, &"stop")));
        assert_eq!(pool.usage(), (8192, 4096));
        capture.end_events(End::Complete, Some("failed".into()))?;
        let delivered = batch.publish(&Caller, |_, _| true);
        assert_eq!(delivered.effects, [files::Effect::Published]);
        assert_eq!(fs::read(dir.join("result"))?, b"hello");
        assert_eq!(budget.usage().io, 1);
        assert!(capture.pending()?.writing > 0);
        pool.leave(slow);
        pool.leave(fast);
        assert_eq!(pool.usage(), (0, 0));
    }
    release.send(()).map_err(failure)?;
    assert!(matches!(
        worker.join().map_err(failure)??,
        Step::Confirmed { through: 5, .. }
    ));
    fs::remove_file(source)?;
    fs::remove_file(dir.join("result"))?;
    fs::remove_dir(private)?;
    r.expire(9999)?;
    drop((r, capture));
    assert_eq!(budget.usage(), Usage::default());
    Ok(())
}
