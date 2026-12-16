use super::*;
use fabric_intelligence::live::{
    Error,
    source::{Follow, Service, Services, Stage, actions::Target},
};

#[test]
fn queue_admission_binding_reconnect_and_expiry() {
    let mut f = Follow::open("local", "B3", G, true).unwrap();
    let t = f.ticket();
    let mut r = request();
    r.execution = None;
    r.state = State::Queued("capacity".into());
    f.update(t, 1, r.clone()).unwrap();
    assert!(f.read(G).unwrap().0.unwrap().execution.is_none());
    r.state = State::Active;
    f.update(t, 2, r.clone()).unwrap();
    assert!(!f.read(G).unwrap().0.unwrap().binds(&attempt("81")));
    assert_eq!(f.update(t, 2, request()), Err(Error::Conflict));
    assert!(!f.update(t, 2, r).unwrap());
    f.update(t, 3, request()).unwrap();
    assert!(f.read(G).unwrap().0.unwrap().binds(&attempt("81")));
    f.disconnect(false);
    assert!(!f.read(G).unwrap().1);
    assert!(f.reconnect(NO).is_err());
    let next = f.reconnect(G).unwrap();
    assert_eq!(f.update(t, 4, request()), Err(Error::Stale));
    assert!(!f.read(G).unwrap().1);
    f.update(next, 4, request()).unwrap();
    assert!(f.read(G).unwrap().1);
    f.disconnect(true);
    assert_eq!(f.read(G).unwrap(), (None, false));
    assert!(matches!(Follow::open("local", "B3", G, false), Err(Error::Unavailable)));
}

#[test]
fn mission_continuity_is_decided_by_origin() {
    let mut f = Follow::open("local", "B3", G, true).unwrap();
    let mut r = request();
    r.execution = None;
    r.state = State::Queued("capacity".into());
    let t = f.ticket();
    f.update(t, 1, r.clone()).unwrap();
    // C1, not a comparison of M42 at both endpoints, witnessed M42 -> M43 -> M42.
    r.state = State::NotStarted("mission_changed".into(), 2);
    f.update(t, 2, r).unwrap();
    assert!(f.read(G).unwrap().0.unwrap().execution.is_none());
    assert_eq!(f.update(t, 3, request()), Err(Error::Conflict));
    let mut f = Follow::open("local", "B3", G, true).unwrap();
    f.update(f.ticket(), 1, request()).unwrap();
    for m in ["M43", "M42"] {
        let mut newer = request();
        newer.mission = Some(m.into());
        let result = f.update(f.ticket(), 2, newer);
        assert_eq!(result.is_ok(), m == "M42");
    }
    assert_eq!(f.read(G).unwrap().0.unwrap().mission.as_deref(), Some("M42"));
    f.disconnect(false);
    assert!(!f.read(G).unwrap().1);
}

#[test]
fn pipeline_preserves_stages_and_service_attempt() {
    let mut r = request();
    r.execution = None;
    r.stages = vec![Stage::Started("91".into()), Stage::Unknown, Stage::NotStarted];
    r.services.push(Service {
        name: "api".into(),
        execution: "17".into(),
        created: false,
    });
    let mut shared = Services::default();
    let mut tickets = vec![];
    for id in ["P7", "P8"] {
        r.id = id.into();
        let mut f = Follow::open("local", id, G, true).unwrap();
        f.update(f.ticket(), 1, r.clone()).unwrap();
        let stored = f.read(G).unwrap().0.unwrap();
        assert_eq!(stored.stages, r.stages);
        assert!(stored.binds(&attempt("17")));
        tickets.push(shared.attach(attempt("17"), G).unwrap());
    }
    assert_eq!(tickets[0], tickets[1]);
    let t = shared.attach(attempt("18"), G).unwrap();
    assert_eq!(
        shared.confirm(G, tickets[0], &attempt("18"), 1, Some(true)),
        Err(Error::Stale)
    );
    shared.confirm(G, tickets[0], &attempt("17"), 1, Some(true)).unwrap();
    assert_eq!(shared.ready(&attempt("18"), G), Ok(None));
    shared.confirm(G, t, &attempt("18"), 1, Some(false)).unwrap();
    assert_eq!(shared.ready(&attempt("18"), G), Ok(Some(false)));
    shared.remove(&attempt("17"), G.group);
    assert_eq!(shared.ready(&attempt("17"), G), Ok(None));
}

#[test]
fn actions_pin_and_isolate_attempts() {
    let mut h = Actions::default();
    for invalid in [
        "http://github.com/org/cart/actions/runs/123",
        "https://github.com.example/org/cart/actions/runs/123",
        "https://github.com/org/../actions/runs/1",
        &format!("{URL}?attempt=2"),
        &format!("{URL}/attempts/0"),
    ] {
        assert!(Target::parse(invalid).is_err())
    }
    assert_eq!(h.join(URL, NO), Err(Error::Denied));
    let a = h.join(URL, G).unwrap();
    let b = h.join(URL, G).unwrap();
    let c = h.join(URL, OTHER).unwrap();
    assert_eq!(h.usage().0, 2);
    let old = get(&mut h, a, 0);
    assert!(h.next(b, G, 0).unwrap().is_none());
    h.leave(a);
    h.leave(b);
    let two = h.join(&format!("{URL}/attempts/2"), G).unwrap();
    assert_eq!(h.accept(old, Reply::Offline, 0), Err(Error::Stale));
    let req = get(&mut h, two, 0);
    assert!(req.path.ends_with("/attempts/2"));
    body(&mut h, req, run(2, "in_progress", None), 0);
    let req = get(&mut h, two, 0);
    let wrong = page(1, vec![job(1, 80, Some("failure"))]);
    assert_eq!(
        h.accept(req, Reply::Body(&serde_json::to_vec(&wrong).unwrap()), 0),
        Err(Error::Stale)
    );
    assert!(!consume(&mut h, two, 1).contains("Windows"));
    let req = get(&mut h, two, 10_000);
    assert!(req.path.ends_with("/attempts/2"));
    h.accept(req, Reply::Denied, 10_000).unwrap();
    assert!(matches!(
        h.poll(two, G, &Context::from_waker(Waker::noop())),
        Poll::Ready(Err(Error::Denied))
    ));
    h.leave(c);
    assert_eq!(h.usage().0, 0)
}

#[test]
fn provider_budget_is_serial_and_respects_reset() {
    let mut h = Actions::default();
    let a = h.join(URL, G).unwrap();
    let req = get(&mut h, a, 0);
    h.accept(req, Reply::Limited(90_000), 1).unwrap();
    assert!(consume(&mut h, a, 10).contains("Cota"));
    assert!(h.next(a, G, 89_999).unwrap().is_none());
    let req = get(&mut h, a, 90_000);
    body(&mut h, req, run(1, "queued", None), 90_000);
    for n in 1..=4 {
        let req = get(&mut h, a, 90_000);
        assert!(req.path.ends_with(&format!("page={n}")));
        body(&mut h, req, page(10, vec![job(1, n, None)]), 90_000);
    }
    assert!(consume(&mut h, a, 90_000).contains("cobertura parcial"));
    assert_eq!(h.cost(a, G).unwrap().requests, 6);
    let req = get(&mut h, a, 95_000);
    let over = vec![0; req.max_bytes + 1];
    assert_eq!(h.accept(req, Reply::Body(&over), 95_000), Err(Error::Limit));
    assert!(consume(&mut h, a, 95_000).contains("Sem contato"));
    for t in [105_000, 125_000, 165_000] {
        let req = get(&mut h, a, t);
        h.accept(req, Reply::Offline, t).unwrap()
    }
    assert!(h.next(a, G, u64::MAX).unwrap().is_none())
}

#[test]
fn identical_ticket_cannot_authorize_another_attempt() {
    let mut h = Actions::default();
    let id = h.join(&format!("{URL}/attempts/2"), G).unwrap();
    let call = get(&mut h, id, 0);
    let late = serde_json::to_vec(&run(1, "completed", Some("success"))).unwrap();
    assert_eq!(h.accept(call, Reply::Body(&late), 0), Err(Error::Stale));
    assert!(consume(&mut h, id, 0).contains("Estado desconhecido"));
    let req = get(&mut h, id, 10_000);
    h.leave(id);
    assert_eq!(h.accept(req, Reply::Offline, 11_000), Err(Error::Stale));
    assert_eq!(h.usage().0, 0);
}
