//! WP-H H7b, backpressure: an attached consumer that falls behind holds the writer back instead of losing
//! output, and ending the output or detaching lets the writer go.

use std::sync::mpsc::RecvTimeoutError;
use std::time::Duration;

use super::super::queue::ATTACHED;
use super::super::{Pumps, Source};
use super::{MIB, bounded, bytes, child, done, feed, losses, pattern, pipe, runtime, until};
use crate::types::Stream;

/// 40 MiB into a consumer that has not read yet: the queue fills to the 16 MiB budget and the writer waits
/// (it has not finished); once the consumer reads, every byte arrives in order with no gap and nothing dropped.
#[test]
fn a_full_stream_holds_the_writer_back_and_loses_nothing() {
    let rt = runtime();
    let (pumps, out, err) = child(&rt, false);
    drop(err);
    pumps.hold();
    let mut output = pumps.output().unwrap();
    let data = pattern(40 * MIB);
    let writer = feed(out, data.clone());
    let shared = &pumps.shared;
    until(|| shared.queued(0) + 64 * 1024 > ATTACHED);
    // Held: the reader waits for room, so the writer is stuck on a full pipe.
    assert!(matches!(
        writer.recv_timeout(Duration::from_millis(200)),
        Err(RecvTimeoutError::Timeout)
    ));
    assert_eq!(pumps.dropped().stdout, 0);
    let mut chunks = Vec::new();
    let read = async {
        let mut got = 0;
        while got < data.len() {
            let chunk = output.next().await.unwrap().unwrap();
            got += bytes(std::slice::from_ref(&chunk)).len();
            chunks.push(chunk);
        }
    };
    bounded(&rt, read);
    drop(done(writer));
    assert_eq!(bytes(&chunks), data);
    assert!(losses(&chunks).iter().all(|&l| l == 0), "a gap under backpressure");
    assert_eq!(pumps.dropped().stdout, 0);
}

/// The tree is stopped (`end()`) while the writer is held: the reader lets go and drops as usual, so nothing
/// waits for a consumer that does not read.
#[test]
fn ending_the_output_releases_a_held_writer() {
    let rt = runtime();
    let (pumps, out, err) = child(&rt, false);
    drop(err);
    pumps.hold();
    let _output = pumps.output().unwrap();
    let writer = feed(out, pattern(40 * MIB));
    let shared = &pumps.shared;
    until(|| shared.queued(0) + 64 * 1024 > ATTACHED);
    pumps.end();
    drop(done(writer));
    bounded(&rt, pumps.ended());
    assert!(
        pumps.dropped().stdout > 0,
        "past the budget, the rest is dropped once the output ended"
    );
}

/// The consumer detaches while the writer is held: the writer goes on, and the rest is dropped.
#[test]
fn detaching_releases_a_held_writer() {
    let rt = runtime();
    let (pumps, out, err) = child(&rt, false);
    drop(err);
    pumps.hold();
    let output = pumps.output().unwrap();
    let writer = feed(out, pattern(40 * MIB));
    let shared = &pumps.shared;
    until(|| shared.queued(0) + 64 * 1024 > ATTACHED);
    drop(output);
    drop(done(writer));
    assert!(pumps.dropped().stdout >= ATTACHED as u64);
}

/// Without a claim, backpressure changes nothing: the unattached budget applies and the writer never waits.
#[test]
fn with_no_consumer_the_usual_budget_applies() {
    let rt = runtime();
    let (pumps, out, err) = child(&rt, false);
    drop(err);
    pumps.hold();
    drop(done(feed(out, pattern(20 * MIB))));
    bounded(&rt, pumps.ended());
    assert!(pumps.dropped().stdout > 0);
}

/// The writers are already live when the pumps start. Both readers must start with the same reserved binary
/// consumer, not an unattached budget; neither writer can finish until that consumer reads.
#[test]
fn preclaimed_pumps_hold_both_live_writers_before_first_read() {
    let rt = runtime();
    let ((out, out_w), (err, err_w)) = (pipe(), pipe());
    let stdout = pattern(20 * MIB);
    let stderr = pattern(33 * MIB + 17);
    let writer_out = feed(out_w, stdout.clone());
    let writer_err = feed(err_w, stderr.clone());
    let source = Source::Pipes {
        stdout: out,
        stderr: Some(err),
    };
    let (pumps, mut output) = Pumps::start_with_output(rt.handle(), source).unwrap();
    assert!(pumps.output().is_err());
    assert!(pumps.lines().is_err());
    assert_eq!(pumps.dropped().stdout, 0);
    assert_eq!(pumps.dropped().stderr, 0);
    let shared = &pumps.shared;
    until(|| (0..2).all(|slot| shared.queued(slot) + 64 * 1024 > ATTACHED));
    assert!(matches!(
        writer_out.try_recv(),
        Err(std::sync::mpsc::TryRecvError::Empty)
    ));
    assert!(matches!(
        writer_err.try_recv(),
        Err(std::sync::mpsc::TryRecvError::Empty)
    ));
    assert_eq!(pumps.dropped().stdout, 0);
    assert_eq!(pumps.dropped().stderr, 0);
    let mut got = [Vec::new(), Vec::new()];
    bounded(&rt, async {
        while got[0].len() < stdout.len() || got[1].len() < stderr.len() {
            let item = output.next().await.unwrap().unwrap();
            let slot = match item.stream {
                Stream::Stdout => 0,
                Stream::Stderr => 1,
                Stream::Pty => panic!("unexpected terminal output"),
            };
            assert!(losses(std::slice::from_ref(&item)).iter().all(|&n| n == 0));
            got[slot].extend(bytes(&[item]));
        }
    });
    drop(done(writer_out));
    drop(done(writer_err));
    bounded(&rt, pumps.ended());
    assert_eq!(got, [stdout, stderr]);
    assert_eq!(pumps.dropped().stdout, 0);
    assert_eq!(pumps.dropped().stderr, 0);
}

/// No first read is required to release a reserved consumer. Detachment is permanent and lets the child finish.
#[test]
fn dropping_preclaimed_output_before_first_read_releases_writer() {
    let rt = runtime();
    let ((out, out_w), (err, err_w)) = (pipe(), pipe());
    drop(err_w);
    let source = Source::Pipes {
        stdout: out,
        stderr: Some(err),
    };
    let (pumps, output) = Pumps::start_with_output(rt.handle(), source).unwrap();
    let total = 24 * MIB;
    let writer = feed(out_w, pattern(total));
    until(|| pumps.shared.queued(0) + 64 * 1024 > ATTACHED);
    drop(output);
    drop(done(writer));
    bounded(&rt, pumps.ended());
    assert!(pumps.output().is_err());
    assert_eq!(pumps.dropped().stdout, total as u64);
}
