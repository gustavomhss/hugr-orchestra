use crate::{LINUX, WINDOWS};
use fabric_intelligence::read::trace::{Detail, Error, Trace};
use serde_json::{Value, json};

fn document() -> Value {
    serde_json::from_slice(WINDOWS).unwrap()
}
fn parse(doc: &Value) -> Result<Trace, Error> {
    let bytes = serde_json::to_vec(doc).unwrap();
    compare(&bytes)
}

// CI passes the captured output of these fixture-only tests to parity.mjs.
fn compare(bytes: &[u8]) -> Result<Trace, Error> {
    let parsed = Trace::read(bytes, bytes.len());
    let text = std::str::from_utf8(bytes).unwrap();
    let page = parsed.as_ref().ok().map(|t| {
        let p = t.replay(1).unwrap();
        json!([p.cursor, p.missing, p.events.iter().map(|e| e.seq).collect::<Vec<_>>()])
    });
    println!("C2-PARITY {}", json!([text, page]));
    parsed
}

#[test]
fn c0_rejections() {
    for (field, bad) in [
        ("/execution/version", json!(2)),
        ("/execution/target/capabilities/cpu", json!(true)),
        ("/events/1/resources", json!({})),
        ("/events/1/resources/rssBytes", json!(-1)),
        ("/events/1/executionId", json!("other")),
        ("/events/1/seq", json!(1)),
        ("/events/2/outcome/exitCode", Value::Null),
        (
            "/events/2",
            json!({"executionId":"run-win","seq":3,"atMs":1790000000100u64,"type":"tree-stopped"}),
        ),
        ("/events/4/artifact/sha256", json!("wrong")),
        ("/events/4/type", json!("future")),
        ("/events", json!([])),
        ("/execution/id", json!("../../file")),
        ("/events/1/atMs", json!(9007199254740992u64)),
        ("/events/1/resources/rssBytes", json!(null)),
        ("/events/2/outcome/exitCode", json!(4294967296u64)),
        ("/events/2/outcome/signal", json!("SIGKILL")),
    ] {
        let mut v = document();
        *v.pointer_mut(field).unwrap() = bad;
        assert!(parse(&v).is_err(), "accepted {field}");
    }
    let mut v = document();
    v["events"][0]["env"] = json!("private");
    let err = parse(&v).unwrap_err();
    assert!(!format!("{err:?} {err}").contains("private"));
    assert_eq!(compare(b"{").unwrap_err(), Error::Json);
}

#[test]
fn strict_sequence_even_when_both_events_are_samples() {
    let mut v = document();
    let e = v["events"][1].clone();
    v["events"].as_array_mut().unwrap().insert(2, e);
    assert!(parse(&v).is_err());
}

#[test]
fn exclusive_cursor_and_real_holes() {
    let trace = compare(WINDOWS).unwrap();
    let p = trace.replay(2).unwrap();
    assert_eq!((p.cursor, p.missing), (5, 0));
    assert_eq!(p.events.iter().map(|e| e.seq).collect::<Vec<_>>(), [3, 4, 5]);
    assert!(matches!(p.events[0].detail, Detail::RootExited(_)));
    assert!(matches!(p.events[1].detail, Detail::TreeStopped));
    assert!(matches!(p.events[2].detail, Detail::Artifact(_)));
    let trace = compare(LINUX).unwrap();
    let p = trace.replay(1).unwrap();
    assert_eq!((p.cursor, p.missing, p.events.len(), p.events[0].seq), (4, 2, 1, 4));
    assert_eq!(trace.replay(2).unwrap().missing, 1);
    let end = trace.replay(4).unwrap();
    assert_eq!((end.cursor, end.missing, end.events.len()), (4, 0, 0));
    for cursor in [-1, 5] {
        assert_eq!(trace.replay(cursor).unwrap_err(), Error::Cursor);
    }
}

#[test]
fn safe_numbers_and_utf16() {
    for (name, ok) in [
        ("á".repeat(128), true),
        ("😀".repeat(64), true),
        ("😀".repeat(65), false),
        ("\u{feff}".into(), false),
        ("\u{85}".into(), true),
        ("a\nb".into(), false),
    ] {
        let mut v = document();
        v["execution"]["session"]["name"] = json!(name);
        assert_eq!(parse(&v).is_ok(), ok);
    }
    for n in ["1", "1.0", "1e0"] {
        let text = std::str::from_utf8(WINDOWS)
            .unwrap()
            .replacen("\"seq\": 1,", &format!("\"seq\": {n},"), 1);
        assert_eq!(compare(text.as_bytes()).unwrap().events()[0].seq, 1);
    }
}

#[test]
fn escaped_utf16_requires_pairs() {
    // Inject raw JSON escapes. Rust strings cannot hold an isolated surrogate.
    let raw = std::str::from_utf8(WINDOWS).unwrap();
    for escaped in [
        r"\ud800",
        r"\udfff",
        r"a\ud800b",
        r"\udfff\ud800",
        r"\ud800\ud800\udc00",
    ] {
        let text = raw.replacen("Checkout", escaped, 1);
        assert_eq!(compare(text.as_bytes()).unwrap_err(), Error::Json);
    }
    for (escaped, name) in [
        (r"\ud800\udc00", "\u{10000}"),
        (r"\udbff\udfff", "\u{10ffff}"),
        (r"\ud83d\ude00", "😀"),
    ] {
        let text = raw.replacen("Checkout", escaped, 1);
        assert_eq!(compare(text.as_bytes()).unwrap().execution().name, name);
    }
}

#[test]
fn missing_start_alone_cannot_hide_exit() {
    let mut v = document();
    v["events"] = json!([v["events"][3]]);
    v["events"][0]["seq"] = json!(2);
    assert!(parse(&v).is_err());
    v["events"][0]["seq"] = json!(3);
    assert_eq!(parse(&v).unwrap().replay(0).unwrap().missing, 2);
    for seq in [4u64, 9007199254740991] {
        let mut v: Value = serde_json::from_slice(LINUX).unwrap();
        v["events"][1]["seq"] = json!(seq);
        let t = parse(&v).unwrap();
        let p = t.replay(0).unwrap();
        assert_eq!(p.events.len(), 2);
        assert_eq!(p.missing, seq - 2);
    }
}

#[test]
fn outcome_fields_are_required_and_times_do_not_reorder() {
    let mut v = document();
    v["events"][2]["outcome"] = json!({"reason":"signal","signal":"SIGTERM","exitCode":null});
    v["events"][2]["atMs"] = json!(1);
    assert_eq!(parse(&v).unwrap().events()[2].seq, 3);
    v["events"][2]["outcome"].as_object_mut().unwrap().remove("exitCode");
    assert!(parse(&v).is_err());
}
