use hugr_fabric::binding::quarantine_protected_linux::blob::{self, Publication};
use std::os::unix::fs::{PermissionsExt, symlink};

pub fn run() {
    // SAFETY: geteuid has no preconditions and does not modify process state.
    assert_eq!(unsafe { libc::geteuid() }, 0);
    let root = format!("/var/lib/fabric-blob-proof-{}", std::process::id());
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

    let moved = base.join("worktrees/registered/.orchestra-artifacts-moved");
    assert!(!moved.exists());
    let object = blob::move_inspect(&root, "registered", &identity, digest, false)
        .unwrap()
        .unwrap();
    assert_eq!(
        blob::move_inspect(&root, "registered", &identity, digest, true).unwrap(),
        None
    );
    assert!(!moved.exists());
    assert_eq!(
        blob::move_rename(&root, "registered", &identity, digest, "0:0", false),
        "refused"
    );
    assert_eq!(
        blob::move_rename(&root, "registered", &identity, digest, &object, false),
        "accepted"
    );
    assert_eq!(
        blob::move_inspect(&root, "registered", &identity, digest, false).unwrap(),
        None
    );
    assert_eq!(
        blob::move_inspect(&root, "registered", &identity, digest, true).unwrap(),
        Some(object.clone())
    );
    assert_eq!(
        blob::move_read(&root, "registered", &identity, digest, 5).unwrap(),
        b"hello"
    );
    assert!(blob::move_inspect(&root, "registered", "0:0", digest, true).is_err());
    assert_eq!(
        blob::move_rename(&root, "registered", &identity, digest, &object, true),
        "accepted"
    );
    assert_eq!(blob::read(&root, "registered", &identity, digest, 5).unwrap(), b"hello");

    // Seed orphan objects to leave one slot. Competing writers must share the same prepublication quota.
    let artifacts = base.join("worktrees/registered/.orchestra-artifacts");
    for index in 0..4094u64 {
        let name = format!("{:064x}", 0x10000 + index);
        let path = artifacts.join(name);
        std::fs::write(&path, b"").unwrap();
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o400)).unwrap();
    }
    let barrier = std::sync::Arc::new(std::sync::Barrier::new(2));
    let competitors = [
        ("c".repeat(64), b"winner-a".to_vec()),
        ("d".repeat(64), b"winner-b".to_vec()),
    ];
    let results = std::thread::scope(|scope| {
        competitors
            .map(|(name, bytes)| {
                let barrier = barrier.clone();
                let identity = identity.clone();
                let root = root.clone();
                scope.spawn(move || {
                    barrier.wait();
                    let result = blob::publish(&root, "registered", &identity, &name, &bytes);
                    (name, bytes, result)
                })
            })
            .map(|handle| handle.join().unwrap())
    });
    let winner = results
        .iter()
        .find(|(_, _, result)| matches!(result, Ok(Publication::Stored)))
        .unwrap();
    assert!(results.iter().any(|(_, _, result)| result.is_err()));
    assert_eq!(
        blob::publish(&root, "registered", &identity, &winner.0, &winner.1).unwrap(),
        Publication::Existing
    );
    assert_eq!(
        blob::move_rename(&root, "registered", &identity, digest, &object, false),
        "accepted"
    );
    assert!(blob::publish(&root, "registered", &identity, &"e".repeat(64), b"at-cap").is_err());
    assert_eq!(
        blob::move_rename(&root, "registered", &identity, digest, &object, true),
        "accepted"
    );

    // A separate fixture reaches the byte cap with sparse protected orphan files.
    let byte_root = format!("/var/lib/fabric-blob-byte-proof-{}", std::process::id());
    let byte_base = std::path::Path::new(&byte_root);
    for directory in [
        "",
        "worktrees",
        "worktrees/registered",
        "worktrees/registered/.orchestra-artifacts",
    ] {
        let path = byte_base.join(directory);
        std::fs::create_dir(&path).unwrap();
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700)).unwrap();
    }
    let byte_artifacts = byte_base.join("worktrees/registered/.orchestra-artifacts");
    for index in 0..16u64 {
        let file = std::fs::File::create(byte_artifacts.join(format!("{:064x}", 0x20000 + index))).unwrap();
        file.set_len(16 * 1024 * 1024).unwrap();
        file.sync_all().unwrap();
        std::fs::set_permissions(
            byte_artifacts.join(format!("{:064x}", 0x20000 + index)),
            std::fs::Permissions::from_mode(0o400),
        )
        .unwrap();
    }
    let byte_identity = blob::worktree_identity(&byte_root, "registered").unwrap();
    assert!(blob::publish(&byte_root, "registered", &byte_identity, &"f".repeat(64), b"x").is_err());
    std::fs::remove_dir_all(byte_base).unwrap();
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
    let marker = b"protected blob fixture: uid=0; publish, read, identity, symlink, occupied, orphan quota, concurrent cap, retry, and byte cap passed\n";
    assert_eq!(
        // SAFETY: the static marker is valid for the indicated length; fd 2 is this test process's stderr.
        unsafe { libc::write(2, marker.as_ptr().cast(), marker.len()) },
        marker.len() as isize
    );
}
