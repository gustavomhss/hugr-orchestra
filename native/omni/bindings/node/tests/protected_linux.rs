//! Protected quarantine exercises real Linux filesystem operations as the privileged sidecar.
#![cfg(target_os = "linux")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
use hugr_omni::binding::quarantine_protected_linux as protected_linux;
use std::os::unix::fs::{PermissionsExt, symlink};

#[test]
#[ignore = "requires a root-owned fixture on a supported Linux filesystem"]
fn protected_quarantine() {
    let root = format!("/var/lib/omni-quarantine-test-{}", std::process::id());
    let base = std::path::Path::new(&root);
    std::fs::create_dir(base).unwrap();
    std::fs::set_permissions(base, std::fs::Permissions::from_mode(0o700)).unwrap();
    for dir in ["worktrees", "worktrees/one", "worktrees/one/.turbo", "quarantine"] {
        let path = base.join(dir);
        std::fs::create_dir(&path).unwrap();
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700)).unwrap();
    }
    let source = format!("{root}/worktrees/one/.turbo");
    let destination = format!("{root}/quarantine/q-{}", "a".repeat(64));
    let invalid = format!("{root}/quarantine/q-one");
    assert!(protected_linux::available(&root).unwrap());
    assert_eq!(protected_linux::inspect(&root, &destination).unwrap(), None);
    assert!(protected_linux::occupied(&root, &source).unwrap());
    assert!(protected_linux::occupied(&root, &destination).is_err());
    let id = protected_linux::inspect(&root, &source).unwrap().unwrap();
    assert_eq!(protected_linux::rename(&root, &source, &invalid, &id), "refused");
    assert!(protected_linux::inspect(&root, &invalid).is_err());
    let uppercase = format!("{root}/quarantine/q-{}", "A".repeat(64));
    assert_eq!(protected_linux::rename(&root, &source, &uppercase, &id), "refused");
    assert_eq!(protected_linux::rename(&root, &source, &destination, "0:0"), "refused");
    std::fs::create_dir(&destination).unwrap();
    std::fs::set_permissions(&destination, std::fs::Permissions::from_mode(0o700)).unwrap();
    let occupied_id = protected_linux::inspect(&root, &destination).unwrap().unwrap();
    assert_ne!(occupied_id, id);
    assert_eq!(protected_linux::rename(&root, &source, &destination, &id), "refused");
    assert_eq!(protected_linux::inspect(&root, &source).unwrap(), Some(id.clone()));
    assert_eq!(
        protected_linux::inspect(&root, &destination).unwrap(),
        Some(occupied_id)
    );
    std::fs::remove_dir(&destination).unwrap();
    std::fs::set_permissions(&source, std::fs::Permissions::from_mode(0o777)).unwrap();
    assert!(protected_linux::inspect(&root, &source).is_err());
    assert_eq!(protected_linux::rename(&root, &source, &destination, &id), "refused");
    std::fs::set_permissions(&source, std::fs::Permissions::from_mode(0o700)).unwrap();
    assert_eq!(protected_linux::rename(&root, &source, &destination, &id), "accepted");
    assert_eq!(protected_linux::inspect(&root, &source).unwrap(), None);
    assert!(!protected_linux::occupied(&root, &source).unwrap());
    assert_eq!(protected_linux::inspect(&root, &destination).unwrap(), Some(id.clone()));
    assert_eq!(protected_linux::restore(&root, &destination, &source, "0:0"), "refused");
    assert_eq!(protected_linux::restore(&root, &invalid, &source, &id), "refused");
    assert_eq!(
        protected_linux::restore(&root, &destination, &destination, &id),
        "refused"
    );
    std::fs::create_dir(&source).unwrap();
    std::fs::set_permissions(&source, std::fs::Permissions::from_mode(0o700)).unwrap();
    let original_occupant = protected_linux::inspect(&root, &source).unwrap().unwrap();
    assert_ne!(original_occupant, id);
    assert_eq!(protected_linux::restore(&root, &destination, &source, &id), "refused");
    assert_eq!(
        protected_linux::inspect(&root, &source).unwrap(),
        Some(original_occupant)
    );
    assert_eq!(protected_linux::inspect(&root, &destination).unwrap(), Some(id.clone()));
    std::fs::remove_dir(&source).unwrap();
    symlink(&destination, &source).unwrap();
    assert!(protected_linux::occupied(&root, &source).unwrap());
    assert_eq!(protected_linux::restore(&root, &destination, &source, &id), "refused");
    assert!(std::fs::symlink_metadata(&source).unwrap().file_type().is_symlink());
    assert_eq!(protected_linux::inspect(&root, &destination).unwrap(), Some(id.clone()));
    std::fs::remove_file(&source).unwrap();
    let linked_worktree = format!("{root}/worktrees/link");
    symlink(format!("{root}/worktrees/one"), &linked_worktree).unwrap();
    assert!(protected_linux::occupied(&root, &format!("{linked_worktree}/.turbo")).is_err());
    assert_eq!(
        protected_linux::restore(&root, &destination, &format!("{linked_worktree}/.turbo"), &id),
        "refused"
    );
    assert_eq!(protected_linux::inspect(&root, &destination).unwrap(), Some(id.clone()));
    std::fs::remove_file(&linked_worktree).unwrap();
    assert_eq!(protected_linux::restore(&root, &destination, &source, &id), "accepted");
    assert_eq!(protected_linux::inspect(&root, &destination).unwrap(), None);
    assert_eq!(protected_linux::inspect(&root, &source).unwrap(), Some(id.clone()));
    assert_eq!(protected_linux::rename(&root, &source, &destination, &id), "accepted");
    symlink(&destination, &source).unwrap();
    let symlink_destination = format!("{root}/quarantine/q-{}", "b".repeat(64));
    assert!(protected_linux::inspect(&root, &source).is_err());
    assert_eq!(
        protected_linux::rename(&root, &source, &symlink_destination, &id),
        "refused"
    );
    assert_eq!(protected_linux::inspect(&root, &destination).unwrap(), Some(id));
    assert!(std::fs::symlink_metadata(&source).unwrap().file_type().is_symlink());
    assert_eq!(protected_linux::inspect(&root, &symlink_destination).unwrap(), None);
    std::fs::remove_dir_all(base).unwrap();
}
