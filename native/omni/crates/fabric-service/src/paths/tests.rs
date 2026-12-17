//! Filesystem boundary tests for singleton locks and stale sockets.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::os::unix::fs::symlink;
use std::sync::atomic::{AtomicU64, Ordering};

use super::*;

static NEXT: AtomicU64 = AtomicU64::new(1);

struct Temp(PathBuf);

impl Temp {
    fn new() -> Self {
        let parent = std::env::temp_dir().canonicalize().unwrap();
        let path = parent.join(format!(
            "fabric-service-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        DirBuilder::new().mode(0o700).create(&path).unwrap();
        Self(path)
    }
}

impl Drop for Temp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn singleton_and_stale_socket_recovery_preserve_private_modes() {
    let temp = Temp::new();
    let socket = temp.0.join("service.sock");
    let stale = UnixListener::bind(&socket).unwrap();
    fs::set_permissions(&socket, fs::Permissions::from_mode(0o600)).unwrap();
    drop(stale);
    let first = bind(&temp.0).unwrap();
    assert_eq!(fs::metadata(&socket).unwrap().mode() & 0o777, 0o600);
    assert_eq!(fs::metadata(temp.0.join("service.lock")).unwrap().mode() & 0o777, 0o600);
    assert!(bind(&temp.0).is_err());
    drop(first);
    assert!(!socket.exists());
    assert!(bind(&temp.0).is_ok());
}

#[test]
fn refuses_symlink_socket_and_lock_without_touching_targets() {
    for name in ["service.sock", "service.lock"] {
        let temp = Temp::new();
        let target = temp.0.join("sentinel");
        fs::write(&target, b"unchanged").unwrap();
        symlink(&target, temp.0.join(name)).unwrap();
        assert!(bind(&temp.0).is_err());
        assert_eq!(fs::read(&target).unwrap(), b"unchanged");
    }
}

#[test]
fn refuses_public_directory_and_existing_live_listener() {
    let temp = Temp::new();
    fs::set_permissions(&temp.0, fs::Permissions::from_mode(0o755)).unwrap();
    assert!(bind(&temp.0).is_err());
    fs::set_permissions(&temp.0, fs::Permissions::from_mode(0o700)).unwrap();
    let socket = temp.0.join("service.sock");
    let listener = UnixListener::bind(&socket).unwrap();
    fs::set_permissions(&socket, fs::Permissions::from_mode(0o600)).unwrap();
    assert!(bind(&temp.0).is_err());
    assert!(socket.exists());
    drop(listener);
}
