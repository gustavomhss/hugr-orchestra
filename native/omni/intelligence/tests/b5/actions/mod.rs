//! Feed the two authorized REST bodies to the same Observe collector as the B2 journeys.
use super::*;
use std::{fs, path::Path};

const B4: &str = "https://github.com/gustavomhss/hugr-orchestra/actions/runs/49713013265/attempts/1";
const SHA: &str = "5ccd9e9b24cfcb58e94786e438712ffdc70e1808";

#[test]
fn one_terminal_snapshot_two_consumers() {
    // The offline case always runs. Only the hosted input can produce the B4 marker.
    let folder = std::env::var_os("FABRIC_B5_GITHUB");
    let mut hub = Actions::default();
    let url = if folder.is_some() { B4 } else { URL };
    let human = hub.join(url, G).unwrap();
    let agent = hub.join(url, G).unwrap();
    if let Some(root) = &folder {
        let prefix = "/repos/gustavomhss/hugr-orchestra/actions/runs/49713013265/attempts/1";
        for (name, suffix) in [("attempt", ""), ("jobs", "/jobs?per_page=100&page=1")] {
            let req = get(&mut hub, human, 0);
            assert_eq!(req.path, format!("{prefix}{suffix}"));
            assert!(hub.next(agent, G, 0).unwrap().is_none());
            let bytes = fs::read(Path::new(root).join(name)).unwrap();
            assert!(bytes.len() <= req.max_bytes);
            hub.accept(req, Reply::Body(&bytes), 0).unwrap();
        }
        let Poll::Ready(Ok(change)) = hub.poll(agent, G, &Context::from_waker(Waker::noop())) else {
            panic!()
        };
        let snap = change.state.snapshot().unwrap();
        assert_eq!((snap.attempt, snap.sha.as_deref(), snap.total), (1, Some(SHA), Some(5)));
        for id in [153137872392, 153137872808, 153137872813] {
            assert_eq!(snap.jobs[&id].conclusion.as_deref(), Some("success"));
        }
    } else {
        round(&mut hub, human, 0, Some("success"), vec![job(1, 1, Some("success"))]);
    }
    let answer = consume(&mut hub, human, 0);
    assert_eq!(answer, consume(&mut hub, agent, 0));
    assert!(answer.contains("resultado success"));
    let c = hub.cost(agent, G).unwrap();
    assert_eq!((c.requests, c.rounds, c.pages), (2, 1, 1));
    assert!(hub.next(agent, G, 60_000).unwrap().is_none());
    hub.leave(agent);
    hub.leave(human);
    assert_eq!(hub.usage().0, 0);
    if folder.is_some() {
        println!("B5-B4 run=49713013265 attempt=1 sha={SHA} jobs=5 requests=2 readers=2 transitions=0");
    }
}

mod live;
