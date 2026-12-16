use super::*;
use fabric_intelligence::live::{
    Error,
    observe::{Details, Observation},
    source::Follow,
    view::{self, Delivery, Goal, Wait},
};
use std::cell::Cell;
#[path = "../../../examples/inspect/reader.rs"]
mod reader;

#[test]
fn same_local_evidence_for_both_and_no_implicit_detail() {
    let mut f = Follow::open("local", "B3", G, true).unwrap();
    let mut r = request();
    r.execution = None;
    r.state = State::Queued("capacity".into());
    f.update(f.ticket(), 1, r).unwrap();
    assert!(view::local(&f, None, G, 0).unwrap().contains("Na fila"));
    let mut r = request();
    f.update(f.ticket(), 2, r.clone()).unwrap();
    let a = attempt("81");
    let mut o = Observation::open(a.clone(), G).unwrap();
    let details = Details {
        processes: vec![(55, "runner".into())],
        disk: [Some(0), None],
        partial: true,
        ports: vec![(55, 8080)],
        ..Details::default()
    };
    let calls = Cell::new(0);
    let load = |key: &Attempt| {
        assert_eq!(key, &a);
        calls.set(calls.get() + 1);
        Some(&details)
    };
    let mut s = sample(347);
    for i in 0..6 {
        let expected = match i {
            0 => "sem saída",
            1 => {
                r.interaction = Some("81".into());
                "intervenção solicitada"
            }
            2 => {
                r.interaction = None;
                s.output = Output::Incomplete;
                "saída incompleta"
            }
            3 => {
                s.exit = Some(1);
                "limpeza pendente"
            }
            4 => {
                s.cleaned = true;
                r.state = State::Finished("timeout".into(), 40_000);
                "árvore encerrada"
            }
            _ => {
                s.drained = true;
                "canais drenados"
            }
        };
        f.update(f.ticket(), i + 3, r.clone()).unwrap();
        o.record(&a, o.ticket(), i + 1, s.clone(), G).unwrap();
        let human = view::local(&f, Some(&o), G, 31_000).unwrap();
        assert!(human.contains(expected) && human.contains("1000 ms"), "{human}");
        assert_eq!(view::local(&f, Some(&o), G, 31_000).unwrap(), human);
        assert_eq!(view::local(&f, Some(&o), NO, 31_000), Err(Error::Denied));
        if i >= 4 {
            assert!(human.contains("timeout") && human.contains("saída da raiz 1"));
        }
    }
    assert_eq!(calls.get(), 0);
    assert_eq!(o.details(NO, load), Err(Error::Denied));
    assert_eq!(o.details(G, load).unwrap().disk, [Some(0), None]);
    assert_eq!(calls.get(), 1);
    f.disconnect(false);
    assert!(view::local(&f, Some(&o), G, 150_000).unwrap().contains("Sem contato"));
    let new = f.reconnect(G).unwrap();
    f.update(new, 10, r).unwrap();
    assert!(f.read(G).unwrap().1);
}

#[test]
fn agent_citation_reopens_authorized_report_only() {
    use fabric_intelligence::{
        live::{readers::Timeline, source::Attempt},
        read::inspect::{Evidence, inspect},
    };
    let t = reader::load("run-win").unwrap();
    let a = Attempt::from_trace("local", t.execution());
    let agent = Timeline::new(&a, G).unwrap();
    let e = Evidence::window("local", "trace", t.execution(), &t.events()[..4], 1).unwrap();
    assert!(agent.read(&e, G).unwrap().0.next_artifact.is_none());
    let e = Evidence::trace("local", &t);
    let reference = agent.read(&e, G).unwrap().0.citation;
    let sources = std::slice::from_ref(&e);
    let v = inspect(sources, &reference, reader::public_fixture).unwrap();
    let mut output = vec![];
    reader::report(&v, &mut output).unwrap();
    assert_eq!(output, b"hello");
    assert!(inspect(sources, &reference, |_| NO.access).is_err());
    assert!(agent.read(&e, NO).is_err());
}

#[test]
fn renewal_filters_progress_but_delivers_failure_once() {
    let mut h = Actions::default();
    let a = h.join(URL, G).unwrap();
    let b = h.join(URL, G).unwrap();
    let cx = Context::from_waker(Waker::noop());
    round(&mut h, a, 0, None, vec![job(1, 1, None), job(1, 2, None)]);
    assert_eq!(consume(&mut h, a, 0), consume(&mut h, b, 0));
    let mut agent = Wait::new(a, Goal::FailureOrEnd, 80_000, 5000, 3);
    let mut human = Wait::new(b, Goal::Change, 80_000, 5000, 3);
    assert!(agent.poll(&mut h, G, &cx, 1, true).is_pending());
    round(&mut h, b, 5000, None, vec![job(1, 1, Some("success")), job(1, 2, None)]);
    assert!(matches!(
        human.poll(&mut h, G, &cx, 5000, true),
        Poll::Ready(Delivery::Facts(_))
    ));
    assert!(agent.poll(&mut h, G, &cx, 5000, true).is_pending());
    assert_eq!(agent.deadline(), 35000);
    assert!(agent.poll(&mut h, G, &cx, 35000, true).is_pending());
    assert_eq!(h.usage().0, 1);
    assert_eq!(h.cost(a, G).unwrap().requests, 4);
    round(
        &mut h,
        a,
        35000,
        None,
        vec![job(1, 1, Some("success")), job(1, 2, Some("failure"))],
    );
    let Poll::Ready(Delivery::Facts(s)) = agent.poll(&mut h, G, &cx, 35001, true) else {
        panic!("missing verdict")
    };
    assert!(s.contains("job 2") && s.contains("in_progress") && !s.contains("intermediárias"));
    assert!(agent.poll(&mut h, G, &cx, 35002, true).is_pending());
    assert_eq!(h.usage().0, 0);
}

#[test]
fn safe_point_coalesces_and_revocation_drops_pending() {
    for grant in [G, NO] {
        let mut h = Actions::default();
        let id = h.join(URL, G).unwrap();
        let cx = Context::from_waker(Waker::noop());
        let mut wait = Wait::new(id, Goal::FailureOrEnd, 20000, 7000, 2);
        round(&mut h, id, 0, None, vec![job(1, 1, Some("failure"))]);
        assert!(wait.poll(&mut h, G, &cx, 0, false).is_pending());
        round(&mut h, id, 5000, Some("failure"), vec![job(1, 1, Some("failure"))]);
        let answer = wait.poll(&mut h, grant, &cx, 5000, true);
        if grant == NO {
            assert_eq!(answer, Poll::Ready(Delivery::Unavailable(Error::Denied)))
        } else {
            let Poll::Ready(Delivery::Facts(text)) = answer else {
                panic!("missing facts")
            };
            assert!(text.contains("resultado failure") && text.contains("job 1") && text.contains("intermediárias"));
        }
        assert_eq!(h.usage().0, 0)
    }
}

#[test]
fn deadlines_exit_loss_and_partial_reads_are_distinct() {
    let cx = Context::from_waker(Waker::noop());
    let mut h = Actions::default();
    let a = h.join(URL, G).unwrap();
    let b = h.join(URL, G).unwrap();
    round(&mut h, a, 0, None, vec![]);
    consume(&mut h, a, 0);
    let mut w = Wait::new(a, Goal::Change, 100, 50, 1);
    assert!(w.poll(&mut h, G, &cx, 50, true).is_pending());
    assert_eq!(w.deadline(), 100);
    assert_eq!(w.poll(&mut h, G, &cx, 100, true), Poll::Ready(Delivery::Deadline));
    assert_eq!(h.usage().0, 1);
    assert_eq!(
        Wait::new(b, Goal::Change, 300, 200, 0).cancel(&mut h),
        Poll::Ready(Delivery::Cancelled)
    );
    let a = h.join(URL, G).unwrap();
    assert_eq!(
        Wait::new(a, Goal::Change, 100, 10, 0).poll(&mut h, G, &cx, 10, true),
        Poll::Ready(Delivery::HostLimit)
    );
    for partial in [true, false] {
        let id = h.join(URL, G).unwrap();
        let mut w = Wait::new(id, Goal::FailureOrEnd, 60_000, 5000, 4);
        let req = get(&mut h, id, 0);
        if partial {
            body(&mut h, req, run(1, "in_progress", None), 0);
            let req = get(&mut h, id, 0);
            body(&mut h, req, page(2, vec![]), 0)
        } else {
            h.accept(req, Reply::Offline, 0).unwrap()
        }
        let Poll::Ready(Delivery::Facts(s)) = w.poll(&mut h, G, &cx, 0, true) else {
            panic!("no limitation")
        };
        assert!(s.contains(if partial { "cobertura parcial" } else { "Sem contato" }));
    }
}

#[test]
fn shared_collection_cost_and_pinned_recovery() {
    for readers in [1, 2] {
        let mut h = Actions::default();
        let a = h.join(URL, G).unwrap();
        let b = (readers == 2).then(|| h.join(URL, G).unwrap());
        round(&mut h, a, 0, None, vec![job(1, 1, None)]);
        let first = consume(&mut h, a, 0);
        if let Some(b) = b {
            assert_eq!(first, consume(&mut h, b, 0));
        }
        let req = get(&mut h, a, 5000);
        assert!(req.path.ends_with("/attempts/1"));
        h.accept(req, Reply::Offline, 5000).unwrap();
        assert!(consume(&mut h, a, 6000).contains("leitura há 6000 ms"));
        let req = get(&mut h, a, 15000);
        assert!(req.path.ends_with("/attempts/1"));
        body(&mut h, req, run(1, "completed", Some("success")), 15000);
        let req = get(&mut h, a, 15000);
        body(&mut h, req, page(1, vec![job(1, 1, Some("success"))]), 15000);
        assert!(consume(&mut h, a, 15000).contains("resultado success"));
        let c = h.cost(a, G).unwrap();
        assert_eq!((c.rounds, c.pages, c.requests), (3, 2, 5));
        assert!(h.next(a, G, 60000).unwrap().is_none());
        if let Some(b) = b {
            h.leave(b)
        }
        h.leave(a);
        assert_eq!(h.usage().0, 0);
        println!(
            "B2-GET readers={readers} rounds={} pages={} requests={}",
            c.rounds, c.pages, c.requests
        );
    }
}

#[test]
fn host_control_separates_empty_returns_from_reads() {
    let cx = Context::from_waker(Waker::noop());
    // Same cadence and shared provider client for all paths. The client already
    // understands a failed job. Count tool responses, never inferred model calls.
    for readers in [1, 2] {
        let mut h = Actions::default();
        let id = h.join(URL, G).unwrap();
        let human = (readers == 2).then(|| h.join(URL, G).unwrap());
        let mut agent = Wait::new(id, Goal::FailureOrEnd, 45_000, 5000, 3);
        let mut ui = 0;
        let mut delivered = 0;
        let mut short_empty = 0;
        let mut long_empty = 0;
        let mut baseline_reads = 0;
        let mut baseline_decisions = 0;
        for tick in 0..=6 {
            let now = tick * 5000;
            let state = match tick {
                0..=2 => None,
                3..=5 => Some("success"),
                _ => Some("failure"),
            };
            let jobs = vec![
                job(1, 1, if tick >= 3 { Some("success") } else { None }),
                job(1, 2, state.filter(|s| *s == "failure")),
            ];
            let workflow = run(1, "in_progress", None);
            let batch = page(2, jobs);
            baseline_reads += 2;
            let failed = batch["jobs"]
                .as_array()
                .unwrap()
                .iter()
                .any(|j| j["conclusion"] == "failure");
            if tick > 0 {
                short_empty += usize::from(!failed);
                long_empty += usize::from(!failed && tick % 4 == 0);
                baseline_decisions += usize::from(failed);
            }
            let req = get(&mut h, id, now);
            body(&mut h, req, workflow, now);
            let req = get(&mut h, id, now);
            body(&mut h, req, batch, now);
            if let Some(b) = human {
                assert!(h.next(b, G, now).unwrap().is_none());
                if let Poll::Ready(Ok(update)) = h.poll(b, G, &cx) {
                    let receipt = update.receipt;
                    h.ack(receipt, G).unwrap();
                    ui += 1;
                }
            }
            if tick == 0 {
                consume(&mut h, id, now);
            }
            if tick == 6 {
                assert_eq!(h.cost(id, G).unwrap().requests, baseline_reads);
            }
            match agent.poll(&mut h, G, &cx, now, true) {
                Poll::Ready(Delivery::Facts(text)) => {
                    assert!(failed && text.contains("job 2"));
                    delivered += 1;
                }
                Poll::Pending => assert!(!failed),
                result => panic!("unexpected response {result:?}"),
            }
        }
        assert_eq!((short_empty, long_empty, baseline_decisions, delivered), (5, 1, 1, 1));
        if let Some(b) = human {
            assert_eq!(ui, 3);
            h.leave(b);
        }
        assert_eq!(h.usage().0, 0);
        println!(
            "B2-HOST readers={readers} A_empty={short_empty} B_empty={long_empty} C_deliveries={baseline_decisions} D_deliveries={delivered} UI_updates={ui} wakes={} GETs={baseline_reads} delivery_delta=0 model_calls=unknown",
            h.usage().2
        );
    }
}
