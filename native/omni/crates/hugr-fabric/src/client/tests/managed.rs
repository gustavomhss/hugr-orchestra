//! A normal Stop refusal leaves a live registration. A final detached refusal must wake its owner.

use std::sync::Arc;
use std::time::Duration;

use fabric_proto::{Ack, Msg};

use super::{BOUND, block, pair, spec};
use crate::client::{SpawnFailure, start::spawn_tracking};

fn managed_tree() -> (super::Peer, Arc<crate::client::Tree>) {
    let (sup, mut peer) = pair(BOUND);
    let start = std::thread::spawn(move || spawn_tracking(&sup, spec(false), Some(&mut SpawnFailure::NotSent)));
    peer.spawned(1);
    let spawned = start.join().expect("caller").expect("Spawned");
    (peer, Arc::new(spawned.tree))
}

fn stop_request(peer: &mut super::Peer) -> u64 {
    let Msg::Stop { req, id: 1, .. } = peer.recv() else {
        panic!("expected Stop for this tree")
    };
    req
}

#[test]
fn explicit_refusal_still_allows_a_later_confirmed_stop() {
    let (mut peer, tree) = managed_tree();
    let attempt = |tree: Arc<crate::client::Tree>| std::thread::spawn(move || block(tree.stop(Duration::ZERO)));
    let first = attempt(tree.clone());
    let req = stop_request(&mut peer);
    peer.send(&Msg::Ack {
        req,
        id: 1,
        result: Ack::Error,
    });
    assert!(first.join().expect("first caller").is_err());
    assert!(!tree.stopped());
    assert!(!tree.life.borrow().lost);

    let second = attempt(tree.clone());
    let req = stop_request(&mut peer);
    peer.send(&Msg::Stopped { req, id: 1 });
    second.join().expect("second caller").expect("retry succeeds");
    block(tree.wait_stopped()).expect("receipt already known");
}

#[test]
fn final_detached_refusal_is_loss_not_a_receipt() {
    let (mut peer, tree) = managed_tree();
    tree.stop_detached(Duration::ZERO);
    let req = stop_request(&mut peer);
    peer.send(&Msg::Ack {
        req,
        id: 1,
        result: Ack::Unknown,
    });
    let error = block(tree.wait_stopped()).expect_err("refusal must wake the observer");
    assert!(error.to_string().contains("does not know this tree"));
    assert!(!tree.stopped());
}

#[test]
fn detached_refusal_must_not_overtake_a_pending_confirmation() {
    let (mut peer, tree) = managed_tree();
    let caller = {
        let tree = Arc::clone(&tree);
        std::thread::spawn(move || block(tree.stop(Duration::ZERO)))
    };
    let first = stop_request(&mut peer);
    tree.stop_detached(Duration::ZERO);
    let last = stop_request(&mut peer);
    peer.send(&Msg::Ack {
        req: last,
        id: 1,
        result: Ack::Error,
    });
    peer.send(&Msg::Stopped { req: first, id: 1 });
    caller.join().expect("caller").expect("original stop");
    assert!(!tree.life.borrow().lost);
    block(tree.wait_stopped()).expect("original reply settles the tree");
}

#[test]
fn same_io_code_only_proves_no_spawn_with_an_explicit_rejection() {
    for rejected in [true, false] {
        let (sup, mut peer) = pair(BOUND);
        let caller = std::thread::spawn(move || {
            let mut failure = SpawnFailure::NotSent;
            let error = spawn_tracking(&sup, spec(false), Some(&mut failure)).expect_err("no successful reply");
            (failure, error.code())
        });
        let Msg::Spawn(frame) = peer.recv() else {
            panic!("expected Spawn")
        };
        if rejected {
            peer.send(&Msg::SpawnFailed {
                req: frame.req,
                code: fabric_proto::FailCode::Io,
                errno: 5,
                msg: "spawn failed".to_owned(),
            });
        } else {
            drop(peer);
        }
        let (failure, code) = caller.join().expect("caller");
        assert_eq!(code, crate::ErrorCode::Io);
        assert!(matches!(
            (rejected, failure),
            (true, SpawnFailure::Rejected) | (false, SpawnFailure::Unknown)
        ));
    }
}
