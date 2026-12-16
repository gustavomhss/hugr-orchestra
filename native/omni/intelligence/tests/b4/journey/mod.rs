//! C1 test double. The production library owns no request journal or process launch.
use super::*;
use request::*;
use std::{collections::HashMap, sync::Mutex};

const REQ: Request<'static> = Request {
    key: "order-105",
    intent: "convert-v1",
};
#[derive(Default)]
struct Host {
    entries: Mutex<HashMap<String, (String, Answer)>>,
    generation: Cell<u32>,
    fail_intent: Cell<bool>,
    disconnect: Cell<u8>,
    admissions: Cell<u32>,
    starts: Cell<u32>,
    links: Cell<usize>,
}
impl Origin for Host {
    fn claim(&self, r: Request<'_>) -> Result<Option<Answer>, Failure> {
        let mut entries = self.entries.lock().unwrap();
        if let Some((intent, result)) = entries.get(r.key) {
            return if intent == r.intent {
                Ok(Some(result.clone()))
            } else {
                Err(Failure::Conflict)
            };
        }
        if self.fail_intent.get() {
            return Err(Failure::Unavailable);
        }
        entries.insert(r.key.into(), (r.intent.into(), Answer::Pending));
        Ok(None)
    }
    fn authorize_start(&self, _: Request<'_>) -> Result<(), Refusal> {
        if self.generation.get() != 0 {
            return Err(Refusal::MissionChanged);
        }
        self.admissions.set(self.admissions.get() + 1);
        Ok(())
    }
    fn confirm(&self, r: Request<'_>, answer: Answer) -> Result<Answer, Failure> {
        if self.disconnect.get() == 1 {
            return Err(Failure::Unavailable);
        }
        let mut entries = self.entries.lock().unwrap();
        let state = entries.get_mut(r.key).unwrap();
        assert_eq!(state.1, Answer::Pending);
        state.1 = answer.clone();
        if self.disconnect.get() == 2 {
            return Err(Failure::Unavailable);
        }
        Ok(answer)
    }
    fn recover(&self, key: &str) -> Result<Answer, Failure> {
        self.entries
            .lock()
            .unwrap()
            .get(key)
            .map(|(_, answer)| answer.clone())
            .ok_or(Failure::Unavailable)
    }
}
impl Host {
    fn counts(&self) -> (u32, u32, usize) {
        (self.admissions.get(), self.starts.get(), self.links.get())
    }
    fn appear(&self, asset: &Asset<'_>, target: &Target<'_>, ack: impl FnMut(usize, Effect) -> bool) -> Report {
        self.starts.set(self.starts.get() + 1);
        let a = Auth::new();
        let batch = target
            .prepare(&[output(asset, "report")], &a, &mut Usage::default())
            .unwrap();
        let d = batch.publish(&a, ack);
        self.links.set(self.links.get() + d.attempts);
        Report::from_delivery(asset.version().execution.into(), Some(0), None, d)
    }
}
#[test]
fn same_key_observes_pending_before_and_after_link() {
    let area = Area::new();
    let d = area.depot(&Budget::new(CAPS));
    let target = d.target(&area.public, true).unwrap();
    let metadata = artifact("report", b"hello");
    let asset = stable(&d, version(&metadata, "105"), &area.source);
    let host = Host::default();
    let answer = submit(&host, REQ, Some(&target), &["report"], |t| {
        assert_eq!(host.recover(REQ.key), Ok(Answer::Pending));
        let duplicate = submit(&host, REQ, Some(t), &["report"], |_| Report {
            execution: "duplicate".into(),
            root: None,
            tool_work: None,
            effects: vec![],
            pending: 0,
            failure: None,
        });
        assert_eq!(host.admissions.get(), 1);
        assert_eq!(duplicate, Ok(Answer::Pending));
        let conflict = Request { intent: "other", ..REQ };
        assert_eq!(
            submit(&host, conflict, Some(t), &["other"], |_| panic!()),
            Err(Failure::Conflict)
        );
        host.generation.set(2);
        host.appear(&asset, t, |_, effect| {
            assert_eq!(effect, Effect::Published);
            assert_eq!(
                submit(&host, REQ, Some(t), &["report"], |_| panic!()),
                Ok(Answer::Pending)
            );
            true
        })
    })
    .unwrap();
    let Answer::Attempt(ref facts) = answer else { panic!() };
    assert_eq!(
        (facts.execution.as_str(), facts.root, facts.tool_work, facts.success()),
        ("105", Some(0), None, Some(true))
    );
    assert_eq!(host.recover(REQ.key).unwrap(), answer);
    assert_eq!(submit(&host, REQ, None, &[], |_| panic!()).unwrap(), answer);
    assert_eq!(host.counts(), (1, 1, 1));
    assert_eq!(fs::read(area.public.join("report")).unwrap(), b"hello");
}
#[test]
fn no_start_without_durable_intent_mission_or_guarantees() {
    let area = Area::new();
    let d = area.depot(&Budget::new(CAPS));
    let target = d.target(&area.public, true).unwrap();
    let host = Host::default();
    host.fail_intent.set(true);
    assert_eq!(
        submit(&host, REQ, Some(&target), &["report"], |_| panic!()),
        Err(Failure::Unavailable)
    );
    host.fail_intent.set(false);
    assert_eq!(
        submit(&host, REQ, None, &["report"], |_| panic!()),
        Ok(Answer::NotStarted(Refusal::GuaranteeUnavailable))
    );
    // M42 -> M43 -> M42. Equal names cannot roll back the generation.
    host.generation.set(1);
    host.generation.set(2);
    let next = Request { key: "new", ..REQ };
    assert_eq!(
        submit(&host, next, Some(&target), &["report"], |_| panic!()),
        Ok(Answer::NotStarted(Refusal::MissionChanged))
    );
    assert_eq!(host.counts(), (0, 0, 0));
    assert_eq!(fs::read_dir(&area.public).unwrap().count(), 0);
}
#[test]
fn historical_open_and_fresh_destination() {
    let area = Area::new();
    let d = area.depot(&Budget::new(CAPS));
    let target = d.target(&area.public, true).unwrap();
    let meta = artifact("report", b"hello");
    let a = Auth::new();
    let v = version(&meta, "104");
    let old = d
        .preserve(v, source(v, &area.source), copy(), &a, &mut Usage::default())
        .unwrap();
    let host = Host::default();
    let existing = area.public.join("old");
    for (key, data) in [("one", b"hello"), ("two", b"edits")] {
        fs::write(&existing, data).unwrap();
        let request = Request { key, intent: "old" };
        assert_eq!(
            submit(&host, request, Some(&target), &["old"], |_| panic!()),
            Ok(Answer::NotStarted(Refusal::DestinationConflict))
        );
        assert_eq!(fs::read(&existing).unwrap(), *data);
    }
    fs::write(&area.source, b"fresh").unwrap();
    assert_eq!(read(&old, &a).unwrap(), b"hello");
    assert_eq!(host.counts(), (0, 0, 0));
    let new = artifact("report", b"fresh");
    let file = stable(&d, version(&new, "105"), &area.source);
    let result = submit(&host, REQ, Some(&target), &["report"], |t| {
        host.appear(&file, t, |_, _| true)
    })
    .unwrap();
    assert_eq!(host.counts(), (1, 1, 1));
    a.now.set(200);
    assert_eq!(read(&old, &a), Err(Error::Expired));
    drop(old);
    assert_eq!(fs::read(&existing).unwrap(), b"edits");
    assert_eq!(fs::read(area.public.join("report")).unwrap(), b"fresh");
    assert_eq!(host.recover(REQ.key).unwrap(), result);
}
#[test]
fn root_success_and_delivery_failure_are_separate() {
    let area = Area::new();
    let d = area.depot(&Budget::new(CAPS));
    let target = d.target(&area.public, true).unwrap();
    let meta = artifact("report", b"hello");
    let asset = stable(&d, version(&meta, "105"), &area.source);
    let host = Host::default();
    let a = Auth::new();
    let answer = submit(&host, REQ, Some(&target), &["report", "second"], |t| {
        host.starts.set(1);
        let files = [output(&asset, "report"), output(&asset, "second")];
        let batch = t.prepare(&files, &a, &mut Usage::default()).unwrap();
        let delivered = batch.publish(&a, |i, _| {
            if i == 0 {
                fs::write(area.public.join("second"), b"edit").unwrap()
            }
            true
        });
        host.links.set(delivered.attempts);
        Report::from_delivery("105".into(), Some(0), Some(true), delivered)
    })
    .unwrap();
    assert_eq!(host.recover(REQ.key).unwrap(), answer);
    let compact = serde_json::to_value(&answer).unwrap();
    assert_eq!(compact["attempt"]["root"], 0);
    assert_eq!(
        compact["attempt"]["effects"],
        serde_json::json!(["published", "occupied"])
    );
    assert!(answer.to_string().contains("Failed · root 0 · 1/2 delivered"));
    assert!(!compact.to_string().contains("checkout"));
    let Answer::Attempt(facts) = answer else { panic!() };
    assert_eq!(
        (facts.root, facts.success(), facts.tool_work),
        (Some(0), Some(false), Some(true))
    );
    assert_eq!(facts.effects, [Effect::Published, Effect::Occupied]);
    assert_eq!(host.counts(), (1, 1, 2));
    assert_eq!(fs::read(area.public.join("second")).unwrap(), b"edit");
}
#[test]
fn missing_ack_never_means_repeat() {
    for phase in 0..=3 {
        let area = Area::new();
        let d = area.depot(&Budget::new(CAPS));
        let target = d.target(&area.public, true).unwrap();
        let meta = artifact("report", b"hello");
        let asset = stable(&d, version(&meta, "105"), &area.source);
        let host = Host::default();
        host.disconnect.set(phase);
        let first = submit(&host, REQ, Some(&target), &["report"], |t| {
            if phase == 3 {
                host.starts.set(1);
                let batch = t
                    .prepare(&[output(&asset, "report")], &Auth::new(), &mut Usage::default())
                    .unwrap();
                drop(batch);
                return Report {
                    execution: "105".into(),
                    root: Some(0),
                    tool_work: None,
                    effects: vec![Effect::NotAttempted],
                    pending: 0,
                    failure: None,
                };
            }
            host.appear(&asset, t, |_, _| phase != 0)
        });
        assert_eq!(first.is_err(), matches!(phase, 1 | 2));
        let facts = host.recover(REQ.key).unwrap();
        match &facts {
            Answer::Pending => assert_eq!(phase, 1),
            Answer::Attempt(r) => assert_eq!(
                r.success(),
                match phase {
                    0 => None,
                    2 => Some(true),
                    3 => Some(false),
                    _ => panic!(),
                }
            ),
            _ => panic!(),
        }
        assert_eq!(area.public.join("report").exists(), phase != 3);
        assert_eq!(
            submit(&host, REQ, Some(&target), &["report"], |_| panic!()).unwrap(),
            facts
        );
        assert_eq!(host.counts(), (1, 1, usize::from(phase != 3)));
        assert_eq!(area.count(), 0);
    }
}

#[path = "../../b5/delivery/mod.rs"]
mod delivery;
