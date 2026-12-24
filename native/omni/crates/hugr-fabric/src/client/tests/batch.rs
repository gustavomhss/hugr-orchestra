//! Batch stop request and reply validation.

use super::*;

#[test]
fn batch_stop_requires_capability_without_closing_old_channel() {
    let (sup, _peer) = pair(BOUND);
    let result = block(sup.ask(
        super::super::channel::Want::ControlStopBatch { count: 1 },
        0,
        super::super::channel::Class::Normal,
        |req| Msg::ControlStopBatch {
            req,
            targets: vec![fabric_proto::ControlBatchTarget {
                id: 1,
                member: fabric_proto::ControlMember { pid: 1, birth: 10 },
            }],
        },
    ));
    assert!(result.is_err());
    assert!(sup.alive());
}

#[test]
fn batch_stop_routes_ordered_results_and_explicit_refusal() {
    let ready = Msg::Ready {
        version: fabric_proto::VERSION,
        pid: 4242,
        info: fabric_proto::INFO_STOP_BATCH,
    };
    let (sup, mut peer) = connect(1, BOUND, &ready);
    let sup = sup.expect("start");
    for outcomes in [
        vec![
            fabric_proto::SelectiveStopOutcome::Exited,
            fabric_proto::SelectiveStopOutcome::Unknown,
        ],
        vec![],
    ] {
        let caller = {
            let sup = sup.clone();
            std::thread::spawn(move || {
                block(sup.ask(
                    super::super::channel::Want::ControlStopBatch { count: 2 },
                    0,
                    super::super::channel::Class::Normal,
                    |req| Msg::ControlStopBatch {
                        req,
                        targets: vec![
                            fabric_proto::ControlBatchTarget {
                                id: 1,
                                member: fabric_proto::ControlMember { pid: 1, birth: 10 },
                            },
                            fabric_proto::ControlBatchTarget {
                                id: 2,
                                member: fabric_proto::ControlMember { pid: 2, birth: 20 },
                            },
                        ],
                    },
                ))
            })
        };
        let Msg::ControlStopBatch { req, targets } = peer.recv() else {
            panic!("expected batch")
        };
        assert_eq!(targets.iter().map(|target| target.id).collect::<Vec<_>>(), vec![1, 2]);
        peer.send(&Msg::ControlStopBatchResults {
            req,
            outcomes: outcomes.clone(),
        });
        let result = caller.join().unwrap().unwrap();
        assert!(matches!(result, super::super::channel::Answer::ControlResults(actual) if actual == outcomes));
        assert!(sup.alive());
    }
}

#[test]
fn batch_stop_rejects_wrong_reply_shape() {
    for partial in [false, true] {
        let ready = Msg::Ready {
            version: fabric_proto::VERSION,
            pid: 4242,
            info: fabric_proto::INFO_STOP_BATCH,
        };
        let (sup, mut peer) = connect(1, BOUND, &ready);
        let sup = sup.expect("start");
        let caller = {
            let sup = sup.clone();
            std::thread::spawn(move || {
                block(sup.ask(
                    super::super::channel::Want::ControlStopBatch { count: 2 },
                    0,
                    super::super::channel::Class::Normal,
                    |req| Msg::ControlStopBatch {
                        req,
                        targets: vec![
                            fabric_proto::ControlBatchTarget {
                                id: 1,
                                member: fabric_proto::ControlMember { pid: 1, birth: 10 },
                            },
                            fabric_proto::ControlBatchTarget {
                                id: 2,
                                member: fabric_proto::ControlMember { pid: 2, birth: 20 },
                            },
                        ],
                    },
                ))
            })
        };
        let Msg::ControlStopBatch { req, .. } = peer.recv() else {
            panic!("expected batch")
        };
        if partial {
            peer.send(&Msg::ControlStopBatchResults {
                req,
                outcomes: vec![fabric_proto::SelectiveStopOutcome::Exited],
            });
        } else {
            peer.send(&Msg::Ack {
                req,
                id: 0,
                result: fabric_proto::Ack::Ok,
            });
        }
        assert!(caller.join().unwrap().is_err());
        assert!(!sup.alive());
    }
}
