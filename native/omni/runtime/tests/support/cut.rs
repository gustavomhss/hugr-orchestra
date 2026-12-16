//! External process observer used only by the integration harness.
use super::support::FixtureStore;
use fabric_runtime::owner::{Admission, Gate, Handoff, Managed, Receipt, Status, Submission};
use hugr_fabric::{Command, Lines, PipeChild, Reason, Stdin, Stream};
use rusqlite::{Connection, OpenFlags, config::DbConfig};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::sync::mpsc;

const ROLE: &str = "FABRIC_CUT_FIXTURE_DIRECTORY";
const PHASE: &str = "FABRIC_CUT_PHASE";
const PREFIX: &str = "FABRIC_CUT:";

pub fn role() -> Option<(PathBuf, String)> {
    std::env::var_os(ROLE).map(|path| (path.into(), std::env::var(PHASE).unwrap()))
}

pub fn directory() -> PathBuf {
    let mut nonce = [0; 16];
    getrandom::fill(&mut nonce).unwrap();
    let dir = std::env::temp_dir().join(format!("fabric-cut-{:032x}", u128::from_be_bytes(nonce)));
    fs::create_dir(&dir).unwrap();
    dir.canonicalize().unwrap()
}

pub fn installation(dir: &Path) -> &str {
    dir.file_name().unwrap().to_str().unwrap()
}

pub async fn open(dir: &Path, slots: u64, create: bool) -> Managed {
    Managed::with_store(
        dir.into(),
        installation(dir).into(),
        slots,
        FixtureStore(dir.into()),
        create,
    )
    .await
    .unwrap()
}

pub fn request(key: &str) -> Submission {
    Submission {
        key: key.into(),
        version: "v1".into(),
        fingerprint: [42; 32],
        scopes: vec!["target".into()],
    }
}

pub async fn admit(host: &Managed, key: &str) -> (Receipt, Handoff) {
    let (tx, mut rx) = mpsc::channel(1);
    let Admission::Forwarded(receipt) = host
        .owner()
        .submit(request(key), || Gate::live("v1"), tx)
        .await
        .unwrap()
    else {
        panic!("the original must be dispatched");
    };
    assert_eq!(receipt.status, Status::Outstanding);
    (receipt, rx.recv().await.unwrap())
}

pub fn marker(value: &str) {
    println!("\n{PREFIX}{value}");
    std::io::stdout().flush().unwrap();
}

pub struct Controller {
    pub process: PipeChild,
    output: Lines,
}

impl Controller {
    pub fn start(dir: &Path, test: &str, phase: &str) -> Self {
        let mut owner = Command::new(std::env::current_exe().unwrap());
        owner
            .args(["--exact", test, "--nocapture", "--test-threads=1"])
            .stdin(Stdin::Pipe)
            .env_remove("FABRIC_CUT_DIR")
            .env_remove("FABRIC_CUT_ATTEMPT")
            .env(ROLE, dir)
            .env(PHASE, phase);
        let process = owner.spawn().unwrap();
        let output = process.lines().unwrap();
        Self { process, output }
    }

    pub async fn next(&mut self) -> String {
        loop {
            let line = self.output.next().await.expect("owner exited before cut").unwrap();
            if line.stream == Stream::Stdout
                && let Some(value) = line.text.strip_prefix(PREFIX)
            {
                return value.to_owned();
            }
            eprintln!("{}", line.text);
        }
    }

    pub async fn interrupt(self) {
        let killed = self.process.stop(Some(Duration::ZERO)).await.unwrap();
        assert_eq!(killed.reason, Reason::Killed);
    }
}

pub fn journal(dir: &Path) -> Connection {
    let db = Connection::open_with_flags(dir.join("runtime.sqlite3"), OpenFlags::SQLITE_OPEN_READ_WRITE).unwrap();
    // A surviving observer can become the last connection when the owner
    // dies. It must never checkpoint or remove the WAL on its way out.
    assert!(
        db.set_db_config(DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, true)
            .unwrap()
    );
    assert!(db.db_config(DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE).unwrap());
    db
}

pub fn wal_image(dir: &Path) -> (u64, [u8; 32]) {
    let mut file = fs::File::open(dir.join("runtime.sqlite3-wal")).unwrap();
    let size = file.metadata().unwrap().len();
    let mut header = [0; 32];
    file.read_exact(&mut header).unwrap();
    assert!(matches!(
        u32::from_be_bytes(header[..4].try_into().unwrap()),
        0x377f0682 | 0x377f0683
    ));
    let page = u64::from(u32::from_be_bytes(header[8..12].try_into().unwrap()));
    assert!(page.is_power_of_two() && (512..=65536).contains(&page));
    assert!(size >= 32 + 24 + page);
    (size, header)
}

pub fn binding(db: &Connection) -> [u8; 32] {
    // Compare locally. Neither the reference nor its binding enters evidence.
    db.query_row("SELECT binding FROM origin WHERE singleton=1", [], |r| r.get(0))
        .unwrap()
}

#[path = "evidence.rs"]
mod evidence;
pub(super) use evidence::publish;
