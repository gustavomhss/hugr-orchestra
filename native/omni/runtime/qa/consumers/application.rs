//! External consumer, compiled in a clean Cargo project outside the checkout.
use std::time::Duration;

#[cfg(feature = "core")]
fn main() {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .build()
        .unwrap();
    let mut command = hugr_fabric::Command::new(std::env::args().nth(1).unwrap());
    command.arg("out=ok").timeout(Duration::from_secs(15));
    let result = runtime.block_on(command.run()).unwrap();
    assert!(result.exit.success());
    assert_eq!(result.stdout.to_string(), "ok");
}

#[cfg(not(feature = "core"))]
fn finish<F: Future>(future: F) -> F::Output {
    use std::sync::Arc;
    use std::task::{Context, Poll, Wake, Waker};
    use std::time::Instant;
    struct Signal(std::thread::Thread);
    impl Wake for Signal {
        fn wake(self: Arc<Self>) {
            self.0.unpark();
        }
    }
    let mut future = std::pin::pin!(future);
    let waker = Waker::from(Arc::new(Signal(std::thread::current())));
    let mut cx = Context::from_waker(&waker);
    let end = Instant::now() + Duration::from_secs(20);
    loop {
        if let Poll::Ready(outcome) = future.as_mut().poll(&mut cx) {
            return outcome;
        }
        std::thread::park_timeout(end.checked_duration_since(Instant::now()).expect("missing completion"));
    }
}

#[cfg(not(feature = "core"))]
fn main() {
    use fabric_runtime_sdk::{Client, Error, Options, raw};

    #[cfg(feature = "additional")]
    fn other() {
        unsafe extern "C" {
            fn independent_sum(a: u32, b: u32) -> u32;
        }
        // SAFETY: both independent test archives provide the same C function on u32 values.
        assert_eq!(unsafe { independent_sum(10, 32) }, 42);
    }
    #[cfg(not(feature = "additional"))]
    fn other() {}

    other();
    let mut args = std::env::args().skip(1);
    let program = args.next().unwrap();
    let client = Client::connect().unwrap();
    #[cfg(feature = "transitive")]
    second::accept(&client);
    // No amount of knowledge of the origin name installs a host grant.
    assert!(matches!(
        finish(client.origin("origin")),
        Err(Error::Operation {
            code: raw::ERROR_BINDING_REQUIRED,
            ..
        })
    ));
    if program == "--host" {
        let mode = args.next().unwrap();
        let generation = args.next().unwrap().parse::<u64>().unwrap();
        let key = if mode == "wrong-key" {
            "unrelated"
        } else {
            "migration-042"
        };
        if mode == "stop" {
            let _ = finish(client.stop_host("origin", key, generation));
            return;
        }
        let expected = if mode == "stale" { generation - 1 } else { generation };
        let r = finish(client.observe_host("origin", key, expected)).unwrap().unwrap();
        assert_eq!(r.started, Some(true));
        eprintln!("{} {} {:?} {} {:?}", r.owner, r.obligation, r.debit, r.live, r.outcome);
        return;
    }
    let run = client.run(&program, &["out=ok"], Options::default()).unwrap();
    let outcome = finish(run).unwrap();
    assert!(outcome.success());
    assert_eq!(outcome.stdout, b"ok");
    let limits = Options {
        max_output_bytes: Some(2),
        binary: true,
        ..Options::default()
    };
    let failure = finish(client.run(&program, &["out=abcdef"], limits).unwrap());
    assert!(matches!(failure,
        Err(Error::Operation { code: raw::ERROR_OUTPUT_LIMIT, partial: Some(capture), .. })
        if capture.stdout == b"ab"
    ));
    // Abandon a pending observation before the producer can emit any bytes.
    use fabric_runtime_sdk::child::{Mode, SpawnOptions};
    let child = client
        .spawn(
            &program,
            &["cat"],
            SpawnOptions {
                mode: Mode::Pipe,
                ..Default::default()
            },
        )
        .unwrap();
    let mut cursor = child.chunks().unwrap();
    {
        let mut next = std::pin::pin!(cursor.next());
        assert!(
            next.as_mut()
                .poll(&mut std::task::Context::from_waker(std::task::Waker::noop()))
                .is_pending()
        );
    }
    finish(child.write(b"x")).unwrap();
    finish(child.close_stdin()).unwrap();
    assert_eq!(finish(cursor.next()).unwrap().unwrap().data, b"x");
    assert!(finish(cursor.next()).unwrap().is_none());
    assert!(finish(child.wait()).unwrap().success());
    assert!(finish(child.stop(None)).unwrap().success());
    other();
}
