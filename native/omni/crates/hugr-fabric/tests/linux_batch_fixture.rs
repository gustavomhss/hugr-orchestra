//! Opt-in proof against the systemd-provisioned Linux isolated supervisor.
#![cfg(target_os = "linux")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use hugr_fabric::{Child, Command, SelectiveStopOutcome, Stdin};

#[test]
#[ignore = "requires the disposable systemd isolated supervisor fixture"]
fn two_leaves_admit_together_and_refuse_before_effect() {
    assert_eq!(std::env::var("ORCHESTRA_ACTIVITY_SIDECAR_CI").as_deref(), Ok("1"));
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    rt.block_on(async {
        let first = Command::new("/usr/bin/cat")
            .member_isolation(true)
            .cwd("/tmp")
            .stdin(Stdin::Pipe)
            .spawn()
            .unwrap();
        let second = Command::new("/usr/bin/cat")
            .member_isolation(true)
            .cwd("/tmp")
            .stdin(Stdin::Pipe)
            .spawn()
            .unwrap();
        let outsider = Command::new("/usr/bin/cat").stdin(Stdin::Pipe).spawn().unwrap();
        let one = first.control_members().await.unwrap()[0];
        let two = second.control_members().await.unwrap()[0];
        let mut stale = two;
        stale.birth += 1;
        assert!(
            Child::stop_selected_batch(&[(&first, one), (&second, stale)])
                .await
                .is_err()
        );
        assert_eq!(first.control_members().await.unwrap(), vec![one]);
        assert_eq!(second.control_members().await.unwrap(), vec![two]);
        assert!(
            Child::stop_selected_batch(&[(&first, one), (&first, one)])
                .await
                .is_err()
        );
        assert_eq!(first.control_members().await.unwrap(), vec![one]);
        assert_eq!(second.control_members().await.unwrap(), vec![two]);
        let outcomes = Child::stop_selected_batch(&[(&first, one), (&second, two)])
            .await
            .unwrap();
        assert_eq!(
            outcomes,
            vec![SelectiveStopOutcome::Exited, SelectiveStopOutcome::Exited]
        );
        outsider.write("outside remains alive\n").await.unwrap();
        outsider.stop(None).await.unwrap();
    });
}
