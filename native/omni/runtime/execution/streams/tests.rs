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
