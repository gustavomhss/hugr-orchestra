//! A recorded reference is a locator. Every historical read rechecks both grants.
use super::*;
use fabric_intelligence::artifacts::{
    delivery as files,
    verify::{Usage as Work, Version},
};

struct Participant<'a>(&'a History, &'a Reader);
impl files::Authority for Participant<'_> {
    fn now(&self) -> u64 {
        self.1.now()
    }
    fn check(&self, _: Version<'_>, _: files::Action<'_>) -> Access {
        self.0.artifact_access(self.1, 5)
    }
}

pub(super) fn reopen(dir: &Dir, h: &History, budget: &Budget) {
    let who = Reader::new();
    let (p, s, _) = h.summary(&who).unwrap();
    let event = s.first_reference.as_ref().unwrap();
    assert_eq!(event.seq, 5);
    let Detail::Artifact(artifact) = &event.detail else {
        panic!()
    };
    let a = &p.key.attempt;
    let v = Version {
        origin: &a.origin,
        target: &a.target,
        session: &a.session,
        execution: &a.execution,
        artifact,
    };
    let private = dir.0.join("copies");
    let builder = fs::DirBuilder::new();
    #[cfg(unix)]
    let builder = {
        use std::os::unix::fs::DirBuilderExt;
        let mut b = builder;
        b.mode(0o700);
        b
    };
    builder.create(&private).unwrap();
    let d = files::Depot::new(&private, budget.clone()).unwrap();
    let original = dir.0.join("report");
    fs::write(&original, b"hello").unwrap();
    let auth = Participant(h, &who);
    let mut work = Work::default();
    let copy = d
        .preserve(
            v,
            Some(files::Finalized {
                binding: v,
                source: &original,
                until: 10,
            }),
            files::Retention::Copy { limit: 5, until: 100 },
            &auth,
            &mut work,
        )
        .unwrap();
    fs::write(&original, b"other").unwrap();
    who.now.set(11);
    let mut bytes = vec![];
    copy.read(v, &auth, &mut work, |b| {
        bytes.extend_from_slice(b);
        Ok(())
    })
    .unwrap();
    assert_eq!(bytes, b"hello");
    who.access.set(Access::Denied);
    assert!(copy.read(v, &auth, &mut work, |_| panic!()).is_err());
    who.access.set(Access::Allowed);
    who.now.set(100);
    assert_eq!(copy.read(v, &auth, &mut work, |_| panic!()), Err(files::Error::Expired));
    assert_eq!(h.summary(&who).unwrap().1.root, s.root);
}
