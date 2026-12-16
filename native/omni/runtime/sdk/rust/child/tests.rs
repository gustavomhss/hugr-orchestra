//! One relocated producer and one shared waiter for terminal, pipes and pipeline.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
use super::*;
use crate::pipeline::{PipelineOptions, Stage};
use std::{
    task::{Context as Task, Poll, Wake, Waker},
    time::Instant,
};

struct Signal(std::thread::Thread);
impl Wake for Signal {
    fn wake(self: Arc<Self>) {
        self.0.unpark();
    }
}

fn finish<F: Future>(future: F) -> F::Output {
    let mut task = std::pin::pin!(future);
    let waker = Waker::from(Arc::new(Signal(std::thread::current())));
    let mut cx = Task::from_waker(&waker);
    let end = Instant::now() + Duration::from_secs(30);
    loop {
        if let Poll::Ready(value) = task.as_mut().poll(&mut cx) {
            return value;
        }
        std::thread::park_timeout(
            end.checked_duration_since(Instant::now())
                .expect("missing SDK completion"),
        );
    }
}

fn client() -> (Client, String) {
    let runner = std::env::current_exe().unwrap();
    let dir = runner.parent().and_then(std::path::Path::parent).unwrap();
    let path = |name: &str| {
        dir.join(format!("{name}{}", std::env::consts::EXE_SUFFIX))
            .to_str()
            .unwrap()
            .to_owned()
    };
    (
        Client::with_supervisor(&path("hugr-fabric-supervisor")).unwrap(),
        path("omni-fixture"),
    )
}

#[test]
fn one_context_preserves_binary_input_and_two_stage_failures() {
    let (client, fixture) = client();
    let stages = [
        Stage::new(&fixture, &["cat", "err=first", "exit=7"]),
        Stage::new(&fixture, &["cat", "exit=2"]),
    ];
    let data = b"\0\xff";
    let pipeline = client
        .pipe(
            &stages,
            PipelineOptions {
                input: Some(data),
                binary: true,
                ..Default::default()
            },
        )
        .unwrap();
    let child = client
        .spawn(
            &fixture,
            &["cat"],
            SpawnOptions {
                mode: Mode::Pipe,
                binary: true,
                ..Default::default()
            },
        )
        .unwrap();
    let info = child.info().unwrap();
    assert!(!info.terminal && !info.tree_id.is_empty());
    assert!(finish(child.processes()).unwrap().iter().any(|p| p.pid == info.pid));
    let mut cursor = child.chunks().unwrap();
    finish(child.write(data)).unwrap();
    finish(child.close_stdin()).unwrap();
    let mut output = Vec::new();
    while let Some(block) = finish(cursor.next()).unwrap() {
        assert_eq!(block.stream, c::STREAM_STDOUT);
        assert_eq!(block.lost_before, None);
        output.extend(block.data);
    }
    assert_eq!(output, data);
    assert!(finish(child.wait()).unwrap().success());
    assert!(finish(child.stop(None)).unwrap().success());
    let report = finish(pipeline).unwrap();
    assert!(!report.success());
    assert_eq!(report.stdout.as_deref(), Some(&data[..]));
    assert_eq!(report.stages[0].stderr.as_deref(), Some(b"first".as_slice()));
    assert_eq!(report.stages[0].root.as_ref().unwrap().code, Some(7));
    assert_eq!(report.stages[1].root.as_ref().unwrap().code, Some(2));
}

#[test]
fn abandoning_a_wait_preserves_the_pending_block() {
    let (client, fixture) = client();
    let child = client
        .spawn(
            &fixture,
            &["cat"],
            SpawnOptions {
                mode: Mode::Pipe,
                binary: true,
                ..Default::default()
            },
        )
        .unwrap();
    let mut cursor = child.chunks().unwrap();
    {
        // No bytes are possible before we write. Drop the waiter after submission.
        let mut first = std::pin::pin!(cursor.next());
        let mut cx = Task::from_waker(Waker::noop());
        assert!(first.as_mut().poll(&mut cx).is_pending());
    }
    finish(child.write(b"x")).unwrap();
    finish(child.close_stdin()).unwrap();
    let block = finish(cursor.next()).unwrap().unwrap();
    assert_eq!(block.data, b"x");
    assert!(finish(cursor.next()).unwrap().is_none());
    assert!(finish(child.wait()).unwrap().success());
    assert!(finish(child.stop(None)).unwrap().success());
}

#[test]
fn pty_and_capture_keep_actual_evidence() {
    let (client, fixture) = client();
    let terminal = client
        .spawn(
            &fixture,
            &["out=marker\\n", "hang"],
            SpawnOptions {
                mode: Mode::Terminal { cols: 80, rows: 24 },
                ..Default::default()
            },
        )
        .unwrap();
    assert!(terminal.info().unwrap().terminal);
    let mut chunks = terminal.chunks().unwrap();
    finish(async {
        let mut bytes = Vec::new();
        while !bytes.windows(6).any(|w| w == b"marker") {
            let block = chunks.next().await.unwrap().unwrap();
            assert_eq!(block.stream, c::STREAM_PTY);
            bytes.extend(block.data);
            assert!(bytes.len() < 65536, "missing PTY marker");
        }
    });
    terminal.resize(90, 30).unwrap();
    finish(terminal.stop(Some(Duration::ZERO))).unwrap();
    let op = client
        .pipe(
            &[Stage::new(&fixture, &["out=abcdef"])],
            PipelineOptions {
                max_output_bytes: Some(2),
                ..Default::default()
            },
        )
        .unwrap();
    let report = finish(op).unwrap();
    assert_eq!(report.stdout.as_deref(), Some(b"ab".as_slice()));
    assert!(matches!(
        report.error,
        Some(Error::Operation {
            code: c::ERROR_OUTPUT_LIMIT,
            ..
        })
    ));
}
