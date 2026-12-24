use super::super::trees::Trees;
use super::{BatchTarget, PendingStops, admit_batch};
use fabric_proto::{ControlMember, Msg, SelectiveStopOutcome};
use std::os::fd::OwnedFd;
use std::os::unix::net::UnixStream;
use std::time::{Duration, Instant};

fn descriptor() -> std::io::Result<OwnedFd> {
    Ok(UnixStream::pair()?.0.into())
}

#[test]
fn batch_admission_refuses_empty_duplicate_unknown_and_oversized_targets() {
    let trees = Trees::new(true);
    let pending = PendingStops::default();
    let watch = super::super::watch::HostWatch::arm(std::process::id() as i32);
    let target = BatchTarget {
        tree: 1,
        member: ControlMember { pid: 1, birth: 1 },
    };
    assert!(admit_batch(&trees, &pending, &watch, &[]).is_none());
    assert!(admit_batch(&trees, &pending, &watch, &[target]).is_none());
    assert!(admit_batch(&trees, &pending, &watch, &[target, target]).is_none());
    assert!(
        admit_batch(
            &trees,
            &pending,
            &watch,
            &[
                target,
                BatchTarget {
                    tree: 2,
                    member: target.member
                }
            ],
        )
        .is_none()
    );
    assert!(
        admit_batch(
            &trees,
            &pending,
            &watch,
            &[
                target,
                BatchTarget {
                    tree: 1,
                    member: ControlMember { pid: 2, birth: 1 }
                }
            ],
        )
        .is_none()
    );
    assert!(admit_batch(&trees, &pending, &watch, &[target; 65]).is_none());
}

#[test]
fn stop_receipts_are_bounded_and_emitted_once() -> std::io::Result<()> {
    let mut pending = PendingStops::default();
    let mut out = Vec::new();
    pending.push(11, 1, descriptor()?);
    pending.push(12, 2, descriptor()?);
    pending.push(13, 3, descriptor()?);
    let now = Instant::now();
    pending.pending[2].deadline = now;
    let mut fds = Vec::new();
    let (_, deadline) = pending.watch(&mut fds);
    assert_eq!(fds.len(), 3);
    assert_eq!(deadline, Some(now));
    pending.advance(now, &[libc::POLLIN, libc::POLLERR, 0], &mut out);
    assert!(
        matches!(&out[0], Msg::ControlResults { req: 11, outcomes, .. } if matches!(outcomes.as_slice(), [SelectiveStopOutcome::Exited]))
    );
    assert!(
        matches!(&out[1], Msg::ControlResults { req: 12, outcomes, .. } if matches!(outcomes.as_slice(), [SelectiveStopOutcome::Unknown]))
    );
    assert!(
        matches!(&out[2], Msg::ControlResults { req: 13, outcomes, .. } if matches!(outcomes.as_slice(), [SelectiveStopOutcome::Unknown]))
    );
    pending.advance(now + Duration::from_secs(3), &[], &mut out);
    assert_eq!(out.len(), 3);
    assert_eq!(pending.len(), 0);
    Ok(())
}
