//! D07. Keep a reader on the first WAL generation to stop a real checkpoint.
//! In the reuse case independently check the changed WAL generation on disk.
use super::*;
use std::io::Read;

fn header(dir: &Path) -> [u8; 12] {
    let mut bytes = [0; 32];
    fs::File::open(dir.join("runtime.sqlite3-wal"))
        .unwrap()
        .read_exact(&mut bytes)
        .unwrap();
    assert!(matches!(
        u32::from_be_bytes(bytes[..4].try_into().unwrap()),
        0x377f0682 | 0x377f0683
    ));
    // Checkpoint sequence followed by both salts. No page contents are read.
    bytes[12..24].try_into().unwrap()
}

pub(super) async fn interrupted(dir: &Path, phase: &str, host: &Managed) {
    let _first = admit(host, "P7").await;
    marker("wal-created");
    tokio::task::spawn_blocking(|| {
        let mut permit = [0; 1];
        std::io::stdin().read_exact(&mut permit).unwrap();
        assert_eq!(permit[0], b'+');
    })
    .await
    .unwrap();

    let path = dir.to_owned();
    if phase == "D07-reuse" {
        tokio::task::spawn_blocking(move || {
            let db = journal(&path);
            assert!(binding(&db) != [0; 32]);
            let status: (i64, i64, i64) = db
                .query_row("PRAGMA wal_checkpoint(RESTART)", [], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?))
                })
                .unwrap();
            assert_eq!(status.0, 0);
            assert!(status.1 > 0);
            assert_eq!(status.1, status.2);
        })
        .await
        .unwrap();
        let _second = admit(host, "C4").await;
        marker("wal-reused");
        std::future::pending::<()>().await;
    } else {
        let _second = admit(host, "C4").await;
        tokio::task::spawn_blocking(move || {
            let mut db = journal(&path);
            assert!(binding(&db) != [0; 32]);
            // Only the disposable checkpoint connection has this hook. The
            // owner connection retains all its own durability settings.
            db.busy_handler(Some(|_: i32| -> bool { hold("checkpoint-blocked") }))
                .unwrap();
            db.execute_batch("PRAGMA wal_checkpoint(RESTART)").unwrap();
            panic!("the external reader did not block the checkpoint");
        })
        .await
        .unwrap();
    }
}

pub(super) async fn observe(dir: &Path, phase: &str) {
    let reuse = phase == "D07-reuse";
    let mut controller = Controller::start(dir, TEST, phase);
    assert_eq!(controller.next().await, "wal-created");
    let first = header(dir);
    let db = journal(dir);
    if !reuse {
        db.execute_batch("BEGIN").unwrap();
    }
    let original = binding(&db);
    let first_commit: u64 = db.query_row("SELECT high_water FROM origin", [], |r| r.get(0)).unwrap();
    assert_eq!(first_commit, 1);
    controller.process.write(b"+").await.unwrap();
    assert_eq!(
        controller.next().await,
        if reuse { "wal-reused" } else { "checkpoint-blocked" }
    );
    let current = header(dir);
    assert_eq!(first != current, reuse);
    if !reuse {
        // Our old snapshot still excludes the newly committed C4.
        assert_eq!(
            db.query_row("SELECT high_water FROM origin", [], |r| r.get::<_, u64>(0))
                .unwrap(),
            first_commit
        );
    }
    let (owner, obligation): (u64, u64) = journal(dir)
        .query_row(
            "SELECT owner,obligation FROM admission WHERE request='C4' AND status='open'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert!(obligation > first_commit);
    controller.interrupt().await;
    drop(db);
    let host = open(dir, 2, false).await;
    let result = host.lookup("C4").await.unwrap().unwrap();
    assert_eq!(result.receipt.owner, owner);
    assert_eq!(result.receipt.obligation, obligation);
    assert_eq!(result.receipt.status, Status::Outstanding);
    assert!(!result.start_known && !result.live);
    let prior = host.lookup("P7").await.unwrap().unwrap();
    assert_eq!(prior.receipt.obligation, first_commit);
    assert_eq!(prior.receipt.status, Status::Outstanding);
    assert!(host.attempts("C4").await.unwrap().is_empty());
    full(&host).await;
    host.close().await.unwrap();
    assert!(binding(&journal(dir)) == original);
    publish(
        &format!("{}.json", phase.to_lowercase()),
        json!({
            "cut":"D07", "phase":phase, "installation":installation(dir), "request":"C4",
            "sameInstallation":true, "sameObligation":true, "faultConfirmed":true,
            "walCreated":true, "checkpointBlocked":!reuse, "reused":first!=current, "effects":0
        }),
    );
}
