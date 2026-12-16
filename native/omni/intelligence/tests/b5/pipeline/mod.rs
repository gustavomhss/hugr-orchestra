//! Controlled C1 events. The hosted replay takes the measured B1–B4 test names.
use super::*;
use fabric_intelligence::{
    artifacts::verify::{Error, Opening, Usage, Version},
    live::{
        observe::Observation,
        readers::{Block, Channel, End, Readers, Timeline},
        source::{Follow, Service, Stage},
        view,
    },
    read::{
        inspect::{Evidence, Move, Reference, Selection, inspect},
        trace::{Detail, Trace},
    },
};
use std::fs;

// The fixture producer, independent of the assertions on the observations.
fn filter(rows: &str) -> (i32, String, String) {
    let mut failures = 0;
    for (line, row) in rows.lines().enumerate().skip(2) {
        let record: Value = serde_json::from_str(row).unwrap();
        match record["status"].as_str() {
            Some("ok") => (),
            Some("failed") => failures += 1,
            _ => {
                return (
                    2,
                    format!("linha {} sem status", line + 1),
                    format!("{failures} falhas"),
                );
            }
        }
    }
    (0, String::new(), format!("{failures} falhas"))
}

fn stage(id: &str, code: i32, report: Option<&str>) -> Trace {
    use sha2::{Digest, Sha256};
    let mut doc: Value = serde_json::from_slice(TRACE).unwrap();
    doc["execution"]["id"] = json!(id);
    let events = doc["events"].as_array_mut().unwrap();
    events[2]["outcome"]["exitCode"] = json!(code);
    if let Some(text) = report {
        events[4]["artifact"]["bytes"] = json!(text.len());
        events[4]["artifact"]["sha256"] = json!(format!("{:x}", Sha256::digest(text.as_bytes())));
    } else {
        events.pop();
    }
    for event in events {
        event["executionId"] = json!(id);
    }
    Trace::read(serde_json::to_vec(&doc).unwrap().as_slice(), 65536).unwrap()
}

#[test]
fn diagnose_before_accepting_checkout() {
    let names = std::env::var_os("FABRIC_B5_CASES").map_or_else(
        || (1..=82).map(|n| format!("fixture{n}")).collect::<Vec<_>>(),
        |p| fs::read_to_string(p).unwrap().lines().map(String::from).collect(),
    );
    assert_eq!(names.len(), 82);
    let out = std::env::temp_dir().join(format!("b5-p7-{}", std::process::id()));
    fs::create_dir(&out).unwrap();
    let file = out.join("report");
    for (expected, limit) in [([0, 2, 0], 82), ([1, 0, 0], 82), ([0, 0, 0], 10), ([0, 0, 0], 82)] {
        let mut rows = String::from("P7\nlibtest\n");
        for (i, name) in names.iter().take(limit).enumerate() {
            let mut row = json!({"name":name});
            if expected[1] == 0 || i != 81 {
                row["status"] = json!(if i == 0 && expected[0] == 1 { "failed" } else { "ok" });
            }
            rows.push_str(&row.to_string());
            rows.push('\n');
        }
        let (filter_code, diagnosis, report) = filter(&rows);
        fs::write(&file, &report).unwrap();
        let traces = [
            stage("91", expected[0], None),
            stage("92", filter_code, None),
            stage("93", 0, Some(&report)),
        ];
        let ids = traces.each_ref().map(|t| Attempt::from_trace("local", t.execution()));
        let sources = traces.each_ref().map(|t| Evidence::trace("local", t));
        let mut f = Follow::open("local", "P7", G, true).unwrap();
        let mut request = Request {
            id: "P7".into(),
            session: ids[0].session.clone(),
            target: Some(ids[0].target.clone()),
            services: vec![Service {
                name: "api".into(),
                execution: "80".into(),
                created: false,
            }],
            stages: vec![Stage::Unknown; 3],
            execution: None,
            state: State::Queued("capacity".into()),
            ..request()
        };
        f.update(f.ticket(), 1, request.clone()).unwrap();
        request.stages = ids.iter().map(|a| Stage::Started(a.execution.clone())).collect();
        request.state = State::Active;
        f.update(f.ticket(), 2, request.clone()).unwrap();
        let mut divergent = request.clone();
        divergent.mission = Some("M43".into());
        assert_eq!(
            f.update(f.ticket(), 3, divergent),
            Err(fabric_intelligence::live::Error::Conflict)
        );
        assert_eq!(f.read(G).unwrap().0, Some(&request));
        let mut suite = Observation::open(ids[0].clone(), G).unwrap();
        let mut s = sample(limit as u64);
        s.count = Some(Count {
            key: ["libtest", "completed", "casos", "suite", "P7"].map(String::from),
            completed: limit as u64,
            total: Some(names.len() as u64),
        });
        suite.record(&ids[0], suite.ticket(), 1, s, G).unwrap();
        let progress = view::local(&f, Some(&suite), G, 31000).unwrap();
        assert!(progress.contains(&format!("{limit} casos")) && progress.contains("de 82"));
        let mut codes = vec![];
        for (i, key) in ids.iter().enumerate() {
            let mut agent = Timeline::new(key, G).unwrap();
            agent.select(Selection::new("trace", 3, 3));
            let (point, newer) = agent.read(&sources[i], G).unwrap();
            assert!(newer);
            let citation = Reference::parse(&serde_json::to_vec(&point.citation).unwrap(), 4096).unwrap();
            let whole = Reference::whole("local", &key.target, &key.execution);
            let human = inspect(&sources, &whole, |_| Access::Allowed).unwrap();
            let reopened = inspect(&sources, &citation, |_| Access::Allowed).unwrap();
            let mut focus = human.citation.selection.unwrap();
            for _ in 0..2 {
                if focus.from_seq == 3 {
                    break;
                }
                focus = sources[i].navigate(&focus, Move::Previous).unwrap();
            }
            assert_eq!(Some(focus), citation.selection);
            assert_eq!(reopened.events, &traces[i].events()[2..3]);
            assert!(inspect(&sources, &citation, |_| Access::Denied).is_err());
            let Detail::RootExited(ref outcome) = reopened.events[0].detail else {
                panic!()
            };
            let code = outcome.code.unwrap() as i32;
            codes.push(code);
            let mut obs = Observation::open(key.clone(), G).unwrap();
            let x = Sample {
                exit: Some(code),
                count: None,
                cleaned: true,
                drained: true,
                ..sample(0)
            };
            obs.record(key, obs.ticket(), 1, x, G).unwrap();
            let text = view::local(&f, Some(&obs), G, 31000).unwrap();
            assert!(text.contains(&format!("etapa {}/3", i + 1)) && text.contains(&format!("saída da raiz {code}")));
            if i == 1 && code == 2 {
                assert_eq!(citation.execution_id, "92");
                let mut pool = Readers::new(key.clone(), Channel::Stderr, 1, 128).unwrap();
                let r = pool.join(G).unwrap();
                let b = Block {
                    attempt: key,
                    channel: Channel::Stderr,
                    id: 1,
                    start: 0,
                    data: diagnosis.as_bytes(),
                    lost_before: Some(0),
                    dropped: Some(0),
                    end: End::Complete,
                };
                assert!(pool.queue(r, G, &b).unwrap());
                assert_eq!(pool.pending(r, G).unwrap().unwrap().bytes, b"linha 84 sem status");
                assert!(pool.pending(r, NO).is_err());
                assert_eq!(pool.usage(), (0, 0));
                assert!(!text.contains("status") && text.contains("raiz 2"));
            }
        }
        assert_eq!(codes, expected);
        let accept = codes.iter().all(|n| *n == 0) && limit == names.len();
        assert_eq!(accept, expected == [0, 0, 0] && limit == 82);
        request.state = State::Finished(if accept { "passed" } else { "not approved" }.into(), 32000);
        f.update(f.ticket(), 3, request).unwrap();
        assert!(
            view::local(&f, None, G, 32000)
                .unwrap()
                .contains(if accept { "passed" } else { "not approved" })
        );
        let mut selected = Selection::new("trace", 3, 3);
        for _ in 0..2 {
            selected = sources[2].navigate(&selected, Move::Next).unwrap();
        }
        let mut reference = Reference::whole("local", &ids[2].target, "93");
        reference.selection = Some(selected);
        let page = inspect(&sources, &reference, |_| Access::Allowed).unwrap();
        let Detail::Artifact(ref artifact) = page.events[0].detail else {
            panic!()
        };
        let v = Version {
            origin: "local",
            target: &ids[2].target,
            session: &ids[2].session,
            execution: "93",
            artifact,
        };
        let open = Opening {
            directory: &out,
            limit: 64,
            binding: Some(v),
        };
        let mut bytes = vec![];
        let mut read = || {
            open.deliver(
                v,
                || Access::Allowed,
                || fs::File::open(&file),
                |part| {
                    bytes.extend_from_slice(part);
                    Ok(())
                },
                &mut Usage::default(),
            )
        };
        read().unwrap();
        fs::write(&file, report.replacen(['0', '1'], "9", 1)).unwrap();
        assert_eq!(read(), Err(Error::Changed));
        assert_eq!(bytes, if expected[0] == 1 { b"1 falhas" } else { b"0 falhas" });
        println!("B5-P7 controlled codes={codes:?} cases={limit} approved={accept}");
    }
    fs::remove_dir_all(out).unwrap();
}
