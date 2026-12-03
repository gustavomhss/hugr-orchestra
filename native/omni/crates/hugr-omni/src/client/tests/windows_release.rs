//! A Windows tree releases its remote PID pin after a confirmed stop while keeping local results.

use std::sync::Arc;
use std::time::Duration;

use omni_proto::{Ack, Exit, Msg};

use super::{block, spec, with_tree};
use crate::client::start::spawn_on;

#[test]
fn confirmed_stop_releases_held_tree_and_preserves_overlapping_calls() {
    let (sup, mut peer, spawned) = with_tree();
    let tree = Arc::new(spawned.tree);
    let identity = tree.tree_id();
    tree.release_stopped(); // the pre-stop handle must still pin its live tree
    let observer = {
        let tree = tree.clone();
        std::thread::spawn(move || block(tree.observe_processes()))
    };
    let Msg::Observe { req: observe, id: 1 } = peer.recv() else {
        panic!("expected Observe before Release");
    };
    let stopper = {
        let tree = tree.clone();
        std::thread::spawn(move || {
            block(tree.stop(Duration::ZERO)).unwrap();
            let exit = block(tree.exited()).unwrap();
            tree.release_stopped();
            exit
        })
    };
    let Msg::Stop { req: stop, id: 1, .. } = peer.recv() else {
        panic!("expected Stop");
    };
    let overlap = {
        let tree = tree.clone();
        std::thread::spawn(move || block(tree.stop(Duration::ZERO)))
    };
    let Msg::Stop { req: other, id: 1, .. } = peer.recv() else {
        panic!("expected overlapping Stop");
    };

    peer.send(&Msg::Exited {
        id: 1,
        exit: Exit::Code(42),
    });
    peer.send(&Msg::Stopped { req: stop, id: 1 });
    let Msg::Release { req, id: 1 } = peer.recv() else {
        panic!("expected Release while the tree handle is held");
    };
    peer.send(&Msg::Ack {
        req,
        id: 1,
        result: Ack::Ok,
    });
    for req in [other, observe] {
        peer.send(&Msg::Ack {
            req,
            id: 1,
            result: Ack::Unknown,
        });
    }
    assert_eq!(stopper.join().unwrap(), Exit::Code(42));
    overlap.join().unwrap().unwrap();
    assert!(observer.join().unwrap().unwrap().is_empty());
    assert_eq!(tree.tree_id(), identity);
    assert_eq!(block(tree.exited()).unwrap(), Exit::Code(42));
    block(tree.stop(Duration::ZERO)).unwrap();
    assert!(block(tree.processes()).unwrap().is_empty());
    tree.release_stopped();
    drop(tree);

    // Every frame already queued precedes this spawn; neither repeat release nor Drop sends another.
    let next = std::thread::spawn(move || spawn_on(&sup, spec(false)));
    peer.spawned(2);
    assert!(next.join().unwrap().is_ok());
}
