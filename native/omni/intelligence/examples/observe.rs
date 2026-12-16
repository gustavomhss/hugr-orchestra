//! Private controlled demonstration. No process or real workflow is started.
use fabric_intelligence::{
    Access,
    live::{
        Error, Grant,
        observe::{Count, Observation, Output, Sample},
        readers::{Actions, Timeline},
        source::{Attempt, Follow, Request, State, actions::Reply},
        view,
    },
    read::{
        inspect::{Evidence, Selection},
        trace::Trace,
    },
};
use std::{
    io::{self, BufRead, Write},
    task::{Context, Poll, Waker},
};
const PUBLIC: Grant = Grant {
    group: 1,
    access: Access::Allowed,
};
const URL: &str = "https://github.com/example/cart/actions/runs/123";

fn external() -> Result<(), Error> {
    let mut h = Actions::default();
    let reader = h.join(URL, PUBLIC)?;
    let bodies = [
        r#"{"id":123,"run_attempt":1,"status":"in_progress","repository":{"full_name":"example/cart"}}"#,
        r#"{"total_count":2,"jobs":[{"id":9,"run_id":123,"run_attempt":1,"name":"Windows","status":"completed","conclusion":"failure"},{"id":10,"run_id":123,"run_attempt":1,"name":"Linux","status":"in_progress"}]}"#,
    ];
    for body in bodies {
        let get = h.next(reader, PUBLIC, 0)?.ok_or(Error::Unavailable)?;
        h.accept(get, Reply::Body(body.as_bytes()), 0)?;
    }
    let cx = Context::from_waker(Waker::noop());
    if let Poll::Ready(Ok(c)) = h.poll(reader, PUBLIC, &cx) {
        writeln!(io::stdout().lock(), "{}", view::remote(c.state, 2000)).map_err(|_| Error::Unavailable)?;
        let receipt = c.receipt;
        h.ack(receipt, PUBLIC)?;
    }
    h.leave(reader);
    Ok(())
}

fn main() -> Result<(), Error> {
    let mut args = std::env::args().skip(1);
    let mode = args.next();
    match mode.as_deref() {
        Some(URL) => return external(),
        Some("--agent") | None => {}
        _ => return Err(Error::Invalid),
    }
    let data = include_bytes!("../../contracts/fixtures/windows-failure.json");
    let t = Trace::read(&data[..], data.len()).map_err(|_| Error::Invalid)?;
    let a = Attempt::from_trace("local", t.execution());
    let mut f = Follow::open("local", "coupon", PUBLIC, true)?;
    let mut o = Observation::open(a.clone(), PUBLIC)?;
    let r = Request {
        origin: a.origin.clone(),
        id: "coupon".into(),
        target: Some(a.target.clone()),
        session: a.session.clone(),
        state: State::Active,
        mission: None,
        execution: Some(a.execution.clone()),
        interaction: None,
        services: vec![],
        stages: vec![],
    };
    f.update(f.ticket(), 1, r)?;
    for (seq, completed) in [(1, 335), (2, 347)] {
        o.record(
            &a,
            o.ticket(),
            seq,
            Sample {
                received: Some(30_000 * (seq - 1)),
                measured: None,
                cpu: Some(9000 * (seq - 1)),
                output: Output::Quiet,
                count: Some(Count {
                    key: ["executor", "casos", "testes", "cupom", "total"].map(String::from),
                    completed,
                    total: Some(500),
                }),
                exit: None,
                cleaned: false,
                drained: false,
            },
            PUBLIC,
        )?;
    }
    let mut out = io::stdout().lock();
    let error = |_| Error::Unavailable;
    writeln!(out, "{}", view::local(&f, Some(&o), PUBLIC, 30000)?).map_err(error)?;
    if mode.is_some() {
        return Ok(());
    }
    // An independent replay of the public fixture, using the same Inspector as B1.
    let mut timeline = Timeline::new(&a, PUBLIC)?;
    let mut count = 2;
    let mut lines = io::stdin().lock().lines();
    loop {
        let evidence =
            Evidence::window("local", "trace", t.execution(), &t.events()[..count], 1).map_err(|_| Error::Invalid)?;
        let (v, newer) = timeline.read(&evidence, PUBLIC)?;
        let event = v.events.first().ok_or(Error::Unavailable)?;
        writeln!(
            out,
            "Histórico de exemplo · #{} {:?} {}",
            event.seq,
            event.detail,
            if newer { "· há novidades" } else { "" }
        )
        .map_err(error)?;
        writeln!(
            out,
            "f fixar · n receber evento · v voltar ao presente · q sair   + Enter"
        )
        .map_err(error)?;
        out.flush().map_err(error)?;
        match lines.next() {
            Some(Ok(line)) => match line.trim() {
                "f" => timeline.select(Selection::new("trace", event.seq, event.seq)),
                "n" => count = (count + 1).min(t.events().len()),
                "v" => timeline.present(),
                "q" => break,
                _ => {}
            },
            _ => break,
        }
    }
    Ok(())
}
