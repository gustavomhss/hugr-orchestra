//! Isolate the original Windows ARM64 negative Rust QA-C invocation for a Node REPL I/O diagnosis.

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use serde_json::json;

use super::{Mode, PHASE_OUT, Setup, cap, exe, fetch, invoke, oracle, runner};
use crate::report::Ended;

pub(super) fn main(output: &Path) -> ExitCode {
    match run(output) {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(1),
        Err(error) => {
            eprintln!("ARM64 Rust Node REPL control: {error}");
            ExitCode::from(2)
        }
    }
}

fn run(output: &Path) -> Result<bool, String> {
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true")
        || std::env::var("RUNNER_ARCH").as_deref() != Ok("ARM64")
        || !output.is_absolute()
    {
        return Err("expected native Windows ARM64 Actions and a fresh absolute output directory".into());
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .canonicalize()
        .map_err(|error| error.to_string())?;
    let me = std::env::current_exe().map_err(|error| error.to_string())?;
    let release = me.parent().ok_or("no release directory")?;
    let fixture = std::env::var_os("HUGR_QA_DIAG_FIXTURE")
        .map_or_else(|| release.join(exe("omni-fixture")), PathBuf::from);
    let supervisor = std::env::var_os("HUGR_QA_SUPERVISOR")
        .map(PathBuf::from)
        .ok_or("missing signed HUGR_QA_SUPERVISOR")?;
    if !fixture.is_absolute() || !fixture.is_file() || !supervisor.is_absolute() || !supervisor.is_file() {
        return Err("fixture and signed supervisor must be existing absolute files".into());
    }
    std::fs::create_dir(output).map_err(|error| format!("{}: {error}", output.display()))?;
    let setup = Setup {
        fixture,
        cache: fetch::cache_dir(&root),
        root,
        mode: Mode::Quick,
        run: format!("q-{}i4", oracle::token()),
        inject: true,
    };
    let trace = output.join("node-repl-io.json");
    let mut cmd = runner("rust", &me, &setup.root, "QA-C", "omni");
    cmd.arg(&trace)
        .envs(setup.to_env())
        .env_remove(PHASE_OUT)
        .env_remove("HUGR_QA_DIAG_FIXTURE")
        .env("HUGR_OMNI_SUPERVISOR", supervisor);
    let log = output.join("runner.stderr");
    let bound = cap("QA-C", setup.mode);
    let prefix = format!("{}-", setup.run);
    let call = invoke("rust", "QA-C", "omni", &mut cmd, &log, (bound, &prefix))?;
    let runner_error = match &call.ended {
        Ended::Ok => None,
        Ended::Error(error) | Ended::Crash(error) | Ended::Hung(error) | Ended::NotRun(error) => Some(error),
    };
    let capture: serde_json::Value = std::fs::read(&trace)
        .ok()
        .and_then(|raw| serde_json::from_slice(&raw).ok())
        .unwrap_or_default();
    let complete = capture["truncated"] == false && capture["events"].as_array().is_some_and(|rows| !rows.is_empty());
    let task = call.records.iter().find(|record| record.kind == "task" && record.name == "node-repl");
    let injection = call.records.iter().any(|record| {
        record.kind == "task" && record.name == "powershell" && record.orphans == 1 && !record.unobserved
    });
    let passed = runner_error.is_none()
        && complete
        && injection
        && task.is_some_and(|record| {
            record.fail.is_none()
                && record.skip.is_none()
                && !record.hung
                && !record.unobserved
                && record.orphans == 0
                && record.incomplete == 0
                && record.lost == 0
        })
        && call.leftovers.as_ref().is_ok_and(Vec::is_empty)
        && call.left_running.is_empty();
    let receipt = json!({
        "qualifying": false,
        "mode": "quick",
        "negative": true,
        "workload": "QA-C",
        "lang": "rust",
        "boundMs": bound.as_millis(),
        "passed": passed,
        "traceComplete": complete,
        "preludeInjectionObserved": injection,
        "runnerError": runner_error,
        "records": call.records,
        "leftovers": call.leftovers,
        "leftRunning": call.left_running,
        "seconds": call.seconds,
    });
    std::fs::write(output.join("receipt.json"), format!("{receipt:#}\n")).map_err(|error| error.to_string())?;
    if !complete || task.is_none() || !injection {
        return Err("the original negative prelude, Node task and complete trace were not all observed".into());
    }
    Ok(passed)
}
