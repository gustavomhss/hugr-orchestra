//! Repeated observations of the original Node QA-A console handshake in fresh processes.

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use serde_json::json;

use super::{Mode, PHASE_OUT, Setup, cap, exe, fetch, invoke, oracle, runner};
use crate::report::Ended;

const SAMPLES: usize = 8;

pub(super) fn main() -> ExitCode {
    match diagnose() {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(1),
        Err(error) => {
            eprintln!("qa-console-diagnostic: {error}");
            ExitCode::from(2)
        }
    }
}

fn diagnose() -> Result<bool, String> {
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true") {
        return Err("the console diagnostic requires a hosted Windows Actions runner".into());
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let fixture = me.with_file_name(exe("omni-fixture"));
    let supervisor = staged("HUGR_QA_SUPERVISOR")?;
    let addon = staged("HUGR_QA_ADDON")?;
    if !fixture.is_file() {
        return Err(format!("missing release fixture: {}", fixture.display()));
    }

    let parent = root.join("qa/out");
    let out = parent.join("windows-ts-console-control");
    std::fs::create_dir_all(&parent).map_err(|e| format!("{}: {e}", parent.display()))?;
    std::fs::create_dir(&out).map_err(|e| format!("{}: {e}", out.display()))?;
    let setup = Setup {
        root: root.clone(),
        fixture: fixture.clone(),
        cache: fetch::cache_dir(&root),
        mode: Mode::Full,
        run: format!("q-{}", oracle::token()),
        inject: false,
    };

    let mut observations = Vec::with_capacity(SAMPLES);
    for index in 1..=SAMPLES {
        let setup = Setup {
            run: format!("{}i{index}", setup.run),
            ..setup.clone()
        };
        let mut cmd = runner("ts", &me, &root, "QA-A", "omni");
        cmd.arg("--diagnose-console-only")
            .envs(setup.to_env())
            .env_remove(PHASE_OUT)
            .env("HUGR_OMNI_SUPERVISOR", &supervisor)
            .env("HUGR_OMNI_ADDON", &addon);
        let log = out.join(format!("{index:02}.log"));
        let prefix = format!("{}-", setup.run);
        let within = cap("QA-A", setup.mode);
        let observation = match invoke("ts", "QA-A", "omni", &mut cmd, &log, (within, &prefix)) {
            Ok(run) => {
                let error = match &run.ended {
                    Ended::Ok => None,
                    Ended::Error(why) | Ended::Crash(why) | Ended::Hung(why) | Ended::NotRun(why) => Some(why),
                };
                let completed = error.is_none()
                    && matches!(run.records.as_slice(), [end] if end.kind == "end")
                    && run.leftovers.as_ref().is_ok_and(Vec::is_empty)
                    && run.left_running.is_empty();
                json!({
                    "sample": index,
                    "completed": completed,
                    "runnerError": error,
                    "seconds": run.seconds,
                    "records": run.records,
                    "leftovers": run.leftovers,
                    "leftRunning": run.left_running,
                    "stderrLog": log,
                })
            }
            Err(error) => json!({
                "sample": index,
                "completed": false,
                "runnerError": error,
                "stderrLog": log,
            }),
        };
        println!("OMNI_WINDOWS_TS_CONSOLE={observation}");
        observations.push(observation);
    }
    let completed = observations.iter().filter(|r| r["completed"] == true).count();
    let result = json!({
        "qualifying": false,
        "expectedSamples": SAMPLES,
        "completedSamples": completed,
        "fixture": fixture,
        "supervisor": supervisor,
        "addon": addon,
        "samples": observations,
    });
    std::fs::write(out.join("result.json"), format!("{result:#}\n")).map_err(|e| e.to_string())?;
    Ok(completed == SAMPLES)
}

fn staged(name: &str) -> Result<PathBuf, String> {
    let path = std::env::var_os(name)
        .map(PathBuf::from)
        .ok_or_else(|| format!("{name} was not set"))?;
    if !path.is_absolute() || !path.is_file() {
        return Err(format!("{name} must name an absolute staged file: {}", path.display()));
    }
    Ok(path)
}
