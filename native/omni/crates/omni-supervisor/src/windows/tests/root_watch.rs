//! The spare preserves exactly ordered Spawned, Exited, Stopped and Release for a fast root.

use omni_proto::{Ack, Exit, Msg};

use super::Looped;

#[test]
fn a_spare_exit_watcher_keeps_spawned_before_exited() {
    let mut looped = Looped::new();
    assert!(!looped.sup.root_watch.has_spare());
    for (arg, code) in [("7", 7), ("42", 42), ("21", 21), ("3", 3)] {
        let (id, _) = looped.spawn(&["exit", arg], false);
        assert!(looped.sup.root_watch.has_spare());
        assert!(
            !looped
                .seen
                .iter()
                .any(|(_, msg)| matches!(msg, Msg::Exited { id: i, .. } if *i == id))
        );
        let (_, exited) = looped.until(|msg| matches!(msg, Msg::Exited { id: i, .. } if *i == id));
        assert_eq!(
            exited,
            Msg::Exited {
                id,
                exit: Exit::Code(code)
            }
        );
        let stop = looped.stop(id, 0);
        looped.stopped(stop);
        let release = looped.request(|req| Msg::Release { req, id });
        let (_, ack) = looped.until(|msg| matches!(msg, Msg::Ack { req, .. } if *req == release));
        assert_eq!(
            ack,
            Msg::Ack {
                req: release,
                id,
                result: Ack::Ok,
            }
        );
    }
    // The first launch used the cold fallback. The second took the spare and replenished it.
    // Subsequent serial launches must reuse the watcher instead of creating another thread.
    assert_eq!(looped.sup.root_watch.started, 2);
}

#[test]
fn an_older_exit_does_not_free_the_watcher_of_a_live_root() {
    let mut looped = Looped::new();
    let (warm, _) = looped.spawn(&["exit", "0"], false);
    looped.exited(warm);
    let (older, _) = looped.spawn(&["pause"], true);
    let (live, _) = looped.spawn(&["pause"], true);
    let stop = looped.stop(older, 0);
    looped.exited(older);
    looped.stopped(stop);

    // The newest waiter is still busy. A fast exit must reach us before we release that wait.
    let (fast, _) = looped.spawn(&["exit", "0"], false);
    looped.exited(fast);
    let stop = looped.stop(live, 0);
    looped.exited(live);
    looped.stopped(stop);
}
