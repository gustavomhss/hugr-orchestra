//! Hosted K6 evidence for a Windows package carrying the signed ConPTY sidecars.

use serde_json::{Value, json};

use crate::bounded;
use crate::oracle::HostUsage;
use crate::setup::{SOAK, SOAK_WARM};

use super::*;

const SCHEMA: &str = "hugr-omni-windows-conpty-k6-control-v1";
const HOST_RSS_CAP_KB: i64 = 10 * 1024;

pub(super) fn run() -> Result<bool, String> {
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true") {
        return Err("the Windows K6 control requires a GitHub Actions runner".into());
    }
    if (SOAK_WARM, SOAK) != (50, 1000) {
        return Err("the K6 workload constants differ from the original 50 warmups and 1000 tasks".into());
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let release = me.parent().ok_or("omni-qa has no directory")?;
    let fixture = release.join(exe("omni-fixture"));
    if !fixture.is_file() {
        return Err(format!("the release fixture is missing at {}", fixture.display()));
    }
    let package = Package::from_env()?;
    let source = tool(&root, "git", &["rev-parse", "HEAD"])?;
    let machine = machine(&root)?;
    let out = root.join("qa/out/windows-k6-control");
    std::fs::create_dir_all(root.join("qa/out")).map_err(|e| e.to_string())?;
    std::fs::create_dir(&out).map_err(|e| format!("{}: {e}", out.display()))?;
    let mode = Mode::Full;
    let bound = cap("K6", mode);
    let setup = Setup {
        root,
        fixture,
        cache: out.join("cache"),
        mode,
        run: format!("q-k6-{}", oracle::token()),
        inject: false,
    };
    let mut outcomes = Vec::new();
    let mut pass = true;
    for lang in LANGS {
        let mut own = setup.clone();
        own.run = format!("{}-{lang}", setup.run);
        let (passed, detail) = measure(lang, &me, &own, &package, &out, bound);
        pass &= passed;
        outcomes.push(detail);
    }
    let receipt = json!({
        "schema": SCHEMA,
        "qualifying": false,
        "scope": "Windows packaged ConPTY K6, Rust and TypeScript",
        "k8": "not-measured",
        "k6": if pass { "pass" } else { "fail" },
        "source": source,
        "githubRun": std::env::var("GITHUB_RUN_ID").ok(),
        "githubAttempt": std::env::var("GITHUB_RUN_ATTEMPT").ok(),
        "machine": machine,
        "program": me,
        "fixture": setup.fixture,
        "package": { "supervisor": package.supervisor, "addon": package.addon,
                     "conpty": package.conpty, "openConsole": package.open_console },
        "mode": mode.name(),
        "warmups": SOAK_WARM,
        "samples": SOAK,
        "invocationBoundSeconds": bound.as_secs(),
        "invocations": outcomes,
    });
    std::fs::write(out.join("receipt.json"), format!("{receipt:#}\n")).map_err(|e| e.to_string())?;
    println!("OMNI_WINDOWS_CONPTY_K6={receipt}");
    Ok(pass)
}

struct Package {
    supervisor: PathBuf,
    addon: PathBuf,
    conpty: PathBuf,
    open_console: PathBuf,
}

impl Package {
    fn from_env() -> Result<Self, String> {
        let read = |name: &str, file: &str| {
            let path = std::env::var_os(name).map(PathBuf::from).ok_or_else(|| format!("{name} is required"))?;
            if !path.is_absolute() || path.file_name() != Some(std::ffi::OsStr::new(file)) || !path.is_file() {
                return Err(format!("{name} must name an absolute unpacked package {file}"));
            }
            Ok(path)
        };
        let supervisor = read("HUGR_QA_SUPERVISOR", "hugr-omni-supervisor.exe")?;
        let addon = read("HUGR_QA_ADDON", "hugr_omni.node")?;
        let dir = supervisor.parent().ok_or("the packaged supervisor has no parent directory")?;
        let conpty = dir.join("conpty.dll");
        let open_console = dir.join("OpenConsole.exe");
        let canonical = dir.canonicalize().map_err(|e| e.to_string())?;
        for file in [&supervisor, &addon, &conpty, &open_console] {
            let real = file.canonicalize().map_err(|e| format!("{}: {e}", file.display()))?;
            if real.parent() != Some(canonical.as_path()) || !real.is_file() {
                return Err(format!("{} is not an unpacked package sibling", file.display()));
            }
        }
        Ok(Self {
            supervisor,
            addon,
            conpty,
            open_console,
        })
    }
}

fn tool(root: &Path, program: &str, args: &[&str]) -> Result<String, String> {
    let run = bounded::run(Command::new(program).current_dir(root).args(args), Duration::from_secs(10))?;
    if !run.status.success() {
        return Err(format!("{program} {}: {}", run.status, run.stderr.trim()));
    }
    Ok(run.stdout.trim().to_owned())
}

fn machine(root: &Path) -> Result<Value, String> {
    let script = "JSON.stringify({platform:process.platform,arch:process.arch,node:process.version,\
                   execPath:process.execPath,release:require('node:os').release()})";
    let text = tool(root, "node", &["-p", script])?;
    let machine: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let arch = match std::env::consts::ARCH {
        "x86_64" => "x64",
        "aarch64" => "arm64",
        _ => return Err("the Windows control requires native x64 or arm64".into()),
    };
    if machine["platform"].as_str() != Some("win32") || machine["arch"].as_str() != Some(arch) {
        return Err(format!("the installed Node runtime does not match the native QA runner: {machine}"));
    }
    Ok(machine)
}

fn measure(lang: &str, me: &Path, setup: &Setup, package: &Package, out: &Path, bound: Duration) -> (bool, Value) {
    let mut cmd = runner(lang, me, &setup.root, "K6", "omni");
    cmd.envs(setup.to_env())
        .env("HUGR_OMNI_SUPERVISOR", &package.supervisor)
        .env("HUGR_OMNI_ADDON", &package.addon);
    let prefix = format!("{}-", setup.run);
    let log = out.join(format!("{lang}.stderr.log"));
    let command = json!({
        "program": cmd.get_program().to_string_lossy(),
        "args": cmd.get_args().map(|arg| arg.to_string_lossy()).collect::<Vec<_>>(),
        "cwd": cmd.get_current_dir()
    });
    let inv = match invoke(lang, "K6", "omni", &mut cmd, &log, (bound, &prefix)) {
        Ok(inv) => inv,
        Err(error) => return (false, json!({ "lang": lang, "command": command, "stderr": log, "error": error })),
    };
    let k6 = outcome(&inv);
    let pass = k6.is_ok();
    let final_k1_records: Vec<Value> = inv
        .records
        .iter()
        .filter(|r| r.kind != "end")
        .map(|r| {
            json!({
                "task": r.name,
                "orphans": r.orphans,
                "incomplete": r.incomplete,
                "unobserved": r.unobserved,
            })
        })
        .collect();
    (
        pass,
        json!({
            "lang": lang,
            "command": command,
            "stderr": log,
            "seconds": inv.seconds,
            "k6": k6,
            "records": inv.records,
            "originalK1": {
                "records": final_k1_records,
                "finalLeftovers": inv.leftovers,
                "leftRunning": inv.left_running,
            },
        }),
    )
}

fn outcome(inv: &Invocation) -> Result<Value, String> {
    match &inv.ended {
        report::Ended::Ok => (),
        report::Ended::Error(error)
        | report::Ended::Crash(error)
        | report::Ended::Hung(error)
        | report::Ended::NotRun(error) => return Err(error.clone()),
    }
    let [soak, end] = inv.records.as_slice() else {
        return Err("expected one original K6 record followed by an end record".into());
    };
    if soak.kind != "k6" || soak.workload != "K6" || soak.name != "soak" || soak.arm != "omni"
        || end.kind != "end" || soak.samples != Some(SOAK)
    {
        return Err("the K6 runner did not report its original task count and completion".into());
    }
    if soak.hung || soak.lost != 0 || soak.fail.is_some() || soak.skip.is_some() {
        return Err("the K6 runner reported lost output, a hang, a task failure, or a skip".into());
    }
    let (
        Some(HostUsage { host: host_before, supervisor: Some(supervisor_before) }),
        Some(HostUsage { host: host_after, supervisor: Some(supervisor_after) }),
    ) = (soak.before, soak.after) else {
        return Err("K6 did not observe both the host and supervisor before and after".into());
    };
    let delta = |before: u64, after: u64| i64::try_from(after).unwrap_or(i64::MAX) - i64::try_from(before).unwrap_or(0);
    let host = delta(host_before.fds, host_after.fds);
    let supervisor = delta(supervisor_before.fds, supervisor_after.fds);
    let rss = delta(host_before.rss_kb, host_after.rss_kb);
    if host > 0 || supervisor > 0 || rss > HOST_RSS_CAP_KB {
        return Err(format!(
            "K6 exceeded limits: host handles {host:+}, supervisor handles {supervisor:+}, host RSS {rss:+} KiB"
        ));
    }
    Ok(json!({ "hostHandleDelta": host, "supervisorHandleDelta": supervisor, "hostRssDeltaKiB": rss }))
}
