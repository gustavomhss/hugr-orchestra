//! One existing QA-E task per Node arm through the real Rust launcher, for hosted startup diagnosis only.

use super::*;

#[test]
fn windows_node_runner_starts_from_a_canonical_checkout() -> Result<(), String> {
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true") {
        return Err("the Node startup diagnostic requires a GitHub Actions Windows runner".into());
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let release = me
        .parent()
        .and_then(Path::parent)
        .ok_or("the QA test binary is outside its release target")?;
    let run = format!("q-node-{}", oracle::token());
    let out = root.join("qa/out/windows-node-startup").join(&run);
    std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    let cache = out.join("cache");
    fetch::checkout_semver_for_startup_control(&cache)?;
    let supervisor = std::env::var_os("HUGR_QA_SUPERVISOR")
        .map(PathBuf::from)
        .unwrap_or_else(|| release.join(exe("hugr-omni-supervisor")));
    let addon = std::env::var_os("HUGR_QA_ADDON")
        .map(PathBuf::from)
        .unwrap_or_else(|| release.join(addon()));
    if !supervisor.is_file() || !addon.is_file() {
        return Err("the startup diagnostic requires an existing Windows supervisor and Node addon".into());
    }
    let mut completed = true;
    for arm in ["std", "omni"] {
        let log = out.join(format!("{arm}.log"));
        let mut cmd = runner("ts", &me, &root, "QA-E", arm);
        let setup = Setup {
            fixture: release.join(exe("omni-fixture")),
            root: root.clone(),
            cache: cache.clone(),
            mode: Mode::Quick,
            run: format!("{run}-{arm}"),
            inject: false,
        };
        cmd.envs(setup.to_env())
            .env("HUGR_QA_SIZES", r#"{"commands":1}"#)
            .env("HUGR_OMNI_SUPERVISOR", &supervisor)
            .env("HUGR_OMNI_ADDON", &addon);
        let prefix = format!("{}-", setup.run);
        let inv = invoke("ts", "QA-E", arm, &mut cmd, &log, (Duration::from_secs(90), &prefix))?;
        let task_succeeded = matches!(inv.ended, report::Ended::Ok)
            && matches!(
                inv.records.as_slice(),
                [task, end] if task.kind == "task"
                    && task.name == "git-status"
                    && task.fail.is_none()
                    && !task.hung
                    && end.kind == "end"
            );
        completed &= task_succeeded;
        let json = serde_json::json!({
            "qualifying": false,
            "arm": arm,
            "task_succeeded": task_succeeded,
            "program": cmd.get_program().to_string_lossy(),
            "args": cmd.get_args().map(|c| c.to_string_lossy()).collect::<Vec<_>>(),
            "cwd": cmd.get_current_dir(),
            "supervisor": supervisor,
            "addon": addon,
            "records": inv.records,
            "leftovers": inv.leftovers,
            "stderr": std::fs::read_to_string(&log).map_err(|e| e.to_string())?,
        });
        std::fs::write(out.join(format!("{arm}.json")), format!("{json:#}\n")).map_err(|e| e.to_string())?;
        println!("{json}");
    }
    if !completed {
        return Err(format!("a Node startup diagnostic task failed, logs at {}", out.display()));
    }
    Ok(())
}
