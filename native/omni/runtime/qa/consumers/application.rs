//! Standalone application for the native musl consumer matrix only.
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
fn main() {
    use fabric_runtime_sdk::{Client, Options};
    use std::sync::Arc;
    use std::task::{Context, Poll, Wake, Waker};
    use std::time::Instant;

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

    struct Signal(std::thread::Thread);
    impl Wake for Signal {
        fn wake(self: Arc<Self>) {
            self.0.unpark();
        }
    }

    other();
    let program = std::env::args().nth(1).unwrap();
    let client = Client::connect().unwrap();
    #[cfg(feature = "transitive")]
    second::accept(&client);
    let run = client.run(&program, &["out=ok"], Options::default()).unwrap();
    let mut future = std::pin::pin!(run);
    let waker = Waker::from(Arc::new(Signal(std::thread::current())));
    let mut cx = Context::from_waker(&waker);
    let end = Instant::now() + Duration::from_secs(15);
    let outcome = loop {
        if let Poll::Ready(outcome) = future.as_mut().poll(&mut cx) {
            break outcome.unwrap();
        }
        std::thread::park_timeout(end.checked_duration_since(Instant::now()).expect("missing completion"));
    };
    assert!(outcome.success());
    assert_eq!(outcome.stdout, b"ok");
    other();
}
