//! One runner invocation (the runner protocol of `qa/README.md`): records come on its stdout, its asks to the
//! oracle too (`check`, `usage`, `arm`, `pin-console`); a `Watch` serves them and sends the answers to its stdin. A
//! runner that misses its deadline is ended and counted as hung, and the records it printed are kept.

use std::ffi::OsStr;
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{ChildStdin, Command, Stdio};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::oracle::{self, Ask, Found, Watch};
use crate::record::Record;
use crate::report::{Ended, Invocation};
use crate::setup::{INJECT, SOAK_TASK_WITHIN};

/// After a runner ended, how long its stdout may stay open (a leftover holding it) before the records are taken.
const DRAIN: Duration = Duration::from_secs(5);
/// The final observation of what a runner left: one snapshot and the kills.
pub const FINAL: Duration = Duration::from_secs(20);
/// Windows: how often the runner's tree is observed while it runs, besides the batches' own sampling.
const SAMPLE: Duration = Duration::from_secs(2);
/// How long a runner's ask stays valid: less than the runner's own wait (90 s, `rust/ask.rs`, `node/runner.mjs`), so
/// an answer it no longer waits for never acts.
const ASKED: Duration = Duration::from_secs(60);

pub fn invoke(
    lang: &str,
    workload: &str,
    arm: &str,
    cmd: &mut Command,
    log: &Path,
    (bound, prefix): (Duration, &str),
) -> Result<Invocation, String> {
    let soak_trace = Watch::soak_trace_path(lang, workload, arm, cmd, log);
    let file = std::fs::File::create(log).map_err(|e| format!("{}: {e}", log.display()))?;
    let start = oracle::before_spawn();
    let mut child = cmd
        .env("HUGR_QA_BOUND_MS", bound.as_millis().to_string())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(file)
        .spawn()
        .map_err(|e| format!("{lang} runner: {e}"))?;
    let stdout = child.stdout.take().ok_or("no runner stdout")?;
    let stdin = Arc::new(Mutex::new(child.stdin.take().ok_or("no runner stdin")?));
    let watch = Watch::start_runner(child.id(), start, oracle::requires_console(workload, arm), soak_trace);
    let pin_within = if workload == "K6" {
        SOAK_TASK_WITHIN
    } else {
        oracle::CONSOLE_SETUP_WITHIN
    };
    let records = Arc::new(Mutex::new(Vec::new()));
    let (done, drained) = mpsc::channel();
    let seen = records.clone();
    let asks = watch.clone();
    let windows_ts = cfg!(windows) && lang == "ts";
    let register_injection = windows_ts
        && arm == "omni"
        && cmd
            .get_envs()
            .any(|(key, value)| key == INJECT && value == Some(OsStr::new("1")));
    let mut injection = register_injection.then_some(InjectionRegistration::Awaiting);
    std::thread::spawn(move || {
        let mut junk = Vec::new();
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            let value: Value = serde_json::from_str(&line).unwrap_or(Value::Null);
            let kind = value["kind"].as_str();
            if kind == Some("register-injection") {
                if let Some(registration) = &mut injection {
                    registration.receive(&value, oracle::filetime_now());
                }
                continue;
            }
            // The Node clock can precede the native creation timestamp even after spawn returns.
            // This request is sent while the fixture is held and before the oracle can sample it.
            let pin_received = (windows_ts && kind == Some("pin-console")).then(oracle::filetime_now);
            match ask_of(&value, pin_received) {
                Some((mut ask, id)) => {
                    if let (Some(registration), Ask::Check { probe, .. }) = (&mut injection, &mut ask) {
                        registration.apply(probe);
                    }
                    let within = if matches!(&ask, Ask::PinConsole { .. }) {
                        value["within_ms"]
                            .as_u64()
                            .map_or(pin_within, |ms| Duration::from_millis(ms).min(pin_within))
                    } else {
                        ASKED
                    };
                    asks.ask(ask, within, id.map(|id| answer(id, stdin.clone())));
                }
                None => match serde_json::from_value::<Record>(value) {
                    Ok(record) if !record.kind.is_empty() => seen.lock().map(|mut r| r.push(record)).unwrap_or(()),
                    _ => junk.push(line),
                },
            }
        }
        let _ = done.send(junk);
    });
    let started = Instant::now();
    let mut sampled = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            break Some(status);
        }
        if started.elapsed() > bound {
            let _ = child.kill();
            let _ = child.wait();
            break None;
        }
        // Windows: observe the runner's tree now and then, so that what it leaves can be traced to it after it ends.
        if cfg!(windows) && sampled.elapsed() >= SAMPLE {
            sampled = Instant::now();
            watch.ask(Ask::Sample, SAMPLE, None);
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    match drained.recv_timeout(DRAIN) {
        Ok(junk) if !junk.is_empty() => eprintln!(
            "qa/run: {lang} {workload} {arm} printed non-record lines: {:?}",
            &junk[..junk.len().min(3)]
        ),
        Ok(_) => {}
        Err(_) => {
            eprintln!("qa/run: {lang} {workload} {arm}: its stdout stayed open after it ended; records so far kept")
        }
    }
    // However it ended (finished, crashed, killed at its limit), one bounded observation of what its tasks left: the
    // proven leftovers are counted and killed.
    let final_ask = Ask::Final {
        prefix: prefix.to_owned(),
    };
    let leftovers = watch
        .ask_now(final_ask, FINAL)
        .and_then(|found| serde_json::from_value::<Found>(found).map_err(|e| e.to_string()))
        .map(|found| found.proven);
    let records = records.lock().map(|r| r.clone()).unwrap_or_default();
    let ended_well = records.iter().any(|r| r.kind == "end");
    let ended = match status {
        None => Ended::Hung(format!("the runner did not finish within {bound:?}")),
        Some(s) if s.success() && ended_well => Ended::Ok,
        // Exit 3: the runner stopped itself with an error it reported (its log says which).
        Some(s) if s.code() == Some(3) => {
            Ended::Error(format!("the runner reported an error (exit 3): {}", log.display()))
        }
        Some(s) => Ended::Crash(format!("{s}, {}", log.display())),
    };
    Ok(Invocation {
        lang: lang.into(),
        workload: workload.into(),
        arm: arm.into(),
        records,
        ended,
        leftovers,
        left_running: watch.left_running(),
        seconds: started.elapsed().as_secs_f64(),
    })
}

/// The injection marker is emitted just after the direct spawn, before running the task. Only the next
/// check may use its native receipt as the upper bound, for a unique root with the same PID and lower bound.
enum InjectionRegistration {
    Awaiting,
    Registered { pid: u32, from: u64, received: u64 },
    Consumed,
}

impl InjectionRegistration {
    fn receive(&mut self, line: &Value, received: u64) {
        if matches!(self, Self::Awaiting) {
            let pid = line["pid"].as_u64().and_then(|n| u32::try_from(n).ok());
            *self = match (pid, line["from"].as_u64()) {
                (Some(pid), Some(from)) if pid != 0 => Self::Registered { pid, from, received },
                _ => Self::Consumed,
            };
        }
    }

    fn apply(&mut self, probe: &mut oracle::Probe) {
        let Self::Registered { pid, from, received } = std::mem::replace(self, Self::Consumed) else {
            return;
        };
        let mut matches = probe
            .roots
            .iter_mut()
            .filter(|root| root.pid == pid && root.from == from);
        if let Some(root) = matches.next()
            && matches.next().is_none()
        {
            root.to = received;
        }
    }
}

/// A line that asks the oracle: `{"kind":"check","id":n,"probe":{..},"last":b,"batch_since":t}`,
/// `{"kind":"usage","id":n}` or `{"kind":"arm","on":b}`.
fn ask_of(line: &Value, pin_received: Option<u64>) -> Option<(Ask, Option<u64>)> {
    let id = line["id"].as_u64();
    let ask = match line["kind"].as_str()? {
        "check" => Ask::Check {
            probe: serde_json::from_value(line["probe"].clone()).ok()?,
            last: line["last"].as_bool()?,
            batch_since: line["batch_since"].as_u64()?,
        },
        "pin-console" => {
            let mut fixture: oracle::Root = serde_json::from_value(line["fixture"].clone()).ok()?;
            if let Some(received) = pin_received {
                fixture.to = received;
            }
            Ask::PinConsole { fixture }
        }
        "usage" => Ask::Usage,
        "arm" => Ask::Arm(line["on"].as_bool()?),
        _ => return None,
    };
    Some((ask, id))
}

/// The answer to ask `id`, as one line on the runner's stdin: `{"id":n,"ok":..}` or `{"id":n,"error":".."}`.
fn answer(id: u64, stdin: Arc<Mutex<ChildStdin>>) -> crate::oracle::Answer {
    Box::new(move |result| {
        let line = match result {
            Ok(value) => json!({ "id": id, "ok": value }),
            Err(e) => json!({ "id": id, "error": e }),
        };
        if let Ok(mut stdin) = stdin.lock() {
            let _ = writeln!(stdin, "{line}").and_then(|()| stdin.flush());
        }
    })
}

#[cfg(test)]
mod tests {
    use std::process::Command;
    use std::time::Duration;

    use serde_json::json;

    use super::{InjectionRegistration, ask_of, invoke};
    use crate::oracle::{self, Ask, MARKER, Probe, Root, STAMP};
    use crate::report::Ended;
    use crate::setup::test_fixture as fixture;

    #[test]
    fn windows_ts_pin_console_uses_native_receipt_as_its_upper_bound() {
        let js = Root {
            pid: 42,
            from: 1_000_000,
            to: 1_010_000,
        };
        let received = 1_040_000;
        let created = js.to + 20_640;
        assert!(!js.is(js.pid, created));

        let pin = json!({"kind": "pin-console", "id": 7, "fixture": js});
        let Some((Ask::PinConsole { fixture }, Some(7))) = ask_of(&pin, Some(received)) else {
            panic!("expected the fixture pin ask");
        };
        assert_eq!(fixture.pid, js.pid);
        assert_eq!(fixture.from, js.from);
        assert_eq!(fixture.to, received);
        assert!(fixture.is(js.pid, created));
        assert!(fixture.is(js.pid, received));
        assert!(!fixture.is(js.pid, received + 1));
        assert!(!fixture.is(js.pid, js.from - STAMP - 1));
        assert!(!fixture.is(js.pid + 1, created));
    }

    #[test]
    fn windows_ts_pin_console_receipt_never_changes_a_probe_or_a_rust_pin() {
        let root = Root {
            pid: 42,
            from: 1_000_000,
            to: 1_010_000,
        };
        let pin = json!({"kind": "pin-console", "fixture": root});
        let Some((Ask::PinConsole { fixture }, None)) = ask_of(&pin, None) else {
            panic!("expected the Rust fixture pin ask");
        };
        assert_eq!(fixture, root);

        let check = json!({
            "kind": "check",
            "probe": {"tag": "task", "roots": [root], "since": root.from},
            "last": true,
            "batch_since": root.from,
        });
        let Some((Ask::Check { probe, .. }, None)) = ask_of(&check, Some(root.to + 20_640)) else {
            panic!("expected the ordinary probe ask");
        };
        assert_eq!(probe.roots.as_slice(), &[root]);
        assert!(!probe.roots[0].is(root.pid, root.to + 1));
    }

    #[test]
    fn windows_ts_injection_receipt_updates_only_the_registered_root_on_the_next_check() {
        let root = Root {
            pid: 42,
            from: 1_000_000,
            to: 1_010_000,
        };
        let other = Root { pid: 43, ..root };
        let later = Root {
            from: root.from + 1,
            ..root
        };
        let received = 1_040_000;
        let created = root.to + 20_640;
        let marker = json!({"pid": root.pid, "from": root.from});
        let mut registration = InjectionRegistration::Awaiting;
        let mut probe = Probe {
            tag: "task".into(),
            roots: vec![root, other, later],
            since: root.from,
        };
        registration.receive(&marker, received);
        registration.apply(&mut probe);
        assert!(!root.is(root.pid, created));
        assert_eq!(probe.roots, [Root { to: received, ..root }, other, later]);
        assert!(probe.roots[0].is(root.pid, created));
        assert!(!probe.roots[0].is(root.pid, received + 1));
        assert!(!probe.roots[0].is(root.pid, root.from - STAMP - 1));

        probe.roots[0] = root;
        registration.receive(&marker, received);
        registration.apply(&mut probe);
        assert_eq!(probe.roots, [root, other, later]);
    }

    #[test]
    fn windows_ts_injection_receipt_expires_on_an_unmatched_or_ambiguous_check() {
        let root = Root {
            pid: 42,
            from: 1_000_000,
            to: 1_010_000,
        };
        let marker = json!({"pid": root.pid, "from": root.from});
        for roots in [vec![], vec![root, root]] {
            let mut registration = InjectionRegistration::Awaiting;
            registration.receive(&marker, 1_040_000);
            let mut probe = Probe {
                tag: "task".into(),
                roots: roots.clone(),
                since: root.from,
            };
            registration.apply(&mut probe);
            assert_eq!(probe.roots, roots);

            probe.roots = vec![root];
            registration.apply(&mut probe);
            assert_eq!(probe.roots, [root]);
        }
    }

    /// A runner that blocks with live descendants of its own (as a std task leaves them) is ended at its limit; the
    /// final observation proves, counts and kills those descendants, so nothing it started outlives the invocation.
    #[test]
    fn a_blocked_runners_descendants_are_counted_and_killed_after_its_limit() {
        let tmp = std::env::temp_dir();
        let (log, pids) = (
            tmp.join("omni-qa-invoke-test.log"),
            tmp.join("omni-qa-invoke-test.pids"),
        );
        let _ = std::fs::remove_file(&pids);
        let mut runner = Command::new(fixture());
        runner
            .args([format!("pidlog={}", pids.display()), "tree=2".into(), "hang".into()])
            .env(MARKER, "qtest1i0-std-1-");
        let inv = invoke(
            "rust",
            "QA-X",
            "std",
            &mut runner,
            &log,
            (Duration::from_secs(3), "qtest1i0-"),
        )
        .unwrap();
        assert!(matches!(inv.ended, Ended::Hung(_)));
        let logged: Vec<u32> = std::fs::read_to_string(&pids)
            .unwrap()
            .lines()
            .map(|l| l.trim().parse().unwrap())
            .collect();
        let (mut left, mut want) = (inv.leftovers.unwrap(), logged[1..].to_vec());
        left.sort_unstable();
        want.sort_unstable();
        assert_eq!(
            left, want,
            "the runner's descendants (the runner itself was {})",
            logged[0]
        );
        let alive: Vec<u32> = oracle::snapshot().unwrap().iter().map(|p| p.pid).collect();
        assert!(want.iter().all(|p| !alive.contains(p)), "still alive: {want:?}");
        let _ = std::fs::remove_file(&pids);
        let _ = std::fs::remove_file(&log);
    }
}
