//! Only the independent controller can write receipts.
use std::fs;
use std::io::Write;
use std::path::PathBuf;

pub fn publish(file: &str, mut facts: serde_json::Value) {
    if let Some(dir) = std::env::var_os("FABRIC_CUT_DIR") {
        let attempt = std::env::var("FABRIC_CUT_ATTEMPT").unwrap();
        assert!(!attempt.is_empty());
        facts["attempt"] = attempt.into();
        let mut out = fs::File::create_new(PathBuf::from(dir).join(file)).unwrap();
        serde_json::to_writer(&mut out, &facts).unwrap();
        out.write_all(b"\n").unwrap();
        out.sync_all().unwrap();
    }
}
