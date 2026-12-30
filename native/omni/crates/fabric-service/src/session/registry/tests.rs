//! Negative receipt admission and cgroup-boundary tests; no manager behavior is mocked.
#![allow(clippy::unwrap_used)]

use std::os::unix::fs::{DirBuilderExt, PermissionsExt, symlink};
use std::sync::atomic::{AtomicUsize, Ordering};

use super::*;

static NEXT: AtomicUsize = AtomicUsize::new(0);

struct Directory(PathBuf);
impl Drop for Directory {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn directory() -> Directory {
    let path = std::env::temp_dir().join(format!(
        "fabric-receipt-test-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    fs::DirBuilder::new().mode(0o700).create(&path).unwrap();
    fs::DirBuilder::new().mode(0o700).create(path.join("sessions")).unwrap();
    Directory(path)
}

fn fixture(id: &str) -> Receipt {
    Receipt {
        v: 1,
        id: id.into(),
        unit: unit(id),
        invocation_id: "1".repeat(32),
        root: Identity {
            pid: 4242,
            birth: "boot:1".into(),
        },
        cgroup: format!("/user.slice/{}", unit(id)),
    }
}

fn write(path: &Path, receipt: &Receipt) {
    let file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(path)
        .unwrap();
    serde_json::to_writer(file, receipt).unwrap();
}

#[test]
fn a_prefix_blocks_reentry_but_membership_requires_a_component_boundary() {
    let group = "/user.slice/hugr-fabric-session-0123.service";
    assert!(candidate(group).is_some());
    assert!(candidate("/user.slice/hugr-fabric-session-forged").is_some());
    assert!(contains(group, group));
    assert!(contains(group, &format!("{group}/child")));
    assert!(!contains(group, &format!("{group}-outside")));
    assert!(!valid_id("0123"));
    assert!(!valid_id(&"A".repeat(32)));
}

#[test]
fn broken_symlinks_and_insecure_receipts_are_not_treated_as_missing() {
    let root = directory();
    let id = "0".repeat(32);
    let path = root.0.join("sessions").join(format!("{id}.json"));
    symlink(root.0.join("absent"), &path).unwrap();
    assert!(entries(&root.0).is_err());
    fs::remove_file(&path).unwrap();
    write(&path, &fixture(&id));
    assert_eq!(entries(&root.0).unwrap().len(), 1);
    fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();
    assert!(entries(&root.0).is_err());
}

#[test]
fn a_changed_receipt_is_never_removed_by_old_reconciliation() {
    let root = directory();
    let id = "2".repeat(32);
    let path = root.0.join("sessions").join(format!("{id}.json"));
    write(&path, &fixture(&id));
    let old = one(&root.0, &id).unwrap();
    fs::rename(&path, root.0.join("previous")).unwrap();
    write(&path, &fixture(&id));
    assert!(old.remove().is_err());
    assert!(path.is_file());
}
