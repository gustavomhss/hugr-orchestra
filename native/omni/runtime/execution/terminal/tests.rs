//! CI against real Unix PTYs and ConPTY.

use super::*;
use crate::execution::{Stage, private::tests::fixture};
use hugr_fabric::Stream;

fn start(position: u32) -> Terminal {
    let mut command = fixture();
    command
        .pty(PtySize::default())
        .args(["ready", "read-line", "read-line"]);
    let mut owner = Custody::new(Stage {
        owner: 1,
        obligation: 99,
        position,
    });
    Terminal::open(owner.begin().expect("admission"), &command).expect("terminal")
}

#[tokio::test]
async fn c1_1e_terminal_order() {
    tokio::time::timeout(Duration::from_secs(45), async {
        let left = start(0);
        let right = start(1);
        for terminal in [&left, &right] {
            let mut cursor = terminal.streams().cursor(0);
            let mut bytes = Vec::new();
            while !bytes.windows(5).any(|value| value == b"READY") {
                bytes.extend_from_slice(&cursor.next().await.expect("terminal first block").data);
            }
        }
        let enter = if cfg!(windows) { "\r" } else { "\n" };
        for (terminal, label) in [(&left, "alpha"), (&right, "beta")] {
            for index in 1..=2 {
                terminal
                    .write(format!("{label}{index}{enter}").as_bytes())
                    .await
                    .expect("accepted");
            }
        }
        for (terminal, label, other) in [(&left, "alpha", "beta"), (&right, "beta", "alpha")] {
            assert!(terminal.child().wait().await.expect("exit").success());
            terminal.stop(None).await.expect("tree");
            terminal.streams().ended().await;
            let data = terminal.streams().capture(Stream::Pty).data;
            let transcript = String::from_utf8_lossy(&data);
            let first = transcript.find(&format!("GOT {label}1")).expect("first line");
            let second = transcript.find(&format!("GOT {label}2")).expect("second line");
            assert!(first < second && !transcript.contains(other));
        }
    })
    .await
    .expect("terminal stalled");
}
