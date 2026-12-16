//! D03 and D04 interrupt a real two-scope admission on either side of
//! SQLite's commit point. Only this disposable test connection installs hooks.
#[path = "../../../tests/support/evidence.rs"]
mod evidence;
use super::*;
use crate::owner::Receipt;
use hugr_fabric::{Command, Reason, Stream};
use rusqlite::hooks::{Action, Wal};
use rusqlite::{Connection, OpenFlags};
use std::io::Write;
use std::sync::Arc;

const DIRECTORY: &str = "FABRIC_COMMIT_DIRECTORY";
const PHASE: &str = "FABRIC_COMMIT_PHASE";
const NAME: &str = "owner::bootstrap::tests::commit::c1_3b_admission_process_cut";

fn suspend(phase: &str, counts: &[AtomicU64; 2], empty: bool) -> ! {
    let admissions = counts[0].load(Ordering::Relaxed);
    let debits = counts[1].load(Ordering::Relaxed);
    println!("\nFABRIC_COMMIT {phase} {admissions} {debits} {empty}");
    std::io::stdout().flush().unwrap();
    loop {
        std::thread::park();
    }
}

async fn interrupted(path: PathBuf, committed: bool) -> Result<(), Error> {
    // The controller owns cleanup even on setup failure. Never construct a
    // directory-removal guard in the process receiving a path from outside.
    let owner = Owner::open(PrivateDir::origin_at(path), Opening::Create, limits()).await?;
    let (tx, rx) = mpsc::channel(1);
    owner
        .call(move |worker| {
            let db = &mut worker.journal.connection;
            let changes = Arc::new([AtomicU64::new(0), AtomicU64::new(0)]);
            let observed = changes.clone();
            db.update_hook(Some(move |action, _: &str, table: &str, _: i64| {
                if action == Action::SQLITE_INSERT {
                    let count = match table {
                        "admission" => &observed[0],
                        "debit" => &observed[1],
                        _ => return,
                    };
                    count.fetch_add(1, Ordering::Relaxed);
                }
            }))?;
            if committed {
                // SQLite has released the write lock. The application has not
                // returned from COMMIT and cannot have sent the launch right.
                db.wal_hook(Some(move |_: &mut Wal, _: i32| -> rusqlite::Result<()> {
                    suspend("D04", &changes, rx.is_empty())
                }))?;
            } else {
                db.commit_hook(Some(move || -> bool { suspend("D03", &changes, rx.is_empty()) }))?;
            }
            Ok(())
        })
        .await?;
    owner.submit(request("C4"), live, tx).await?;
    Err(Error::Unavailable)
}

fn inspect(dir: &PrivateDir, committed: bool) -> Result<Option<Receipt>, Error> {
    let db = Connection::open_with_flags(dir.0.join("runtime.sqlite3"), OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    assert!(db.set_db_config(rusqlite::config::DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, true)?);
    db.busy_timeout(Duration::ZERO)?;
    let facts: (u64, u64, u64, u64) = db.query_row(
        "SELECT high_water,(SELECT count(*) FROM admission WHERE request='C4' AND status='open'),
        (SELECT count(*) FROM debit WHERE scope IN ('mission','target')),(SELECT count(*) FROM attempt)
        FROM origin WHERE singleton=1",
        [],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    if committed {
        assert_eq!(facts, (1, 1, 2, 0));
        let original = db.query_row("SELECT owner,obligation FROM admission WHERE request='C4'", [], |row| {
            Ok(Receipt {
                owner: row.get(0)?,
                obligation: row.get(1)?,
                status: Status::Outstanding,
            })
        })?;
        Ok(Some(original))
    } else {
        assert_eq!(facts, (0, 0, 0, 0));
        let contention = db.execute_batch("BEGIN IMMEDIATE").unwrap_err();
        assert_eq!(contention.sqlite_error_code(), Some(rusqlite::ErrorCode::DatabaseBusy));
        Ok(None)
    }
}

async fn observe(committed: bool, retry: bool) -> Result<(), Error> {
    let dir = PrivateDir::new()?;
    let phase = if committed { "D04" } else { "D03" };
    let mut cmd = Command::new(std::env::current_exe()?);
    cmd.args(["--exact", NAME, "--nocapture", "--test-threads=1"])
        .env_remove("FABRIC_CUT_DIR")
        .env_remove("FABRIC_CUT_ATTEMPT")
        .env(DIRECTORY, &dir.0)
        .env(PHASE, phase);
    let process = cmd.spawn().map_err(|_| Error::Unavailable)?;
    let mut output = process.lines().map_err(|_| Error::Unavailable)?;
    let expected = format!("FABRIC_COMMIT {phase} 1 2 true");
    loop {
        let line = output
            .next()
            .await
            .ok_or(Error::Unavailable)?
            .map_err(|_| Error::Unavailable)?;
        if line.stream == Stream::Stdout && line.text == expected {
            break;
        }
        eprintln!("{}", line.text);
    }
    let original = inspect(&dir, committed)?;
    let exit = process
        .stop(Some(Duration::ZERO))
        .await
        .map_err(|_| Error::Unavailable)?;
    assert_eq!(exit.reason, Reason::Killed);
    let owner = dir.open(Opening::Reopen).await?;
    let (tx, mut rx) = mpsc::channel(1);
    let recovered = owner.lookup("C4").await?;
    assert_eq!(recovered, original);
    let debits = owner.call(|w| w.journal.debit_count()).await?;
    if committed {
        let receipt = recovered.ok_or(Error::RecoveryRequired)?;
        assert_eq!(receipt.status, Status::Outstanding);
        assert_eq!(debits, 2);
        owner
            .call(|w| {
                let pending = w.journal.pending()?;
                assert_eq!(pending.len(), 1);
                let mut scopes = pending[0].scopes.clone();
                scopes.sort();
                assert_eq!(scopes, ["mission", "target"]);
                Ok(())
            })
            .await?;
        if retry {
            assert_eq!(
                owner.submit(request("C4"), live, tx.clone()).await?,
                Admission::Existing(receipt)
            );
        }
        // This low-level owner cannot restore a live custody. Both debits
        // remain outstanding and the recovery fence must reject fresh work.
        assert!(matches!(
            owner.submit(request("probe"), live, tx).await,
            Err(Error::RecoveryRequired)
        ));
        assert!(rx.try_recv().is_err());
        assert!(!owner.settle(receipt.obligation).await?);
    } else {
        assert!(recovered.is_none());
        assert_eq!(debits, 0);
        let Admission::Forwarded(receipt) = owner.submit(request("probe"), live, tx).await? else {
            return Err(Error::Conflict);
        };
        assert_eq!(receipt.obligation, 1);
        drop(rx.try_recv().map_err(|_| Error::Unavailable)?);
        assert!(owner.settle(receipt.obligation).await?);
    }
    owner.close().await?;
    if retry {
        return Ok(());
    }
    // A successful reopen required the same private fixture binding.
    evidence::publish(
        if committed { "d04.json" } else { "d03.json" },
        serde_json::json!({
            "cut": phase, "installation":dir.0.file_name().unwrap().to_str().unwrap(),
            "faultConfirmed":true, "sameInstallation":true, "request":"C4",
            "admissionsBefore":1, "debitsBefore":2, "dispatched":false,
            "state": if recovered.is_some() { "present" } else { "absent" },
            "debitsAfter":debits, "effects":0
        }),
    );
    Ok(())
}

#[tokio::test]
async fn c1_3b_admission_process_cut() -> Result<(), Error> {
    if let Some(dir) = std::env::var_os(DIRECTORY) {
        let committed = match std::env::var(PHASE).as_deref() {
            Ok("D03") => false,
            Ok("D04") => true,
            _ => return Err(Error::Incompatible),
        };
        return interrupted(dir.into(), committed).await;
    }
    configure()?;
    for committed in [false, true] {
        tokio::time::timeout(Duration::from_secs(45), observe(committed, false))
            .await
            .map_err(|_| Error::Unavailable)??;
    }
    Ok(())
}

#[tokio::test]
async fn d04_retry_does_not_issue_a_second_handoff() -> Result<(), Error> {
    configure()?;
    tokio::time::timeout(Duration::from_secs(45), observe(true, true))
        .await
        .map_err(|_| Error::Unavailable)?
}

fn configure() -> Result<(), Error> {
    let exe = std::env::current_exe()?;
    let profile = exe
        .parent()
        .and_then(std::path::Path::parent)
        .ok_or(Error::Unavailable)?;
    hugr_fabric::binding::supervisor(profile.join(format!("hugr-fabric-supervisor{}", std::env::consts::EXE_SUFFIX)))
        .map_err(|_| Error::Unavailable)?;
    Ok(())
}
