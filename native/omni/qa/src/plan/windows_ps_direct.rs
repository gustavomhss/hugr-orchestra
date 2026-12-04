//! A native ARM64 system-ConPTY control of only the original PowerShell startup and first command.

use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};
use std::time::Duration;

use super::{Mode, PHASE_OUT, Setup, addon, exe, fetch, oracle};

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
    // Use the ordinary Windows QA runner's checkout cwd, setup and inherited environment. These paths are
    // only environment entries; the direct diagnostic imports neither the addon nor Omni's process wrapper.
    cmd.current_dir(root)
        .arg("qa/node/windows-ps-direct.mjs")
        .args([helper, powershell, output])
        .envs(setup.to_env())
        .env_remove(PHASE_OUT)
        .env("HUGR_OMNI_SUPERVISOR", supervisor)
        .env("HUGR_OMNI_ADDON", addon)
        .env("HUGR_QA_BOUND_MS", super::cap("QA-C", setup.mode).as_millis().to_string());
    let run = crate::bounded::run(&mut cmd, Duration::from_secs(140))?;
    print!("{}", run.stdout);
    eprint!("{}", run.stderr);
    Ok(run.status.success())
}
