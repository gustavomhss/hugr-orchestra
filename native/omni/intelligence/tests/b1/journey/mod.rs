//! Cross-package journeys, including bounded source samples shared with B2 and B3.
#[path = "../../../examples/inspect/console.rs"]
mod console;
#[path = "../../../examples/inspect/presentation.rs"]
mod presentation;
#[path = "../../../examples/inspect/reader.rs"]
mod reader;

use fabric_intelligence::Access;
use fabric_intelligence::{
    coverage::covered,
    read::inspect::{Evidence, Move, Reference, Selection, inspect},
};
use presentation::Answer;

#[test]
fn windows_keyboard_and_agent_reopen_the_same_point() {
    use std::time::Instant;
    let start = Instant::now();
    let t = reader::load("run-win").unwrap();
    let src = Evidence::trace("local", &t);
    let sources = std::slice::from_ref(&src);
    let r = Reference::whole("local", "win-1", "run-win");
    let v = inspect(sources, &r, reader::public_fixture).unwrap();
    let cold = start.elapsed();
    let s = v.citation.selection.as_ref().unwrap();
    assert_eq!(s.from_seq, 3);
    let answer = Answer::new(&v, t.execution(), s);
    let output = serde_json::to_string(&answer).unwrap();
    for fact in ["4 MiB", "25 ms", "+40 ms", "código 1", "60 ms", "+100 ms", "+105 ms"] {
        assert!(output.contains(fact), "missing {fact}");
    }
    for fact in &answer.facts {
        let ref_bytes = serde_json::to_vec(&fact.reference).unwrap();
        let other = Reference::parse(&ref_bytes, 4096).unwrap();
        assert_eq!(
            inspect(sources, &other, reader::public_fixture).unwrap().citation,
            fact.reference
        );
    }
    let mut r = answer.focus;
    let start = Instant::now();
    let cleanup = src.navigate(s, Move::Next).unwrap();
    r.selection = Some(src.navigate(&cleanup, Move::Next).unwrap());
    let file = inspect(sources, &r, reader::public_fixture).unwrap();
    let warm = start.elapsed();
    let mut bytes = vec![];
    let start = Instant::now();
    reader::report(&file, &mut bytes).unwrap();
    let verified = start.elapsed();
    println!(
        "C2-JOURNEY trace_bytes={} answer_bytes={} report_bytes={} open_ns={} navigate_ns={} verify_ns={}",
        crate::WINDOWS.len(),
        output.len(),
        bytes.len(),
        cold.as_nanos(),
        warm.as_nanos(),
        verified.as_nanos()
    );
    assert_eq!(bytes, b"hello");
    // Let the Windows CI reader sample this live process's peak working set.
    #[cfg(windows)]
    if std::env::var_os("FABRIC_B1_SAMPLE_RSS").is_some() {
        use std::io::{Read, Write};
        std::io::stdout().flush().unwrap();
        let mut ack = [0];
        std::io::stdin().read_exact(&mut ack).unwrap();
        assert_eq!(ack, [1]);
    }
    bytes.clear();
    assert_eq!(
        reader::report_from(&file, || Ok(&b"jello"[..]), &mut bytes),
        Err(fabric_intelligence::artifacts::verify::Error::Changed)
    );
    assert!(bytes.is_empty());
    assert_eq!(file.citation, r);
    assert_eq!(src.navigate(s, Move::First).unwrap().from_seq, 1);
    assert_eq!(src.navigate(s, Move::Last).unwrap().from_seq, 5);

    r.selection = Some(Selection::new("trace", 2, 2));
    let explicit = inspect(sources, &r, reader::public_fixture).unwrap();
    let back = inspect(sources, &explicit.citation, reader::public_fixture).unwrap();
    assert_eq!(back.events, &t.events()[1..2]);
}

#[test]
fn linux_whole_attempt_and_citation_agree() {
    let t = reader::load("run-linux").unwrap();
    let source = Evidence::trace("local", &t);
    let sources = std::slice::from_ref(&source);
    let r = Reference::whole("local", "linux-1", "run-linux");
    let v = inspect(sources, &r, reader::public_fixture).unwrap();
    let a = Answer::new(&v, t.execution(), v.citation.selection.as_ref().unwrap());
    assert_eq!((a.cpu.as_str(), a.memory.as_str()), ("unsupported", "unknown"));
    assert_eq!(a.missing, 2);
    assert!(a.facts.iter().any(|f| f.text.contains("desconhecida")));
    let again = inspect(sources, &a.focus, reader::public_fixture).unwrap();
    assert!(again.events.is_empty());
    assert_eq!(again.missing, 2);
    assert_eq!(again.cleanup.unwrap().seq, 4);
    use fabric_intelligence::read::inspect::Error;
    for (access, expected) in [(Access::Denied, Error::Denied), (Access::Reconnect, Error::Reconnect)] {
        assert_eq!(inspect(sources, &a.focus, |_| access).unwrap_err(), expected);
    }
}

#[test]
fn coverage_is_per_stream_and_unknown_is_not_zero() {
    let out = ("local", "run-win", "stdout");
    let err = ("local", "run-win", "stderr");
    assert_eq!(covered((&out, Some(0..48)), (&out, Some(32..64))), Some(64));
    assert_eq!(covered((&out, Some(32..64)), (&out, Some(0..48))), Some(64));
    assert_eq!(covered((&out, Some(0..48)), (&err, Some(32..64))), None);
    assert_eq!(covered((&out, None), (&out, Some(32..64))), None);
    assert_eq!(covered((&out, Some(0..64)), (&out, Some(2..2))), Some(64));
    assert_eq!(covered((&out, Some(0..8)), (&out, Some(32..64))), Some(40));
}

#[test]
fn actual_input_and_agent_output_round_trip() {
    fn run(args: &[&str], keys: &[u8]) -> String {
        let mut output = vec![];
        console::run(args.iter().map(|s| s.to_string()), keys, &mut output).unwrap();
        String::from_utf8(output).unwrap()
    }
    let from_keys = run(&["run-win"], b"\x1b[H\n\x1b[C\nc\n\x1b[F\no\nq\n");
    assert!(from_keys.lines().any(|line| line == "hello"));
    let at_sample = from_keys.lines().find(|line| line.starts_with('{')).unwrap();
    let from_agent = run(&[at_sample, "--agent"], b"");
    assert_eq!(from_agent.lines().count(), 1);
    let response: serde_json::Value = serde_json::from_str(&from_agent).unwrap();
    assert_eq!(response["focus"]["selection"]["fromSeq"], 2);
    assert!(!from_agent.contains("hello"));
    let linux = run(&["run-linux", "--agent"], b"");
    let response: serde_json::Value = serde_json::from_str(&linux).unwrap();
    let citation = response["focus"].to_string();
    let screen = run(&[&citation], b"q\n");
    assert!(screen.contains("2 posições ausentes") && screen.contains("desconhecida"));
}
