//! The directory is selected by the host. Never reopen a name after verification.
use std::fs::{File, OpenOptions};
use std::io;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

pub(super) fn create(directory: &Path) -> io::Result<File> {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let mut options = OpenOptions::new();
    options.read(true).write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_FLAG_DELETE_ON_CLOSE: u32 = 0x0400_0000;
        options.share_mode(0).custom_flags(FILE_FLAG_DELETE_ON_CLOSE);
    }
    for _ in 0..16 {
        let id = NEXT.fetch_add(1, Ordering::Relaxed);
        let path = directory.join(format!(".fabric-open-{}-{id}", std::process::id()));
        let file = match options.open(&path) {
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            other => other?,
        };
        #[cfg(unix)]
        std::fs::remove_file(&path)?;
        return Ok(file);
    }
    Err(io::ErrorKind::AlreadyExists.into())
}
