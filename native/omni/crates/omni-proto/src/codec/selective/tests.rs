use crate::codec::{decode, encode};
use crate::{ControlMember, FreezeOutcome, Msg};

#[test]
fn freeze_wire_round_trips_and_rejects_invalid_discriminants() {
    for paused in [false, true] {
        round_trip(
            Msg::ControlFreeze {
                req: 98,
                id: 7,
                member: ControlMember { pid: 42, birth: 123 },
                paused,
            },
            0x0b,
        );
    }
    for outcome in [FreezeOutcome::Changed, FreezeOutcome::Refused, FreezeOutcome::Unknown] {
        round_trip(
            Msg::ControlFreezeResult {
                req: 99,
                id: 7,
                outcome,
            },
            0x8b,
        );
    }
}

fn round_trip(message: Msg, tag: u8) {
    let mut frame = Vec::new();
    encode(&message, &mut frame).unwrap();
    assert_eq!(frame[4], tag);
    assert_eq!(decode(&frame).unwrap(), Some((message, frame.len())));
    *frame.last_mut().unwrap() = 0xff;
    assert!(decode(&frame).is_err());
}

#[test]
fn batch_round_trips_and_enforces_bounds_and_identity() {
    use crate::{ControlBatchTarget, SelectiveStopOutcome};
    let targets: Vec<_> = (1..=64)
        .map(|id| ControlBatchTarget {
            id,
            member: ControlMember {
                pid: id as u32,
                birth: id + 100,
            },
        })
        .collect();
    for message in [
        Msg::ControlStopBatch {
            req: 1,
            targets: targets.clone(),
        },
        Msg::ControlStopBatchResults {
            req: 1,
            outcomes: vec![],
        },
        Msg::ControlStopBatchResults {
            req: 1,
            outcomes: vec![SelectiveStopOutcome::Exited; 64],
        },
    ] {
        let mut frame = Vec::new();
        encode(&message, &mut frame).unwrap();
        assert_eq!(decode(&frame).unwrap(), Some((message, frame.len())));
    }
    let mut invalid = targets.clone();
    invalid[1].id = invalid[0].id;
    for invalid in [
        vec![],
        vec![targets[0]; 65],
        invalid,
        vec![
            targets[0],
            ControlBatchTarget {
                id: 2,
                member: targets[0].member,
            },
        ],
        vec![ControlBatchTarget { id: 0, ..targets[0] }],
        vec![ControlBatchTarget {
            member: ControlMember { pid: 0, birth: 1 },
            ..targets[0]
        }],
    ] {
        let mut out = vec![7];
        assert!(
            encode(
                &Msg::ControlStopBatch {
                    req: 1,
                    targets: invalid
                },
                &mut out
            )
            .is_err()
        );
        assert_eq!(out, vec![7]);
    }
    assert!(
        encode(
            &Msg::ControlStopBatchResults {
                req: 1,
                outcomes: vec![SelectiveStopOutcome::Unknown; 65]
            },
            &mut Vec::new()
        )
        .is_err()
    );
}

#[test]
fn batch_decoder_rejects_malformed_frames_before_effects() {
    fn frame(tag: u8, count: u32, payload: &[u8]) -> Vec<u8> {
        let mut body = vec![tag];
        body.extend_from_slice(&1u64.to_le_bytes());
        body.extend_from_slice(&count.to_le_bytes());
        body.extend_from_slice(payload);
        let mut frame = (body.len() as u32).to_le_bytes().to_vec();
        frame.extend_from_slice(&body);
        frame
    }
    for bad in [
        frame(0x0c, u32::MAX, &[]),
        frame(0x0c, 1, &[0; 19]),
        frame(0x0c, 1, &[0; 21]),
        frame(0x8c, 65, &[]),
        frame(0x8c, 1, &[2]),
        frame(0x8c, 0, &[0]),
    ] {
        assert!(decode(&bad).is_err());
    }
}

#[test]
fn batch_decoder_passes_invalid_identities_to_supervisor_for_refusal() {
    use crate::ControlBatchTarget;
    let mut body = vec![0x0c];
    body.extend_from_slice(&1u64.to_le_bytes());
    body.extend_from_slice(&2u32.to_le_bytes());
    for _ in 0..2 {
        body.extend_from_slice(&0u64.to_le_bytes());
        body.extend_from_slice(&0u32.to_le_bytes());
        body.extend_from_slice(&1u64.to_le_bytes());
    }
    let mut frame = (body.len() as u32).to_le_bytes().to_vec();
    frame.extend_from_slice(&body);
    assert_eq!(
        decode(&frame).unwrap(),
        Some((
            Msg::ControlStopBatch {
                req: 1,
                targets: vec![
                    ControlBatchTarget {
                        id: 0,
                        member: ControlMember { pid: 0, birth: 1 },
                    };
                    2
                ],
            },
            frame.len(),
        ))
    );
}

#[test]
fn batch_decoder_passes_empty_and_oversize_requests_for_refusal() {
    for count in [0u32, 65] {
        let mut body = vec![0x0c];
        body.extend_from_slice(&1u64.to_le_bytes());
        body.extend_from_slice(&count.to_le_bytes());
        body.extend_from_slice(&vec![0; count as usize * 20]);
        let mut frame = (body.len() as u32).to_le_bytes().to_vec();
        frame.extend_from_slice(&body);
        assert_eq!(
            decode(&frame).unwrap(),
            Some((Msg::ControlStopBatch { req: 1, targets: vec![] }, frame.len()))
        );
    }
}
