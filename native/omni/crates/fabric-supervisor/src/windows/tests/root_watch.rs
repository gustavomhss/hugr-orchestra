//! The spare preserves exactly ordered Spawned, Exited, Stopped and Release for a fast root.

use fabric_proto::{Ack, Exit, Msg};

use super::Looped;

#[test]
fn a_spare_exit_watcher_keeps_spawned_before_exited() {
    let mut looped = Looped::new();
    assert!(!looped.sup.root_watch.has_spare());
    for (arg, code) in [("7", 7), ("42", 42)] {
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
}
