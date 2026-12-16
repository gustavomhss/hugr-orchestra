//! CI producer harness. Only the trusted host opens the origin or submits the effect.
use fabric_runtime::{
    execution::pipeline::Outcome,
    owner::{Error, Managed, Status},
    state::control::{Participant, Rights},
    transport::{link::serve_child, resume::Reference},
};
use hugr_fabric::{CancellationToken, Command, binding};
use std::{path::PathBuf, sync::Arc, time::Duration};

const KEY: &str = "migration-042";

fn main() -> Result<(), String> {
    let paths = std::env::args_os().skip(1).map(PathBuf::from).collect::<Vec<_>>();
    let [supervisor, fixture, first, second, dir] = paths.as_slice() else {
        return Err("expected supervisor, fixture, two installed clients and a fresh private directory".into());
    };
    binding::supervisor(supervisor.clone()).map_err(|e| e.to_string())?;
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .map_err(|e| e.to_string())?;
    runtime.block_on(async {
        tokio::time::timeout(Duration::from_secs(80), exercise(fixture, first, second, dir))
            .await
            .map_err(|_| "incomplete supervised Rust observation".to_owned())?
            .map_err(|e| format!("host: {e:?}"))
    })
}

// An unsigned macOS qualification process cannot prove Keychain continuity.
// Exercise only the live host channel on that target.
#[cfg(target_os = "macos")]
async fn open(dir: PathBuf) -> Result<Managed, Error> {
    use fabric_runtime::owner::{Item, PrivateStore};
    use std::cell::RefCell;
    #[derive(Default)]
    struct Volatile(RefCell<[Option<Vec<u8>>; 2]>);
    impl PrivateStore for Volatile {
        fn load(&self, item: Item) -> Result<Option<Vec<u8>>, Error> {
            Ok(self.0.borrow()[usize::from(item == Item::Comparison)].clone())
        }
        fn create(&self, item: Item, bytes: &[u8]) -> Result<(), Error> {
            let slot = &mut self.0.borrow_mut()[usize::from(item == Item::Comparison)];
            if slot.is_some() {
                return Err(Error::Conflict);
            }
            *slot = Some(bytes.to_vec());
            Ok(())
        }
        fn activate(&self, value: &[u8; 34]) -> Result<(), Error> {
            self.0.borrow_mut()[0] = Some(value.to_vec());
            Ok(())
        }
    }
    std::fs::create_dir(&dir)?;
    Managed::with_store(dir, "origin".into(), 1, Volatile::default(), true).await
}

#[cfg(not(target_os = "macos"))]
async fn open(dir: PathBuf) -> Result<Managed, Error> {
    Managed::open(dir, "origin".into(), 1).await
}

async fn observe(
    owner: &Arc<Managed>,
    app: &std::path::Path,
    generation: u64,
    mode: &str,
    revoked: CancellationToken,
) -> Result<String, Error> {
    let mut command = Command::new(app);
    command.args(["--host", mode]).arg(generation.to_string());
    let reply = serve_child(
        owner.clone(),
        Reference {
            origin: "origin".into(),
            key: KEY.into(),
        },
        Participant {
            id: "observer".into(),
            connection: generation,
        },
        Rights {
            observe: true,
            ..Rights::default()
        },
        command,
        revoked,
    )
    .await?;
    let status = String::from_utf8_lossy(&reply.stderr);
    assert!(!reply.truncated && reply.exit.success(), "{status}");
    Ok(status.trim().to_string())
}

async fn exercise(
    fixture: &std::path::Path,
    first: &std::path::Path,
    second: &std::path::Path,
    dir: &std::path::Path,
) -> Result<(), Error> {
    let owner = Arc::new(open(dir.into()).await?);
    let effect = dir.with_extension("effect");
    let finish = dir.with_extension("finish");
    let job = {
        let host = owner.clone();
        let program = fixture.to_str().ok_or(Error::Incompatible)?.to_owned();
        let args = [
            format!("pidlog={}", effect.display()),
            format!("watch=stdout:1:{}", finish.display()),
        ];
        tokio::spawn(async move { host.run(KEY, &program, &args).await })
    };
    // Wait for the independent application marker and current custody, never a fixed delay.
    let receipt = loop {
        if job.is_finished() {
            return Err(Error::Unavailable);
        }
        if let Some(r) = owner.lookup(KEY).await?
            && r.live
            && effect.try_exists()?
        {
            break r.receipt;
        }
        tokio::task::yield_now().await;
    };
    let live = format!("{} {} Outstanding true Unknown", receipt.owner, receipt.obligation);
    let grant = CancellationToken::new();
    assert_eq!(observe(&owner, first, 1, "status", grant.clone()).await?, live);
    assert!(grant.is_cancelled());
    assert!(matches!(
        observe(&owner, first, 1, "status", grant).await,
        Err(Error::Unavailable)
    ));
    for (generation, mode) in [(2, "wrong-key"), (3, "stale")] {
        assert!(matches!(
            observe(&owner, second, generation, mode, CancellationToken::new()).await,
            Err(Error::Incompatible)
        ));
    }
    assert!(matches!(
        observe(&owner, second, 4, "stop", CancellationToken::new()).await,
        Err(Error::Unavailable)
    ));
    assert_eq!(
        observe(&owner, second, 5, "status", CancellationToken::new()).await?,
        live
    );
    assert_eq!(
        observe(&owner, first, 6, "status", CancellationToken::new()).await?,
        live
    );
    std::fs::write(&finish, b"commit\n")?;
    let report = job.await.map_err(|_| Error::Unavailable)??;
    assert_eq!(report.receipt.status, Status::Cleaned);
    assert_eq!(report.outcome, Outcome::Success);
    let completed = format!("{} {} Cleaned false Success", receipt.owner, receipt.obligation);
    assert_eq!(
        observe(&owner, first, 7, "status", CancellationToken::new()).await?,
        completed
    );
    assert_eq!(owner.attempts(KEY).await?.len(), 1);
    assert_eq!(std::fs::read_to_string(effect)?.lines().count(), 1);
    Arc::try_unwrap(owner).map_err(|_| Error::Occupied)?.close().await?;
    println!("VINC1 migration-042 {completed} attempts=1 effects=1");
    Ok(())
}
