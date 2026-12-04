//! Run the existing TypeScript QA-C driver and K1 observer once against a selected Windows ARM64 supervisor.

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use serde_json::json;

use super::{Mode, Setup, cap, configured_runner, exe, fetch, invoke, locations, oracle};
use crate::report::Ended;

pub(super) fn main(output: &Path) -> ExitCode {
    match run(output) {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(1),
        Err(error) => {
            eprintln!("qa ARM64 QA-C control: {error}");
            ExitCode::from(2)
        }
    }
}

fn run(output: &Path) -> Result<bool, String> {
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true")
        || std::env::var("RUNNER_ARCH").as_deref() != Ok("ARM64")
        || !output.is_absolute()
    {
        return Err("expected a hosted native ARM64 runner and an absolute output directory".into());
    }
    let (root, me) = locations()?;
    let release = me.parent().ok_or("no release directory")?;
    for name in ["HUGR_QA_SUPERVISOR", "HUGR_QA_ADDON"] {
        let path = std::env::var_os(name)
            .map(PathBuf::from)
            .ok_or_else(|| format!("missing {name}"))?;
        if !path.is_absolute() || !path.is_file() {
            return Err(format!("expected {name} to name an existing absolute file"));
        }
    }
    let fixture = release.join(exe("omni-fixture"));
    if !fixture.is_file() {
        return Err(format!("missing compiled fixture {}", fixture.display()));
    }
    std::fs::create_dir(output).map_err(|error| format!("{}: {error}", output.display()))?;
    let setup = Setup {
        fixture,
        cache: fetch::cache_dir(&root),
        root,
        mode: Mode::Full,
        run: format!("q-{}i0", oracle::token()),
        inject: false,
    };
    let mut cmd = configured_runner("ts", &me, release, &setup, "QA-C", "omni");
    let trace = output.join("powershell-io.json");
    cmd.env("HUGR_QA_ARM64_TRACE", &trace);
    let prefix = format!("{}-", setup.run);
    let log = output.join("runner.stderr");
    let limit = cap("QA-C", setup.mode);
    let call = invoke("ts", "QA-C", "omni", &mut cmd, &log, (limit, &prefix))?;
    let ended = match &call.ended {
        Ended::Ok => None,
        Ended::Error(error) | Ended::Crash(error) | Ended::Hung(error) | Ended::NotRun(error) => Some(error),
    };
    let trace: serde_json::Value = std::fs::read(&trace)
        .ok()
        .and_then(|raw| serde_json::from_slice(&raw).ok())
        .unwrap_or_default();
    let traced = trace["truncated"] == false && trace["events"].as_array().is_some_and(|items| !items.is_empty());
    let observed = call
        .records
        .iter()
        .any(|record| record.kind == "task" && record.name == "powershell" && record.skip.is_none());
    let passed = ended.is_none()
        && traced
        && observed
        && call.records.iter().all(|record| {
            !record.hung
                && record.fail.is_none()
                && !record.unobserved
                && record.orphans == 0
                && record.incomplete == 0
                && record.lost == 0
        })
        && call.leftovers.as_ref().is_ok_and(Vec::is_empty)
        && call.left_running.is_empty();
    let receipt = json!({
        "qualifying": false,
        "mode": "full",
        "lang": call.lang,
        "workload": call.workload,
        "arm": call.arm,
        "boundMs": limit.as_millis(),
        "passed": passed,
        "traceComplete": traced,
        "powerShellTaskRecorded": observed,
        "runnerError": ended,
        "records": call.records,
        "leftovers": call.leftovers,
        "leftRunning": call.left_running,
        "seconds": call.seconds,
    });
    std::fs::write(output.join("receipt.json"), format!("{receipt:#}\n")).map_err(|error| error.to_string())?;
    if !traced || !observed {
        return Err("the PowerShell task and its complete trace were not both recorded".into());
    }
    Ok(passed)
}
