use crate::{WINDOWS, open};
use fabric_intelligence::Access;
use fabric_intelligence::artifacts::verify::{Error, Opening, Usage, Version};
use fabric_intelligence::read::trace::{Artifact, Detail};
use std::{
    cell::Cell,
    fs::{self, File},
    io,
    sync::mpsc::sync_channel,
    time::Duration,
};

const REPORT: &[u8] = include_bytes!("../../../../contracts/fixtures/report.txt");

fn version(artifact: &Artifact) -> Version<'_> {
    Version {
        origin: "local",
        target: "win-1",
        session: "checkout-1",
        execution: "run-win",
        artifact,
    }
}

#[test]
fn open_only_the_bound_bytes() {
    let trace = open(WINDOWS);
    let Detail::Artifact(a) = &trace.events()[4].detail else {
        panic!("missing report")
    };
    let v = version(a);
    let dir = std::env::temp_dir();
    let mut op = Opening {
        directory: &dir,
        limit: 5,
        binding: Some(v),
    };
    let mut stats = Usage::default();
    let mut result = vec![];
    op.deliver(
        v,
        || Access::Allowed,
        || Ok(REPORT),
        |chunk| {
            result.extend_from_slice(chunk);
            Ok(())
        },
        &mut stats,
    )
    .unwrap();
    assert_eq!(result, b"hello");
    assert_eq!((stats.read, stats.staged, stats.delivered), (5, 5, 5));
    for bytes in [b"jello".as_slice(), b"hell", b"hello!", b"hello!!!!"] {
        let err = op.deliver(
            v,
            || Access::Allowed,
            || Ok(bytes),
            |_| panic!("unverified bytes"),
            &mut stats,
        );
        assert_eq!(err, Err(Error::Changed));
        assert_eq!(stats.delivered, 0);
        assert!(stats.read <= 6 && stats.staged <= 5);
    }
    for binding in [
        None,
        Some(Version {
            execution: "run-linux",
            ..v
        }),
        Some(Version { session: "new", ..v }),
    ] {
        op.binding = binding;
        assert_eq!(
            op.deliver(v, || Access::Allowed, never, |_| unreachable!(), &mut stats),
            Err(Error::Unbound)
        );
    }
    op.binding = Some(v);
    op.limit = 4;
    assert_eq!(
        op.deliver(v, || Access::Allowed, never, |_| unreachable!(), &mut stats),
        Err(Error::Limit)
    );
}

fn never() -> io::Result<File> {
    panic!("content should not have been opened")
}

#[test]
fn reauthorize_each_participant_before_access_and_after_hashing() {
    let t = open(WINDOWS);
    let Detail::Artifact(a) = &t.events()[4].detail else {
        panic!("missing report")
    };
    let v = version(a);
    let dir = std::env::temp_dir();
    let op = Opening {
        directory: &dir,
        limit: a.bytes,
        binding: Some(v),
    };
    let mut usage = Usage::default();
    op.deliver(v, || Access::Allowed, || Ok(REPORT), |_| Ok(()), &mut usage)
        .unwrap();
    for (access, error) in [(Access::Denied, Error::Denied), (Access::Reconnect, Error::Reconnect)] {
        assert_eq!(
            op.deliver(v, || access, never, |_| unreachable!(), &mut usage),
            Err(error)
        );
        assert_eq!(usage.read, 0);
    }
    let authorized = Cell::new(true);
    let result = op.deliver(
        v,
        || {
            if authorized.replace(false) {
                Access::Allowed
            } else {
                Access::Denied
            }
        },
        || Ok(REPORT),
        |_| unreachable!(),
        &mut usage,
    );
    assert_eq!(result, Err(Error::Denied));
    assert_eq!((usage.read, usage.delivered), (5, 0));
}

#[test]
fn replacing_the_path_cannot_substitute_bytes() {
    let t = open(WINDOWS);
    let Detail::Artifact(a) = &t.events()[4].detail else {
        panic!("missing report")
    };
    let v = version(a);
    let dir = std::env::temp_dir().join(format!("fabric-verify-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let path = dir.join("report.txt");
    fs::write(&path, REPORT).unwrap();
    let op = Opening {
        directory: &dir,
        limit: 5,
        binding: Some(v),
    };
    let (verified, ready) = sync_channel(1);
    let (swapped, finished) = sync_channel(1);
    let timeout = Duration::from_secs(10);
    let mut result = vec![];
    std::thread::scope(|scope| {
        let path = &path;
        scope.spawn(move || {
            ready.recv_timeout(timeout).unwrap();
            fs::remove_file(path).unwrap();
            fs::write(path, b"jello").unwrap();
            swapped.send(()).unwrap();
        });
        let checks = Cell::new(0);
        op.deliver(
            v,
            || {
                let current = checks.get();
                checks.set(current + 1);
                if current == 1 {
                    verified.send(()).unwrap();
                    finished.recv_timeout(timeout).unwrap();
                }
                Access::Allowed
            },
            || File::open(path),
            |b| {
                result.extend_from_slice(b);
                Ok(())
            },
            &mut Usage::default(),
        )
        .unwrap();
    });
    assert_eq!(result, REPORT);
    assert_eq!(fs::read(&path).unwrap(), b"jello");
    fs::remove_file(path).unwrap();
    fs::remove_dir(dir).unwrap();
}

#[test]
fn revocation_between_blocks_stops_delivery() {
    use sha2::{Digest, Sha256};
    let bytes = vec![42u8; 32_769];
    let a = Artifact {
        id: "large".into(),
        bytes: bytes.len() as u64,
        sha256: format!("{:x}", Sha256::digest(&bytes)),
    };
    let v = version(&a);
    let op = Opening {
        directory: &std::env::temp_dir(),
        limit: a.bytes,
        binding: Some(v),
    };
    let mut usage = Usage::default();
    let permission = Cell::new(Access::Allowed);
    let mut received = 0;
    let result = op.deliver(
        v,
        || permission.get(),
        || Ok(bytes.as_slice()),
        |chunk| {
            received += chunk.len();
            permission.set(Access::Denied);
            Ok(())
        },
        &mut usage,
    );
    assert_eq!(result, Err(Error::Denied));
    assert_eq!((usage.read, usage.staged), (a.bytes, a.bytes));
    assert_eq!(usage.delivered, received as u64);
    assert_eq!(received, 16 * 1024);
}
