use hugr_omni::binding::quarantine_protected_linux::blob::{self, Publication};
use std::os::unix::fs::{PermissionsExt, symlink};

pub fn run() {
    // SAFETY: geteuid has no preconditions and does not modify process state.
    assert_eq!(unsafe { libc::geteuid() }, 0);
    let root = format!("/var/lib/omni-blob-proof-{}", std::process::id());
    let base = std::path::Path::new(&root);
    for directory in [
        "",
        "worktrees",
        "worktrees/registered",
        "worktrees/registered/.orchestra-artifacts",
        "outside",
    ] {
        let path = base.join(directory);
        std::fs::create_dir(&path).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
    }
    let outside = base.join("outside");
    std::fs::write(outside.join("sentinel"), b"preserved").unwrap();
    let identity = blob::worktree_identity(&root, "registered").unwrap();
    let digest = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
    assert_eq!(
        blob::publish(&root, "registered", &identity, digest, b"hello").unwrap(),
        Publication::Stored
    );
    assert_eq!(blob::read(&root, "registered", &identity, digest, 5).unwrap(), b"hello");
    assert_eq!(
        blob::publish(&root, "registered", &identity, digest, b"hello").unwrap(),
        Publication::Existing
    );
    assert!(blob::publish(&root, "registered", &identity, digest, b"other").is_err());
    assert!(blob::read(&root, "registered", &identity, digest, 4).is_err());
    assert!(blob::read(&root, "registered", "0:0", digest, 5).is_err());
    assert!(blob::publish(&root, "registered", "0:0", digest, b"hello").is_err());
    assert!(blob::publish(&root, "registered", &identity, "../escape", b"hello").is_err());
    assert!(
        blob::publish(
            &root,
            "registered",
            &identity,
            &"a".repeat(64),
            &vec![0; 16 * 1024 * 1024 + 1]
        )
        .is_err()
    );
    assert!(blob::read(&root, "registered", &identity, digest, 16 * 1024 * 1024 + 1).is_err());
    let artifacts = base.join("worktrees/registered/.orchestra-artifacts");
    let linked = "b".repeat(64);
    symlink(outside.join("sentinel"), artifacts.join(&linked)).unwrap();
    assert!(blob::read(&root, "registered", &identity, &linked, 9).is_err());
    assert!(blob::publish(&root, "registered", &identity, &linked, b"preserved").is_err());
    let retired_artifacts = base.join("worktrees/registered/retired-artifacts");
    std::fs::rename(&artifacts, &retired_artifacts).unwrap();
    symlink(&outside, &artifacts).unwrap();
    assert!(blob::read(&root, "registered", &identity, digest, 5).is_err());
    assert!(blob::publish(&root, "registered", &identity, digest, b"hello").is_err());
    std::fs::remove_file(&artifacts).unwrap();
    std::fs::rename(&retired_artifacts, &artifacts).unwrap();
    symlink(&outside, base.join("worktrees/linked")).unwrap();
    assert!(blob::worktree_identity(&root, "linked").is_err());
    assert!(blob::read(&root, "linked", &identity, digest, 5).is_err());
    std::fs::set_permissions(
        base.join("worktrees/registered"),
        std::fs::Permissions::from_mode(0o777),
    )
    .unwrap();
    assert!(blob::read(&root, "registered", &identity, digest, 5).is_err());
    std::fs::set_permissions(
        base.join("worktrees/registered"),
        std::fs::Permissions::from_mode(0o700),
    )
    .unwrap();
    assert_eq!(std::fs::read(outside.join("sentinel")).unwrap(), b"preserved");
    assert_eq!(blob::read(&root, "registered", &identity, digest, 5).unwrap(), b"hello");
    let registered = base.join("worktrees/registered");
    std::fs::rename(&registered, base.join("worktrees/retired")).unwrap();
    std::fs::create_dir(&registered).unwrap();
    std::fs::set_permissions(&registered, std::fs::Permissions::from_mode(0o700)).unwrap();
    assert!(blob::read(&root, "registered", &identity, digest, 5).is_err());
    assert!(blob::publish(&root, "registered", &identity, digest, b"hello").is_err());
    assert_eq!(
        std::fs::read(base.join("worktrees/retired/.orchestra-artifacts").join(digest)).unwrap(),
        b"hello"
    );
    std::fs::remove_dir_all(base).unwrap();
    let marker = b"protected blob fixture: uid=0; publish, read, identity, symlink, occupied and bounds passed\n";
    assert_eq!(
        // SAFETY: the static marker is valid for the indicated length; fd 2 is this test process's stderr.
        unsafe { libc::write(2, marker.as_ptr().cast(), marker.len()) },
        marker.len() as isize
    );
}
