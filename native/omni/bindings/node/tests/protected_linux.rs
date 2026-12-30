//! Protected quarantine exercises real Linux filesystem operations as the privileged sidecar.
#![cfg(target_os = "linux")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
use hugr_fabric::binding::quarantine_protected_linux as protected_linux;
use std::os::unix::fs::{PermissionsExt, symlink};
#[path = "protected_blob/proof.rs"]
mod protected_blob;

#[test]
#[ignore = "requires a root-owned fixture on a supported Linux filesystem"]
fn protected_quarantine() {
    protected_blob::run();
    let root = format!("/var/lib/fabric-quarantine-test-{}", std::process::id());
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
    // Preflight must inspect the entire exact batch without changing any object.
    let id = protected_linux::inspect(&root, &destination).unwrap().unwrap();
    let second = format!("{root}/quarantine/q-{}", "c".repeat(64));
    std::fs::create_dir(&second).unwrap();
    std::fs::set_permissions(&second, std::fs::Permissions::from_mode(0o700)).unwrap();
    std::fs::create_dir(format!("{second}/nested")).unwrap();
    std::fs::write(format!("{second}/nested/file"), b"retained").unwrap();
    symlink("/etc/passwd", format!("{second}/link")).unwrap();
    let second_id = protected_linux::inspect(&root, &second).unwrap().unwrap();
    assert!(protected_linux::preflight_empty(
        &root,
        &[(&destination, &id), (&second, &second_id)]
    ));
    assert!(!protected_linux::preflight_empty(
        &root,
        &[(&destination, &id), (&second, "0:0")]
    ));
    assert!(!protected_linux::preflight_empty(
        &root,
        &[(&destination, &id), (&destination, &id)]
    ));
    assert!(!protected_linux::preflight_empty(
        &root,
        &[(&destination, &id), (&source, &second_id)]
    ));
    assert!(!protected_linux::preflight_empty(&root, &[]));
    std::fs::hard_link(format!("{second}/nested/file"), format!("{second}/hardlink")).unwrap();
    assert!(!protected_linux::preflight_empty(
        &root,
        &[(&destination, &id), (&second, &second_id)]
    ));
    std::fs::remove_file(format!("{second}/hardlink")).unwrap();
    assert_eq!(std::fs::read(format!("{second}/nested/file")).unwrap(), b"retained");
    assert!(
        std::fs::symlink_metadata(format!("{second}/link"))
            .unwrap()
            .file_type()
            .is_symlink()
    );
    assert_eq!(protected_linux::inspect(&root, &destination).unwrap(), Some(id));
    assert_eq!(protected_linux::inspect(&root, &second).unwrap(), Some(second_id));
    let first_id = protected_linux::inspect(&root, &destination).unwrap().unwrap();
    let second_id = protected_linux::inspect(&root, &second).unwrap().unwrap();
    assert_eq!(
        protected_linux::dispose_protected_batch(&root, &[(&destination, &first_id), (&second, "0:0")]),
        "refused"
    );
    assert_eq!(
        protected_linux::dispose_protected_batch(&root, &[(&destination, &first_id), (&destination, &first_id)]),
        "refused"
    );
    assert_eq!(
        protected_linux::dispose_protected_batch(&root, &[(&destination, &first_id), (&source, &second_id)]),
        "refused"
    );
    assert_eq!(std::fs::read(format!("{second}/nested/file")).unwrap(), b"retained");
    assert!(std::fs::symlink_metadata(&source).unwrap().file_type().is_symlink());
    assert_eq!(
        protected_linux::inspect(&root, &destination).unwrap(),
        Some(first_id.clone())
    );
    std::fs::hard_link(format!("{second}/nested/file"), format!("{second}/hardlink")).unwrap();
    assert_eq!(
        protected_linux::dispose_protected_batch(&root, &[(&destination, &first_id), (&second, &second_id)]),
        "refused"
    );
    assert_eq!(
        protected_linux::inspect(&root, &destination).unwrap(),
        Some(first_id.clone())
    );
    std::fs::remove_file(format!("{second}/hardlink")).unwrap();
    let deep_root = format!("{second}/deep");
    let mut deep = deep_root.clone();
    for _ in 0..66 {
        deep.push_str("/d");
    }
    std::fs::create_dir_all(&deep).unwrap();
    assert_eq!(
        protected_linux::dispose_protected_batch(&root, &[(&destination, &first_id), (&second, &second_id)]),
        "refused"
    );
    assert_eq!(
        protected_linux::inspect(&root, &destination).unwrap(),
        Some(first_id.clone())
    );
    std::fs::remove_dir_all(&deep_root).unwrap();
    let many = format!("{second}/many");
    std::fs::create_dir(&many).unwrap();
    for index in 0..10_001 {
        std::fs::write(format!("{many}/{index}"), b"").unwrap();
    }
    assert_eq!(
        protected_linux::dispose_protected_batch(&root, &[(&destination, &first_id), (&second, &second_id)]),
        "refused"
    );
    assert_eq!(
        protected_linux::inspect(&root, &destination).unwrap(),
        Some(first_id.clone())
    );
    assert!(std::path::Path::new(&format!("{many}/0")).is_file());
    std::fs::remove_dir_all(&many).unwrap();
    let mountpoint = format!("{second}/mountpoint");
    std::fs::create_dir(&mountpoint).unwrap();
    let mountpoint_c = std::ffi::CString::new(mountpoint.as_str()).unwrap();
    // SAFETY: the arguments are valid C strings, and this isolated fixture is owned by the test.
    if unsafe {
        libc::mount(
            c"tmpfs".as_ptr(),
            mountpoint_c.as_ptr(),
            c"tmpfs".as_ptr(),
            0,
            std::ptr::null(),
        )
    } == 0
    {
        assert_eq!(
            protected_linux::dispose_protected_batch(&root, &[(&destination, &first_id), (&second, &second_id)]),
            "refused"
        );
        assert_eq!(
            protected_linux::inspect(&root, &destination).unwrap(),
            Some(first_id.clone())
        );
        // SAFETY: the test mounted this exact path above.
        assert_eq!(unsafe { libc::umount(mountpoint_c.as_ptr()) }, 0);
        eprintln!("protected disposal mount boundary: exercised");
    } else {
        eprintln!(
            "protected disposal mount boundary: unavailable: {}",
            std::io::Error::last_os_error()
        );
    }
    std::fs::remove_dir(&mountpoint).unwrap();
    assert_eq!(
        protected_linux::dispose_protected_batch(&root, &[(&destination, &first_id), (&second, &second_id)]),
        "accepted"
    );
    assert_eq!(protected_linux::inspect(&root, &destination).unwrap(), None);
    assert_eq!(protected_linux::inspect(&root, &second).unwrap(), None);
    assert!(std::path::Path::new("/etc/passwd").is_file());
    std::fs::remove_dir_all(base).unwrap();
}
