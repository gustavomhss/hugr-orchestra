//! Explicit local host bindings. Never construct a path from an opaque event ID.
use fabric_intelligence::Access;
use fabric_intelligence::{
    artifacts::verify::{Error, Opening, Usage, Version},
    read::{
        inspect::{Evidence, View},
        trace::{Artifact, Detail, Trace},
    },
};
use std::{fs::File, io::Write, path::Path};

const FIXTURES: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../contracts/fixtures");

pub fn load(id: &str) -> Result<Trace, Box<dyn std::error::Error>> {
    let filename = match id {
        "run-win" => "windows-failure.json",
        "run-linux" => "linux-reconnect.json",
        _ => return Err("Select one of the two available attempts".into()),
    };
    Ok(Trace::read(File::open(Path::new(FIXTURES).join(filename))?, 64 * 1024)?)
}

pub fn public_fixture(source: &Evidence<'_>) -> Access {
    if source.origin() == "local"
        && source.stream() == "trace"
        && matches!(source.execution().id.as_str(), "run-win" | "run-linux")
    {
        Access::Allowed
    } else {
        Access::Denied
    }
}

pub fn report(view: &View<'_>, output: &mut impl Write) -> Result<(), Error> {
    report_from(view, || File::open(Path::new(FIXTURES).join("report.txt")), output)
}

pub fn report_from<R: std::io::Read>(
    view: &View<'_>,
    opener: impl FnOnce() -> std::io::Result<R>,
    output: &mut impl Write,
) -> Result<(), Error> {
    let r = &view.citation;
    let [event] = view.events else {
        return Err(Error::Unbound);
    };
    if view.missing != 0 || event.seq != 5 {
        return Err(Error::Unbound);
    }
    let Detail::Artifact(meta) = &event.detail else {
        return Err(Error::Unbound);
    };
    let public = Artifact {
        id: "report".into(),
        bytes: 5,
        sha256: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824".into(),
    };
    let binding = Version {
        origin: "local",
        target: "win-1",
        session: "checkout-1",
        execution: "run-win",
        artifact: &public,
    };
    let request = Version {
        origin: &r.origin_id,
        target: &r.target_id,
        session: r.session_id.as_deref().ok_or(Error::Unbound)?,
        execution: &r.execution_id,
        artifact: meta,
    };
    let dir = std::env::temp_dir();
    let opening = Opening {
        directory: &dir,
        limit: public.bytes,
        binding: Some(binding),
    };
    opening.deliver(
        request,
        || Access::Allowed,
        opener,
        |b| output.write_all(b),
        &mut Usage::default(),
    )
}
