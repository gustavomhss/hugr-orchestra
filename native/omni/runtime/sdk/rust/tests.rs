//! Exercise the private slice internally while keeping public negotiation fail-closed.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use super::*;
use std::{
    sync::Arc,
    task::{Context, Poll, Wake, Waker},
    time::Instant,
};

struct Notify(std::thread::Thread);
impl Wake for Notify {
    fn wake(self: Arc<Self>) {
        self.0.unpark();
    }
}

fn finish(run: Run) -> Result<Output, Error> {
    let mut operation = std::pin::pin!(run);
    let waker = Waker::from(Arc::new(Notify(std::thread::current())));
    let mut context = Context::from_waker(&waker);
    let end = Instant::now() + Duration::from_secs(30);
    loop {
        if let Poll::Ready(value) = operation.as_mut().poll(&mut context) {
            return value;
        }
        let remaining = end
            .checked_duration_since(Instant::now())
            .expect("missing ABI completion");
        std::thread::park_timeout(remaining);
    }
}

#[test]
fn all_slots_are_present_but_unqualified_managed_behavior_blocks_negotiation() {
    assert!(fabric_runtime_abi::review_table().complete());
    assert!(matches!(
        Client::connect(),
        Err(Error::Status(raw::STATUS_INCOMPATIBLE_ABI))
    ));
}

#[test]
fn private_slice_delivers_bytes_direct_error_and_partial_in_one_context() {
    let runner = std::env::current_exe().expect("runner");
    let dir = runner
        .parent()
        .and_then(std::path::Path::parent)
        .expect("target profile");
    let binary = |name: &str| dir.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
    let supervisor = binary("hugr-fabric-supervisor");
    let fixture = binary("omni-fixture");
    let fixture = fixture.to_str().expect("fixture path");
    let client = Client::open(
        fabric_runtime_abi::review_table(),
        Some(supervisor.to_str().expect("supervisor path")),
    )
    .expect("context");
    let run = client
        .run(
            fixture,
            &["out=\\x00\\xff", "exit=42"],
            Options {
                binary: true,
                ..Default::default()
            },
        )
        .expect("submit");
    let partial = client
        .run(
            fixture,
            &["out=abcdef"],
            Options {
                max_output_bytes: Some(3),
                ..Default::default()
            },
        )
        .expect("submit partial");
    let output = finish(run).expect("completion");
    assert_eq!(output.stdout, vec![0, 255]);
    assert_eq!(output.code, Some(42));
    assert!(!output.success());
    let failure = finish(partial).expect_err("capture exceeded");
    let Error::Operation { code, partial, .. } = failure else {
        panic!("missing operational error")
    };
    assert_eq!(code, raw::ERROR_OUTPUT_LIMIT);
    assert_eq!(partial.expect("captured prefix").stdout, b"abc");
    let missing = client
        .run("does-not-exist-hugr-abi-4d", &[], Options::default())
        .expect("submit");
    assert!(matches!(
        finish(missing),
        Err(Error::Operation {
            code: raw::ERROR_NOT_FOUND,
            partial: None,
            ..
        })
    ));
    let cancelled = client.run(fixture, &["hang"], Options::default()).expect("submit hang");
    cancelled.cancel().expect("request cancellation");
    assert!(matches!(
        finish(cancelled),
        Err(Error::Operation {
            code: raw::ERROR_ABORTED,
            ..
        })
    ));
}
