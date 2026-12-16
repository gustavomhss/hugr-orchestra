//! Private, independent output sets on the actual hosted volume. No process runner.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
use fabric_intelligence::{
    Access,
    artifacts::{
        delivery::*,
        verify::{self, Usage, Version},
    },
    budget::{Budget, Usage as Caps},
    read::trace::Artifact,
};
use sha2::{Digest, Sha256};
use std::{
    cell::Cell,
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::Instant,
};

#[path = "b4/cost.rs"]
mod cost;
#[path = "b4/journey/mod.rs"]
mod journey;
#[path = "b4/preserve/mod.rs"]
mod preserve;
#[path = "b4/publish/mod.rs"]
mod publish;

const CAPS: Caps = Caps {
    disk: 8 << 20,
    memory: 512 << 10,
    io: 4,
};
struct Area {
    root: PathBuf,
    private: PathBuf,
    public: PathBuf,
    source: PathBuf,
}
impl Area {
    fn new() -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let root = std::env::var_os("FABRIC_B4_VOLUME")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join(format!(
                "fabric-b4-{}-{}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
        let builder = fs::DirBuilder::new();
        #[cfg(unix)]
        let builder = {
            use std::os::unix::fs::DirBuilderExt;
            let mut private_builder = builder;
            private_builder.mode(0o700);
            private_builder
        };
        let private = root.join("private");
        let public = root.join("output");
        let source = root.join("work");
        for p in [&root, &private, &public] {
            builder.create(p).unwrap()
        }
        fs::write(&source, b"hello").unwrap();
        Self {
            root,
            private,
            public,
            source,
        }
    }
    fn depot(&self, b: &Budget) -> Depot {
        Depot::new(&self.private, b.clone()).unwrap()
    }
    fn count(&self) -> usize {
        fs::read_dir(&self.private).unwrap().count()
    }
}
impl Drop for Area {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}
struct Auth {
    now: Cell<u64>,
    access: Cell<Access>,
    stop: Cell<bool>,
    calls: Cell<usize>,
}
impl Auth {
    fn new() -> Self {
        Self {
            now: Cell::new(1),
            access: Cell::new(Access::Allowed),
            stop: Cell::new(false),
            calls: Cell::new(0),
        }
    }
}
impl Authority for Auth {
    fn now(&self) -> u64 {
        self.now.get()
    }
    fn cancelled(&self) -> bool {
        self.stop.get()
    }
    fn check(&self, _: Version<'_>, action: Action<'_>) -> Access {
        if matches!(action, Action::Publish(_)) {
            self.calls.set(self.calls.get() + 1)
        }
        self.access.get()
    }
}
fn artifact(id: &str, bytes: &[u8]) -> Artifact {
    Artifact {
        id: id.into(),
        bytes: bytes.len() as u64,
        sha256: format!("{:x}", Sha256::digest(bytes)),
    }
}
fn version<'a>(a: &'a Artifact, execution: &'a str) -> Version<'a> {
    Version {
        origin: "local",
        target: "host",
        session: "checkout",
        execution,
        artifact: a,
    }
}
fn source<'a>(v: Version<'a>, p: &'a Path) -> Option<Finalized<'a>> {
    Some(Finalized {
        binding: v,
        source: p,
        until: 100,
    })
}
fn stable<'a>(d: &'a Depot, v: Version<'a>, path: &'a Path) -> Asset<'a> {
    d.preserve(
        v,
        source(v, path),
        Retention::Stable,
        &Auth::new(),
        &mut Usage::default(),
    )
    .unwrap()
}
fn output<'a>(asset: &'a Asset<'a>, name: &'a str) -> Output<'a> {
    Output {
        asset,
        name,
        version: asset.version(),
    }
}
fn read(asset: &Asset<'_>, a: &impl Authority) -> Result<Vec<u8>, Error> {
    let mut out = vec![];
    asset.read(asset.version(), a, &mut Usage::default(), |chunk| {
        out.extend_from_slice(chunk);
        Ok(())
    })?;
    Ok(out)
}
fn copy() -> Retention {
    Retention::Copy {
        limit: 1024 * 1024,
        until: 200,
    }
}
