//! Feed the actual Observe wait one round at a time. Only the CI parent has HTTP access.
use super::*;
use fabric_intelligence::live::view::{Delivery, Goal, Wait};
use std::io::{self, BufRead, Write};
use std::time::Instant;

#[test]
fn follow_attempt_to_end() {
    if let Ok(url) = std::env::var("FABRIC_B5_LIVE") {
        follow(
            &url,
            io::stdin()
                .lock()
                .lines()
                .map(|line| serde_json::from_str(&line.unwrap()).unwrap()),
        );
    } else {
        let running = run(1, "in_progress", None);
        let jobs = page(1, vec![job(1, 1, None)]);
        follow(
            &format!("{URL}/attempts/1"),
            [
                json!([0, running, jobs, false]),
                json!([6000, running, jobs, false]),
                json!([12000, running, page(1, vec![job(1, 1, Some("failure"))]), true]),
                json!([
                    18000,
                    run(1, "completed", Some("failure")),
                    page(1, vec![job(1, 1, Some("failure"))]),
                    true
                ]),
            ],
        );
        // Admission may race a job failure. Report the known failure immediately,
        // then require a later change and terminal evidence on the surviving reader.
        let partial = page(1, vec![job(1, 1, Some("failure"))]);
        follow(
            &format!("{URL}/attempts/1"),
            [
                json!([0, running, partial, true]),
                json!([6000, running, partial, true]),
                json!([12000, run(1, "completed", Some("failure")), partial, true]),
            ],
        );
        follow(
            &format!("{URL}/attempts/1"),
            [
                json!([0, running, jobs, false]),
                json!([
                    6000,
                    run(1, "completed", Some("success")),
                    page(1, vec![job(1, 1, Some("success"))]),
                    false
                ]),
            ],
        );
    }
}

fn follow(url: &str, rounds: impl IntoIterator<Item = Value>) {
    let mut hub = Actions::default();
    let human = hub.join(url, G).unwrap();
    let cx = Context::from_waker(Waker::noop());
    let mut subscription = None;
    let mut wait: Option<Wait> = None;
    let mut delivered = false;
    let mut updates = 0;
    let mut last = None;
    let mut sha = String::new();
    let prefix = url.replace("https://github.com/", "/repos/").to_ascii_lowercase();
    for (index, row) in rounds.into_iter().enumerate() {
        let start = Instant::now();
        let now = row[0].as_u64().unwrap();
        let expected = &row[1];
        let ended = expected["status"] == "completed";
        let failed = row[3].as_bool().unwrap();
        if index == 0 {
            assert!(!ended, "An already completed attempt cannot establish a live wait");
            sha = expected["head_sha"].as_str().unwrap().to_owned();
        }
        assert_eq!(expected["head_sha"], sha);
        for (body, suffix) in [(&row[1], ""), (&row[2], "/jobs?per_page=100&page=1")] {
            let req = get(&mut hub, human, now);
            assert_eq!(req.path, format!("{prefix}{suffix}"));
            if let Some(agent) = subscription {
                assert!(hub.next(agent, G, now).unwrap().is_none());
            }
            let bytes = serde_json::to_vec(body).unwrap();
            assert!(bytes.len() <= req.max_bytes);
            hub.accept(req, Reply::Body(&bytes), now).unwrap();
        }
        let cost = hub.cost(human, G).unwrap();
        assert_eq!(
            (cost.rounds, cost.pages, cost.requests),
            ((index + 1) as u64, (index + 1) as u64, 2 * (index + 1) as u64)
        );
        let visible = (
            expected["status"].clone(),
            expected["conclusion"].clone(),
            failed,
            row[2]["total_count"].clone(),
        );
        match hub.poll(human, G, &cx) {
            Poll::Ready(Ok(update)) => {
                let s = update.state.snapshot().unwrap();
                assert_eq!(s.sha.as_ref(), Some(&sha));
                assert_eq!(s.status, expected["status"].as_str().unwrap());
                assert_eq!(s.conclusion.as_deref(), expected["conclusion"].as_str());
                assert_eq!(s.total, Some(row[2]["total_count"].as_u64().unwrap()));
                assert_eq!(update.state.counts().unwrap().failed, failed);
                let receipt = update.receipt;
                hub.ack(receipt, G).unwrap();
                updates += 1;
            }
            Poll::Pending => assert_eq!(last.as_ref(), Some(&visible)),
            _ => panic!("Missing human read"),
        }
        last = Some(visible);
        if index == 0 {
            let id = hub.join(url, G).unwrap();
            assert_eq!((hub.usage().0, hub.usage().1), (1, 2));
            let initial = consume(&mut hub, id, now);
            if failed {
                assert!(initial.contains("falha em") && initial.contains("resultado global desconhecido"));
                delivered = true;
                hub.leave(id);
                assert_eq!(hub.usage().1, 1);
            } else {
                wait = Some(Wait::new(id, Goal::FailureOrEnd, now + 1_800_000, now + 30_000, 60));
                subscription = Some(id);
            }
        }
        let notify = index > 0 && !delivered && (failed || ended);
        if let Some(w) = wait.as_mut() {
            match w.poll(&mut hub, G, &cx, now, true) {
                Poll::Pending => assert!(!notify),
                Poll::Ready(Delivery::Facts(text)) => {
                    assert!(notify && text.contains(&sha));
                    if let Some(result) = expected["conclusion"].as_str() {
                        assert!(text.contains(&format!("resultado {result}")));
                    }
                    delivered = true;
                    wait = None;
                    subscription = None;
                    assert_eq!(hub.usage().1, 1);
                }
                _ => panic!("Unexpected host limit or loss of access"),
            }
        }
        if !ended {
            assert!(hub.poll(human, G, &cx).is_pending());
        }
        println!(
            "OBSERVE round={} updates={updates} delivered={delivered} gets={} wakes={} processing_ns={}",
            index + 1,
            cost.requests,
            hub.usage().2,
            start.elapsed().as_nanos()
        );
        io::stdout().flush().unwrap();
        if ended {
            assert!(delivered && updates >= 2 && hub.usage().2 > 0);
            assert!(hub.next(human, G, now + 60000).unwrap().is_none());
            hub.leave(human);
            assert_eq!((hub.usage().0, hub.usage().1), (0, 0));
            return;
        }
    }
    panic!("The attempt did not reach a confirmed end")
}
