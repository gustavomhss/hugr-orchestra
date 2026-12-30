//! CI runs these consumers against the two workspace binaries, with no managed owner.

use hugr_fabric::{CancellationToken, Command, Data, ErrorCode, Reason, binding};
use std::time::Duration;

use super::run;

pub(crate) fn fixture() -> Command {
    let exe = std::env::current_exe().expect("test runner");
    let dir = exe
        .parent()
        .and_then(std::path::Path::parent)
        .expect("target/<profile>");
    let binary = |name: &str| dir.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
    binding::supervisor(binary("hugr-fabric-supervisor")).expect("configure test supervisor");
    Command::new(binary("omni-fixture"))
}

#[tokio::test]
async fn c1_1d_private_run() {
    tokio::time::timeout(Duration::from_secs(30), async {
        let mut cmd = fixture();
        cmd.text(false).args(["out=\\x00\\xff", "exit=42"]);
        let result = run(&cmd).await.expect("a nonzero exit is a result");
        assert_eq!(result.exit.code, Some(42));
        assert_eq!(result.stdout, Data::Bytes(vec![0, 255]));

        let partial = run(fixture().text(false).arg("out=abcdef").max_output_bytes(3))
            .await
            .expect_err("limit exceeded");
        assert_eq!(partial.code(), ErrorCode::OutputLimit);
        assert_eq!(partial.result().expect("partial").stdout, Data::Bytes(b"abc".to_vec()));

        let missing = run(&Command::new("fabric-test-nonexistent-binary-1d"))
            .await
            .expect_err("not installed");
        assert_eq!(missing.code(), ErrorCode::NotFound);
        assert!(missing.result().is_none());

        let timeout = run(fixture().arg("hang").timeout(Duration::from_millis(100)))
            .await
            .expect("timeout result");
        assert_eq!(timeout.exit.reason, Reason::Timeout);
        let token = CancellationToken::new();
        token.cancel();
        let aborted = run(fixture().arg("hang").cancel_on(token))
            .await
            .expect_err("cancelled");
        assert_eq!(aborted.code(), ErrorCode::Aborted);
    })
    .await
    .expect("incomplete private run");
}
