//! A native ARM64 system-ConPTY control of only the original PowerShell startup and first command.

use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};
use std::time::Duration;

use serde_json::{Value, json};

use super::{Mode, PHASE_OUT, Setup, addon, cap, exe, fetch, oracle};
use crate::invoke::invoke;
use crate::report::Ended;

const TRANSPORT: &str = "HUGR_QA_DIRECT_TRANSPORT";

pub(super) fn main(args: &[String]) -> ExitCode {
    match run(args) {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(1),
        Err(error) => {
            eprintln!("qa-direct-conpty: {error}");
            ExitCode::from(2)
        }
    }
}

fn run(args: &[String]) -> Result<bool, String> {
    let [helper, powershell, output] = args else {
        return Err("expected absolute paths for the helper, PowerShell image and fresh output directory".into());
    };
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true") {
        return Err("this control requires a native ARM64 Windows Actions runner".into());
    }
    for app in [helper, powershell] {
        let app = Path::new(app);
        if !app.is_absolute() || !app.is_file() {
            return Err(format!("expected an absolute executable path: {}", app.display()));
        }
    }
    if !Path::new(output).is_absolute() || Path::new(output).exists() {
        return Err("expected a fresh absolute output directory".into());
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let release = me.parent().ok_or("omni-qa has no directory")?;
    let setup = Setup {
        fixture: release.join(exe("omni-fixture")),
        root: root.clone(),
        cache: fetch::cache_dir(&root),
        mode: Mode::Full,
        run: format!("q-{}i0", oracle::token()),
        inject: false,
    };
    let supervisor = std::env::var_os("HUGR_QA_SUPERVISOR")
        .map(PathBuf::from)
        .unwrap_or_else(|| release.join(exe("hugr-omni-supervisor")));
    let addon = std::env::var_os("HUGR_QA_ADDON")
        .map(PathBuf::from)
        .unwrap_or_else(|| release.join(addon()));
    let mut cmd = Command::new("node");
    // Use ordinary Windows QA's cwd and setup. Only the optional Omni arm loads the staged binaries.
    cmd.current_dir(root)
        .arg("qa/node/windows-ps-direct.mjs")
        .args([helper, powershell, output])
        .envs(setup.to_env())
        .env_remove(PHASE_OUT)
        .env("HUGR_OMNI_SUPERVISOR", supervisor)
        .env("HUGR_OMNI_ADDON", addon)
        .env("HUGR_QA_BOUND_MS", cap("QA-C", setup.mode).as_millis().to_string());
    if std::env::var(TRANSPORT).as_deref() == Ok("omni-k1") {
        return with_oracle(&mut cmd, &setup, Path::new(output));
    }
    let run = crate::bounded::run(&mut cmd, Duration::from_secs(140))?;
    print!("{}", run.stdout);
    eprint!("{}", run.stderr);
    Ok(run.status.success())
}

fn with_oracle(cmd: &mut Command, setup: &Setup, out: &Path) -> Result<bool, String> {
    std::fs::create_dir(out).map_err(|error| format!("{}: {error}", out.display()))?;
    let log = out.join("runner.stderr");
    let receipt_path = out.join("receipt.json");
    let prefix = format!("{}-", setup.run);
    let invoked = invoke("ts", "QA-C", "omni", cmd, &log, (cap("QA-C", setup.mode), &prefix));
    let received = std::fs::read_to_string(&receipt_path)
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok());
    let dialogue_passed = received.as_ref().is_some_and(|receipt| receipt["passed"] == true);
    let result = match invoked {
        Ok(run) => {
            let runner_error = match &run.ended {
                Ended::Ok => None,
                Ended::Error(why) | Ended::Crash(why) | Ended::Hung(why) | Ended::NotRun(why) => Some(why),
            };
            let task_passed = matches!(run.records.as_slice(), [task, end] if task.kind == "task"
                && task.workload == "QA-C" && task.name == "powershell" && task.arm == "omni"
                && !task.hung && !task.unobserved && task.orphans == 0 && task.incomplete == 0
                && task.lost == 0 && task.fail.is_none() && task.skip.is_none() && end.kind == "end");
            let passed = dialogue_passed && runner_error.is_none() && task_passed
                && run.leftovers.as_ref().is_ok_and(Vec::is_empty) && run.left_running.is_empty();
            json!({
                "qualifying": false,
                "passed": passed,
                "dialoguePassed": dialogue_passed,
                "runnerError": runner_error,
                "records": run.records,
                "leftovers": run.leftovers,
                "leftRunning": run.left_running,
                "seconds": run.seconds,
            })
        }
        Err(error) => json!({
            "qualifying": false,
            "passed": false,
            "dialoguePassed": dialogue_passed,
            "runnerError": error,
        }),
    };
    if !receipt_path.exists() {
        let failure = json!({
            "qualifying": false,
            "transport": "omni-k1-system-conpty",
            "oracleAttached": true,
            "passed": false,
            "failure": {"phase": "runner-preflight", "message": "the Node runner did not write a receipt"},
            "runnerError": result["runnerError"],
        });
        std::fs::write(&receipt_path, format!("{failure:#}\n")).map_err(|error| error.to_string())?;
    }
    std::fs::write(out.join("oracle.json"), format!("{result:#}\n")).map_err(|error| error.to_string())?;
    println!("OMNI_ARM64_DIRECT_CONPTY_ORACLE={result}");
    Ok(result["passed"] == true)
}
