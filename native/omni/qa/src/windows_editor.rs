//! Hosted Windows editor task trace and scratch Git stdio comparison through the original oracle.

use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};
use std::time::Duration;

use serde_json::json;

use crate::invoke::invoke;
use crate::report::Ended;
use crate::setup::{Mode, Setup};

pub(super) fn main() -> ExitCode {
    match trace() {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(1),
        Err(error) => {
            eprintln!("qa-editor-trace: {error}");
            ExitCode::from(2)
        }
    }
}

fn trace() -> Result<bool, String> {
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true") {
        return Err("the editor trace requires a hosted Windows Actions runner".into());
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let fixture = me.with_file_name("omni-fixture.exe");
    let target = if cfg!(target_arch = "aarch64") { "win32-arm64-msvc" } else { "win32-x64-msvc" };
    let staged = root.join("dist/omni").join(target);
    let supervisor = std::env::var_os("HUGR_QA_SUPERVISOR")
        .map(PathBuf::from)
        .unwrap_or_else(|| staged.join("hugr-omni-supervisor.exe"));
    if !fixture.is_file() || !supervisor.is_absolute() || !supervisor.is_file() {
        return Err(format!("missing release fixture or staged supervisor: {fixture:?}, {supervisor:?}"));
    }
    let out = root.join("qa/out/windows-editor-task-control");
    std::fs::create_dir_all(root.join("qa/out")).map_err(|e| e.to_string())?;
    std::fs::create_dir(&out).map_err(|e| format!("{}: {e}", out.display()))?;
    let mut complete = true;
    for (arm, null_stdio) in [("omni", false), ("omni", true), ("std", true), ("std", false)] {
        let (label, flag, stdio) = if null_stdio {
            (format!("{arm}-null-stdio"), "--trace-windows-editor-null-stdio", "null")
        } else {
            (arm.to_owned(), "--trace-windows-editor", "inherited")
        };
        let setup = Setup {
            root: root.clone(),
            fixture: fixture.clone(),
            cache: crate::fetch::cache_dir(&root),
            mode: Mode::Full,
            run: format!("q-{}i0", crate::oracle::token()),
            inject: false,
        };
        let mut cmd = Command::new(&me);
        cmd.args(["runner", "QA-D", arm, flag])
            .envs(setup.to_env())
            .env("HUGR_OMNI_SUPERVISOR", &supervisor);
        let log = out.join(format!("{label}.log"));
        let prefix = format!("{}-", setup.run);
        // Full QA-D's original Windows invocation cap. The task still uses its original 13.5 s bound.
        let run = invoke("rust", "QA-D", arm, &mut cmd, &log, (Duration::from_secs(900), &prefix))?;
        let runner_error = match &run.ended {
            Ended::Ok => None,
            Ended::Error(why) | Ended::Crash(why) | Ended::Hung(why) | Ended::NotRun(why) => Some(why),
        };
        let collected = runner_error.is_none()
            && matches!(run.records.as_slice(), [task, end] if task.kind == "task"
                && task.workload == "QA-D" && task.name == "editor" && task.arm == arm && end.kind == "end");
        let result = json!({
            "qualifying": false,
            "arm": arm,
            "scratchGitStdio": stdio,
            "collected": collected,
            "supervisor": supervisor,
            "fixture": fixture,
            "stderrLog": log,
            "runnerError": runner_error,
            "records": run.records,
            "leftovers": run.leftovers,
            "leftRunning": run.left_running,
        });
        std::fs::write(out.join(format!("{label}.json")), format!("{result:#}\n")).map_err(|e| e.to_string())?;
        println!("OMNI_WINDOWS_EDITOR_TASK={result}");
        complete &= collected;
    }
    Ok(complete)
}
