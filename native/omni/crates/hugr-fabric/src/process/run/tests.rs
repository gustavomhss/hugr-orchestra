//! The finish rule (§6), as a pure function: a run that finishes at or after its deadline timed out, whatever
//! order its events came in; a cause that came first stays.

use super::*;
use crate::types::{Data, Stream};

/// A run whose root exited 0 by itself, ending now with `outcome`, its deadline `due`.
fn finished(outcome: Outcome, due: Option<Instant>) -> Result<RunOutput, Error> {
    let exit = Exit {
        code: Some(0),
        signal: None,
        reason: Reason::Exit,
        memory_limit: None,
    };
    let output = Collected {
        stdout: Data::Text("out".into()),
        stderr: Data::Text(String::new()),
        over_limit: None,
        failed: None,
    };
    outcome.settle(due, exit, output)
}

#[test]
fn a_run_that_finishes_at_its_deadline_timed_out_whatever_came_first() {
    let passed = Some(Instant::now());
    let ahead = Instant::now().checked_add(Duration::from_secs(3600));
    let late = finished(Outcome::Normal, passed).expect("a timed-out run resolves");
    let exit = &late.exit;
    assert_eq!(
        (exit.reason, exit.code, exit.success()),
        (Reason::Timeout, Some(0), false)
    );
    assert_eq!(late.stdout, Data::Text("out".into()));

    for due in [ahead, None] {
        let in_time = finished(Outcome::Normal, due).expect("resolves");
        assert!(in_time.exit.success(), "{due:?}: {:?}", in_time.exit);
    }
    let timed_out = finished(Outcome::Timeout, ahead).expect("resolves");
    assert_eq!(timed_out.exit.reason, Reason::Timeout);

    let aborted = finished(Outcome::Aborted, passed).expect_err("cancelled first");
    assert_eq!(aborted.code(), ErrorCode::Aborted);
    assert_eq!(aborted.result().map(|r| r.exit.reason), Some(Reason::Aborted));
    let broken = Outcome::Broken(Error::output_limit(Stream::Stdout, 1));
    assert_eq!(
        finished(broken, passed).expect_err("over the limit first").code(),
        ErrorCode::OutputLimit
    );
}
