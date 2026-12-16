//! Controlled B2 sources. The host supplies the clock, credentials and authorized data.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
use fabric_intelligence::{
    Access,
    live::{
        Grant,
        observe::{Count, Output, Sample},
        readers::{Actions, Subscription},
        source::{
            Attempt, Request, State,
            actions::{Get, Reply},
        },
    },
};
use serde_json::{Value, json};
use std::task::{Context, Poll, Waker};

#[path = "b2/cost.rs"]
mod cost;
#[path = "b2/journey/mod.rs"]
mod journey;
#[path = "b2/observe/mod.rs"]
mod observe;
#[path = "b2/readers/mod.rs"]
mod readers;
#[path = "b2/source/mod.rs"]
mod source;

const G: Grant = Grant {
    group: 1,
    access: Access::Allowed,
};
const OTHER: Grant = Grant { group: 2, ..G };
const NO: Grant = Grant {
    access: Access::Denied,
    ..G
};
const URL: &str = "https://github.com/org/cart/actions/runs/123";
const TRACE: &[u8] = include_bytes!("../../contracts/fixtures/windows-failure.json");

fn attempt(id: &str) -> Attempt {
    Attempt {
        origin: "local".into(),
        target: "mac-1".into(),
        session: "checkout".into(),
        execution: id.into(),
    }
}
fn request() -> Request {
    Request {
        origin: "local".into(),
        id: "B3".into(),
        target: Some("mac-1".into()),
        session: "checkout".into(),
        mission: Some("M42".into()),
        state: State::Active,
        execution: Some("81".into()),
        stages: vec![],
        services: vec![],
        interaction: None,
    }
}
fn sample(n: u64) -> Sample {
    Sample {
        measured: Some(30_000),
        received: Some(30_001),
        cpu: Some(9_000),
        output: Output::Quiet,
        count: Some(Count {
            key: ["runner", "completed", "casos", "cupom", "full"].map(String::from),
            completed: n,
            total: Some(500),
        }),
        exit: None,
        cleaned: false,
        drained: false,
    }
}
fn run(attempt: u64, status: &str, end: Option<&str>) -> Value {
    json!({"id":123,"run_attempt":attempt,"repository":{"full_name":"org/cart"},"head_sha":"abc","status":status,"conclusion":end})
}
fn job(attempt: u64, id: u64, end: Option<&str>) -> Value {
    json!({"id":id,"name":"Windows","run_id":123,"run_attempt":attempt,
    "status":if end.is_some(){"completed"}else{"in_progress"},"conclusion":end,
    "steps":[{"number":1,"name":"build","status":"completed","conclusion":"success"}]})
}
fn page(total: u64, jobs: Vec<Value>) -> Value {
    json!({"total_count":total,"jobs":jobs})
}
fn get(h: &mut Actions, id: Subscription, t: u64) -> Get {
    h.next(id, G, t).unwrap().unwrap()
}
fn body(h: &mut Actions, get: Get, v: Value, t: u64) {
    assert!(get.path.starts_with("/repos/org/cart/actions/runs/123"));
    let bytes = serde_json::to_vec(&v).unwrap();
    assert!(bytes.len() <= get.max_bytes);
    h.accept(get, Reply::Body(&bytes), t).unwrap()
}
fn round(h: &mut Actions, id: Subscription, t: u64, end: Option<&str>, jobs: Vec<Value>) {
    let req = get(h, id, t);
    body(
        h,
        req,
        run(1, if end.is_some() { "completed" } else { "in_progress" }, end),
        t,
    );
    let req = get(h, id, t);
    assert!(req.path.ends_with("/attempts/1/jobs?per_page=100&page=1"));
    body(h, req, page(jobs.len() as u64, jobs), t);
}
fn consume(h: &mut Actions, id: Subscription, t: u64) -> String {
    let Poll::Ready(Ok(c)) = h.poll(id, G, &Context::from_waker(Waker::noop())) else {
        panic!("expected a change")
    };
    let msg = fabric_intelligence::live::view::remote(c.state, t);
    let receipt = c.receipt;
    h.ack(receipt, G).unwrap();
    msg
}

#[path = "b5/actions/mod.rs"]
mod actions;
#[path = "b5/pipeline/mod.rs"]
mod pipeline;
