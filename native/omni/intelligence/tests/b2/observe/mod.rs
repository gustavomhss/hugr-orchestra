use super::*;
use fabric_intelligence::live::{
    Error,
    observe::{Age, Observation},
    source::Follow,
    view,
};

fn pair(last: Sample) -> Observation {
    let a = attempt("81");
    let mut o = Observation::open(a.clone(), G).unwrap();
    let mut first = sample(335);
    first.measured = Some(0);
    first.cpu = Some(0);
    o.record(&a, o.ticket(), 1, first, G).unwrap();
    o.record(&a, o.ticket(), 2, last, G).unwrap();
    o
}

#[test]
fn cpu_and_silence_never_invent_progress() {
    let mut f = Follow::open("local", "B3", G, true).unwrap();
    f.update(f.ticket(), 1, request()).unwrap();
    let mut s = sample(347);
    let o = pair(s.clone());
    let facts = o.facts(G, 30_000).unwrap();
    assert_eq!((facts.cpu_ms, facts.progress), (Some(9000), Some(12)));
    let text = view::local(&f, Some(&o), G, 30_000).unwrap();
    assert!(text.contains("+12 conclusões") && text.contains("de 500"));
    s.count = None;
    let o = pair(s);
    let facts = o.facts(G, 30_000).unwrap();
    assert_eq!((facts.cpu_ms, facts.progress), (Some(9000), None));
    let text = view::local(&f, Some(&o), G, 30_000).unwrap();
    assert!(text.contains("sem saída") && text.contains("progresso desconhecido"));
    assert!(!text.contains("intervenção"));
    for i in 0..5 {
        let mut changed = sample(347);
        changed.count.as_mut().unwrap().key[i] = "other".into();
        assert_eq!(pair(changed).facts(G, 31_000).unwrap().progress, None);
    }
    assert_eq!(pair(sample(4)).facts(G, 31_000).unwrap().progress, None);
    let mut s = sample(347);
    s.count.as_mut().unwrap().total = None;
    s.output = Output::Incomplete;
    let text = view::local(&f, Some(&pair(s)), G, 30_001).unwrap();
    assert!(text.contains("347 casos") && text.contains("saída incompleta") && !text.contains("de 500"));
}

#[test]
fn interaction_and_age_follow_current_attempt() {
    let mut f = Follow::open("local", "B3", G, true).unwrap();
    let mut r = request();
    r.interaction = Some("80".into());
    assert_eq!(f.update(f.ticket(), 1, r.clone()), Err(Error::Conflict));
    r.interaction = Some("81".into());
    f.update(f.ticket(), 1, r.clone()).unwrap();
    let mut o = pair(sample(347));
    assert_eq!(
        o.record(&attempt("80"), o.ticket(), 3, sample(400), G),
        Err(Error::Stale)
    );
    let text = view::local(&f, Some(&o), G, 30_000).unwrap();
    assert!(text.contains("intervenção solicitada"));
    o.disconnect();
    let text = view::local(&f, Some(&o), G, 150_000).unwrap();
    assert!(text.contains("120000 ms") && text.contains("Sem contato") && !text.contains("intervenção solicitada"));
    r.interaction = None;
    f.update(f.ticket(), 2, r).unwrap();
    let ticket = o.reconnect(G).unwrap();
    assert!(!o.facts(G, 150_000).unwrap().current);
    let mut s = sample(349);
    s.measured = None;
    s.received = Some(149_000);
    o.record(&attempt("81"), ticket, 3, s, G).unwrap();
    assert_eq!(o.facts(G, 150_000).unwrap().age, Age::Received(1000));
    assert_eq!(Age::at(1, None, Some(3)), Age::Unknown);
    assert!(!view::local(&f, Some(&o), G, 150_000).unwrap().contains("intervenção"));
    assert_eq!(view::local(&f, Some(&o), OTHER, 1), Err(Error::Denied));
}

#[test]
fn job_failure_is_not_the_workflow_verdict() {
    let mut h = Actions::default();
    let id = h.join(URL, G).unwrap();
    round(&mut h, id, 0, None, vec![job(1, 1, None), job(1, 2, Some("success"))]);
    let initial = consume(&mut h, id, 1);
    assert!(initial.contains("1 de 2 encerrados") && initial.contains("1 aprovados"));
    round(
        &mut h,
        id,
        5000,
        None,
        vec![job(1, 2, Some("success")), job(1, 1, None)],
    );
    let cx = Context::from_waker(Waker::noop());
    assert!(h.poll(id, G, &cx).is_pending());
    round(
        &mut h,
        id,
        10000,
        None,
        vec![job(1, 1, Some("failure")), job(1, 2, Some("success"))],
    );
    let changed = consume(&mut h, id, 10020);
    for expected in [
        "in_progress",
        "Windows (job 1)",
        "resultado global desconhecido",
        "2 de 2 encerrados",
        "1 aprovados",
        "20 ms",
    ] {
        assert!(changed.contains(expected), "{changed}")
    }
    let req = get(&mut h, id, 15000);
    body(&mut h, req, run(1, "in_progress", None), 15000);
    let req = get(&mut h, id, 15000);
    body(&mut h, req, page(3, vec![job(1, 1, None)]), 15000);
    let req = get(&mut h, id, 15000);
    body(&mut h, req, page(2, vec![job(1, 2, None)]), 15000);
    let msg = consume(&mut h, id, 15000);
    assert!(msg.contains("cobertura parcial") && !msg.contains(" de 2"));
    round(&mut h, id, 20000, Some("cancelled"), vec![]);
    assert!(consume(&mut h, id, 20000).contains("resultado cancelled"));
    assert!(h.next(id, G, 40000).unwrap().is_none());
}
