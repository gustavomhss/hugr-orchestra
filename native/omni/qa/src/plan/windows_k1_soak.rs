//! Focused hosted ownership diagnostic using the unchanged full TypeScript K6 and K1 observation.

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use serde_json::{Value, json};

use super::{Mode, PHASE_OUT, Setup, cap, exe, fetch, invoke, oracle, runner};
use crate::oracle::Watch;
use crate::report::Ended;
use crate::setup::SOAK;

pub(super) fn main(inputs: &[String]) -> ExitCode {
    match run(inputs) {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(1),
        Err(error) => {
            eprintln!("qa-k1-soak-control: {error}");
            ExitCode::from(2)
        }
    }
}

fn run(inputs: &[String]) -> Result<bool, String> {
    let [output] = inputs else {
        return Err("expected one fresh absolute output directory".into());
    };
    let out = Path::new(output);
    if !out.is_absolute() || out.exists() {
        return Err("expected a fresh absolute output directory".into());
    }
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true") {
        return Err("the ownership diagnostic requires a hosted Windows ARM64 runner".into());
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let fixture = staged_file(me.with_file_name(exe("omni-fixture")))?;
    let supervisor = staged("HUGR_QA_SUPERVISOR")?;
    let addon = staged("HUGR_QA_ADDON")?;
    std::fs::create_dir(out).map_err(|e| format!("{}: {e}", out.display()))?;

    let setup = Setup {
        root: root.clone(),
        fixture: fixture.clone(),
        cache: fetch::cache_dir(&root),
        mode: Mode::Full,
        run: format!("q-{}i0", oracle::token()),
        inject: false,
    };
    let mut cmd = runner("ts", &me, &root, "K6", "omni");
    cmd.envs(setup.to_env())
        .env_remove(PHASE_OUT)
        .env("HUGR_OMNI_SUPERVISOR", &supervisor)
        .env("HUGR_OMNI_ADDON", &addon)
        .env(Watch::SOAK_TRACE, "1");
    let log = out.join("ts-K6-omni.log");
    let evidence_path = log.with_extension("ownership.json");
    let prefix = format!("{}-", setup.run);
    let outcome = invoke("ts", "K6", "omni", &mut cmd, &log, (cap("K6", setup.mode), &prefix));
    let evidence = std::fs::read_to_string(&evidence_path)
        .ok()
        .and_then(|data| serde_json::from_str::<Value>(&data).ok());

    let result = match outcome {
        Ok(inv) => {
            let error = match &inv.ended {
                Ended::Ok => None,
                Ended::Error(why) | Ended::Crash(why) | Ended::Hung(why) | Ended::NotRun(why) => Some(why),
            };
            let soak = match inv.records.as_slice() {
                [record, end] if record.kind == "k6" && record.workload == "K6" && record.arm == "omni"
                    && record.samples == Some(SOAK) && end.kind == "end" => Some(record),
                _ => None,
            };
            let collected = error.is_none() && soak.is_some_and(|record| {
                evidence.as_ref().is_some_and(|trace| trace["incompleteTotal"] == record.incomplete)
            });
            let k1_clear = collected && soak.is_some_and(|record| {
                record.orphans == 0 && record.incomplete == 0 && !record.unobserved
            }) && inv.leftovers.as_ref().is_ok_and(Vec::is_empty) && inv.left_running.is_empty();
            json!({
                "qualifying": false,
                "collected": collected,
                "k1Clear": k1_clear,
                "runnerError": error,
                "records": inv.records,
                "leftovers": inv.leftovers,
                "leftRunning": inv.left_running,
                "seconds": inv.seconds,
            })
        }
        Err(error) => json!({
            "qualifying": false,
            "collected": false,
            "k1Clear": false,
            "runnerError": error,
        }),
    };
    let result = json!({
        "observation": result,
        "fixture": fixture,
        "supervisor": supervisor,
        "addon": addon,
        "ownershipEvidence": evidence_path,
        "stderr": log,
    });
    std::fs::write(out.join("result.json"), format!("{result:#}\n")).map_err(|e| e.to_string())?;
    println!("OMNI_ARM64_K1_SOAK={result}");
    if result["observation"]["collected"] != true {
        return Err(format!("the exact K6 ownership trace was not collected: {}", evidence_path.display()));
    }
    Ok(result["observation"]["k1Clear"] == true)
}

fn staged(name: &str) -> Result<PathBuf, String> {
    let path = std::env::var_os(name)
        .map(PathBuf::from)
        .ok_or_else(|| format!("{name} must name its exact staged file"))?;
    staged_file(path)
}

fn staged_file(path: PathBuf) -> Result<PathBuf, String> {
    if !path.is_absolute() || !path.is_file() {
        return Err(format!("expected an absolute staged file: {}", path.display()));
    }
    Ok(path)
}
