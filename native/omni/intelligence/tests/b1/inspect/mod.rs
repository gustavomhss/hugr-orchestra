use crate::{LINUX, WINDOWS, open};
use fabric_intelligence::Access;
use fabric_intelligence::read::{
    inspect::{Error, Evidence, Move, Reference, Selection, inspect},
    trace::Detail,
};

#[test]
fn exact_selection_does_not_consume_or_change_replay() {
    let t = open(WINDOWS);
    let full = Evidence::trace("local", &t);
    let mut r = Reference::whole("local", "win-1", "run-win");
    let sources = std::slice::from_ref(&full);
    let focus = inspect(sources, &r, |_| Access::Allowed).unwrap();
    assert_eq!(focus.events, &t.events()[2..3]);
    assert_eq!(focus.age_ms, Some(25));
    assert_eq!(focus.sample, Some(&t.events()[1]));
    assert_eq!(focus.cleanup, Some(&t.events()[3]));
    assert_eq!(focus.next_artifact, Some(&t.events()[4]));
    assert_eq!(focus.root.unwrap().at_ms - focus.started_ms.unwrap(), 40);
    assert_eq!(focus.cleanup.unwrap().at_ms - focus.root.unwrap().at_ms, 60);
    r.selection = Some(Selection::new("trace", 2, 2));
    let selected = inspect(sources, &r, |_| Access::Allowed).unwrap();
    assert!(matches!(selected.events[0].detail, Detail::Sample(_)));
    let bytes = serde_json::to_vec(&selected.citation).unwrap();
    let citation = Reference::parse(&bytes, bytes.len()).unwrap();
    assert_eq!(
        inspect(sources, &citation, |_| Access::Allowed).unwrap().events,
        &t.events()[1..2]
    );
    assert_eq!(t.replay(3).unwrap().events[0].seq, 4);
    let limited = Evidence::window("local", "trace", t.execution(), &t.events()[1..], 2).unwrap();
    assert_eq!(
        inspect(&[limited], &citation, |_| Access::Allowed).unwrap().events,
        selected.events
    );
}

#[test]
fn gap_is_a_single_stop_and_not_a_result() {
    let t = open(LINUX);
    let src = Evidence::trace("local", &t);
    let sources = std::slice::from_ref(&src);
    let mut r = Reference::whole("local", "linux-1", "run-linux");
    let v = inspect(sources, &r, |_| Access::Allowed).unwrap();
    assert_eq!(v.missing, 2);
    assert!(v.events.is_empty() && v.root.is_none());
    assert_eq!(v.cleanup, Some(&t.events()[1]));
    let gap = v.citation.selection.unwrap();
    assert_eq!(gap, Selection::new("trace", 2, 3));
    let end = src.navigate(&gap, Move::Next).unwrap();
    assert_eq!(end.from_seq, 4);
    assert_eq!(src.navigate(&end, Move::Previous).unwrap(), gap);
    for (a, b, error) in [(3, 2, Error::Range), (5, 5, Error::Outside), (0, 2, Error::Range)] {
        r.selection = Some(Selection::new("trace", a, b));
        assert_eq!(inspect(sources, &r, |_| Access::Allowed).unwrap_err(), error);
    }
    let part = Evidence::window("local", "trace", t.execution(), &t.events()[1..], 4).unwrap();
    r.selection = Some(gap);
    assert_eq!(inspect(&[part], &r, |_| Access::Allowed).unwrap_err(), Error::Outside);
    r.selection = None;
    let empty = Evidence::window("local", "trace", t.execution(), &[], 4).unwrap();
    assert_eq!(inspect(&[empty], &r, |_| Access::Allowed).unwrap_err(), Error::Empty);
}

#[test]
fn never_substitute_a_copy_or_inherit_authority() {
    let t = open(LINUX);
    let sources = [Evidence::trace("local", &t), Evidence::trace("local", &t)];
    let mut r = Reference::whole("local", "linux-1", "run-linux");
    assert_eq!(
        inspect(&sources, &r, |_| Access::Allowed).unwrap_err(),
        Error::Ambiguous
    );
    let single = &sources[..1];
    let valid = std::cell::Cell::new(Access::Allowed);
    let access = |_: &Evidence<'_>| valid.get();
    let citation = inspect(single, &r, access).unwrap().citation;
    valid.set(Access::Denied);
    assert_eq!(inspect(single, &citation, access).unwrap_err(), Error::Denied);
    r.session_id = Some("other".into());
    assert_eq!(inspect(single, &r, |_| Access::Allowed).unwrap_err(), Error::Reference);
    r.session_id = None;
    r.selection = Some(Selection::new("other", 2, 3));
    assert_eq!(inspect(single, &r, |_| Access::Allowed).unwrap_err(), Error::Reference);
    let mut value = serde_json::to_value(&r).unwrap();
    value["selection"] = serde_json::Value::Null;
    assert!(Reference::parse(&serde_json::to_vec(&value).unwrap(), 4096).is_err());
    assert!(Reference::parse(b"{}", 2).is_err());
}

#[test]
fn wire_references_require_named_fields() {
    for raw in [
        r#"["inspect",1,"local","win-1","run-win", "checkout-1", ["trace",2,3]]"#,
        r#"{"kind":"inspect","version":1,"originId":"local","targetId":"win-1","executionId":"run-win","selection":["trace",2,3]}"#,
        r#"{"kind":{"inspect":null},"version":1,"originId":"local","targetId":"win-1","executionId":"run-win"}"#,
    ] {
        assert_eq!(Reference::parse(raw.as_bytes(), 4096), Err(Error::Reference));
    }
}
