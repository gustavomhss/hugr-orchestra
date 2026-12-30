//! The replay window, capture and marker receive the same first native read.

use super::*;
use crate::execution::{Custody, Stage, private::tests::fixture};
use std::time::Duration;

#[tokio::test]
async fn c1_1b_first_block() {
    tokio::time::timeout(Duration::from_secs(30), async {
        let mut custody = Custody::new(Stage {
            owner: 1,
            obligation: 1,
            position: 0,
        });
        let streams = custody.streams();
        let marker = streams.mark(Stream::Stdout, &[0, 255, 65]).expect("marker");
        let mut cursor = streams.cursor(0);
        let mut cmd = fixture();
        cmd.arg("out=\\x00\\xffA").arg("exit=0");
        let child = custody.begin().expect("admitted").spawn(&cmd).expect("spawn");
        assert!(child.wait().await.expect("root").success());
        streams.ended().await;
        let capture = streams.capture(Stream::Stdout);
        assert!(capture.complete);
        assert_eq!(capture.data, [0, 255, 65]);
        assert_eq!(marker.wait().await, Some(true));
        let mut replay = Vec::new();
        while let Some(block) = cursor.next().await {
            assert_eq!(block.missing, 0);
            replay.extend_from_slice(&block.data);
        }
        assert_eq!(replay, capture.data);
        child.stop(None).await.expect("cleanup");
        assert!(custody.wait_cleanup().await.is_some());
    })
    .await
    .expect("incomplete capture");
}

#[tokio::test]
async fn slow_cursor_loses_only_its_own_prefix_and_marker_survives_truncation() {
    let streams = Streams::new();
    assert!(streams.limits(2, 2));
    let marker = streams.mark(Stream::Stdout, b"ababc").expect("marker");
    let mut slow = streams.cursor(0);
    streams.start();
    assert!(streams.mark(Stream::Stderr, b"late").is_err());
    for data in [b"ababa".as_slice(), b"bc".as_slice()] {
        streams.push(Stream::Stdout, data.into());
    }
    for _ in 0..ITEMS {
        streams.push(Stream::Stderr, Arc::from([1]));
    }
    streams.finish(true);
    assert_eq!(marker.observed(), Some(true));
    let prefix = streams.capture(Stream::Stdout);
    assert_eq!(prefix.data, b"ab");
    assert_eq!(prefix.dropped, 5);
    let first = slow.next().await.expect("retained");
    assert_eq!(first.missing, 7);
    let mut fast = streams.cursor(first.position);
    assert_eq!(fast.next().await.expect("current").missing, 0);
    assert_eq!(streams.state().window.len(), ITEMS);
}

#[test]
fn interrupted_observation_is_not_absence() {
    let streams = Streams::new();
    let marker = streams.mark(Stream::Stdout, b"ready").expect("marker");
    streams.incomplete(Stream::Stdout);
    streams.finish(true);
    assert_eq!(marker.observed(), None);
    assert!(!streams.capture(Stream::Stdout).complete);
}

#[test]
fn pipeline_diagnostic_keeps_only_the_tail_across_reads() {
    let streams = Streams::new();
    streams.diagnostic_tail(4);
    streams.start();
    for block in [b"ab".as_slice(), b"cd", b"ef"] {
        streams.push(Stream::Stderr, block.into());
    }
    assert_eq!(streams.capture(Stream::Stderr).data, b"cdef");
    streams.push(Stream::Stderr, b"12345678".as_slice().into());
    streams.finish(true);
    let tail = streams.capture(Stream::Stderr);
    assert_eq!(tail.data, b"5678");
    assert_eq!(tail.dropped, 10);
    assert!(!tail.complete);
    assert!(!streams.overflowed());
}

#[tokio::test]
async fn replay_resumes_inside_one_source_without_recounting_other_sources() {
    let streams = Streams::new();
    streams.start();
    let bytes: Arc<[u8]> = b"abc".as_slice().into();
    streams.push(Stream::Stderr, b"skip".as_slice().into());
    streams.push(Stream::Stdout, bytes.clone());
    streams.push(Stream::Stderr, b"other".as_slice().into());
    streams.push(Stream::Stdout, b"def".as_slice().into());
    streams.finish(true);

    assert!(streams.resume_cursor(15).is_some());
    assert!(streams.resume_cursor(16).is_none());
    let mut first = streams.reader(Stream::Stdout, 0).expect("first");
    let block = first.next().await.expect("first data");
    assert!(Arc::ptr_eq(&block.data, &bytes));
    assert_eq!((block.position, block.missing), (0, 0));
    assert_eq!(first.position(), 3);
    let mut partial = streams.reader(Stream::Stdout, 2).expect("partial");
    let tail = partial.next().await.expect("suffix");
    assert_eq!(&*tail.data, b"c");
    assert_eq!((tail.position, tail.missing), (2, 0));
    for mut cursor in [first, partial, streams.reader(Stream::Stdout, 3).expect("resume")] {
        let block = cursor.next().await.expect("second data");
        assert_eq!(&*block.data, b"def");
        assert_eq!((block.position, block.missing, cursor.position()), (3, 0, 6));
        assert!(cursor.next().await.is_none());
    }
    assert!(streams.reader(Stream::Stdout, 7).is_none());
    assert!(streams.reader(Stream::Stderr, 9).is_some());
}

#[tokio::test]
async fn replay_reports_only_local_loss_including_an_entirely_evicted_suffix() {
    let streams = Streams::new();
    streams.start();
    streams.push(Stream::Stdout, b"abc".as_slice().into());
    streams.push(Stream::Stderr, b"ignored".as_slice().into());
    for _ in 0..ITEMS {
        streams.push(Stream::Stderr, Arc::from([1]));
    }
    let mut live = streams.reader(Stream::Stdout, 1).expect("live");
    let gap = tokio::time::timeout(Duration::from_secs(2), live.next())
        .await
        .expect("gap visible before EOF")
        .expect("gap");
    assert_eq!((gap.position, gap.missing), (3, 2));
    assert!(gap.data.is_empty());
    let behind = streams.reader(Stream::Stdout, 0).expect("behind");
    streams.push(Stream::Stdout, b"de".as_slice().into());
    streams.finish(true);
    for (mut cursor, lost) in [(live, 0), (behind, 3)] {
        let next = cursor.next().await.expect("retained");
        assert_eq!((next.position, next.missing), (3, lost));
        assert_eq!(&*next.data, b"de");
        assert_eq!(cursor.position(), 5);
        assert!(cursor.next().await.is_none());
    }
}

#[tokio::test]
async fn terminal_gap_without_retained_bytes_is_reported_once() {
    let streams = Streams::new();
    streams.start();
    streams.push(Stream::Pty, vec![0; WINDOW as usize + 1].into());
    streams.finish(true);
    let mut tty = streams.reader(Stream::Pty, 1).expect("tty");
    let gap = tty.next().await.expect("terminal loss");
    assert!(gap.data.is_empty());
    assert_eq!(
        (gap.missing, gap.position, tty.position()),
        (WINDOW, WINDOW + 1, WINDOW + 1)
    );
    assert!(tty.next().await.is_none());
}
