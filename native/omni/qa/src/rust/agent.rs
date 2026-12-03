//! QA-E: an agent's loop of real commands (git, grep, build, test, install) with cancellations at arbitrary moments
//! (`qa/workloads/agent.json`).

use std::path::PathBuf;
use std::time::Duration;

use serde::Deserialize;

use super::arm::{self, Arm, How};
use super::{Outcome, Runner, Task};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Loop {
    concurrency: usize,
    timeout_ms: u64,
    cancel_every: u64,
    cancel_within_ms: u64,
    commands: Vec<Command>,
}

#[derive(Debug, Clone, Deserialize)]
struct Command {
    name: String,
    cwd: String,
    program: String,
    args: Vec<String>,
}

const SLACK: Duration = Duration::from_secs(10);

pub async fn agent_loop(runner: &mut Runner) -> Result<(), String> {
    let total = u64::from(runner.setup.mode.commands());
    run_commands(runner, total).await
}

pub async fn oracle_trace(runner: &mut Runner) -> Result<(), String> {
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true")
        || std::env::var("HUGR_QA_WIN_ORACLE_TRACE").as_deref() != Ok("1")
    {
        return Err("the Windows oracle diagnostic requires a GitHub Actions runner with tracing enabled".into());
    }
    if std::env::var("HUGR_QA_WIN_CONSOLE_PIN").as_deref() == Ok("1") {
        let within = Duration::from_secs(45);
        tokio::time::timeout(within, pin_console(runner))
            .await
            .map_err(|_| "the supervisor console handshake timed out".to_owned())??;
    }
    run_commands(runner, 2).await
}

async fn pin_console(runner: &mut Runner) -> Result<(), String> {
    let ctx = runner.ctx();
    let mut spec = ctx.fixture(&["ready", "read-line", "exit=0"]);
    spec.stdin_pipe = true;
    let mut proc = arm::spawn(runner.arm, spec, &ctx)?;
    let probe = ctx.probe();
    let [fixture] = probe.roots.as_slice() else {
        return Err("the console handshake did not record exactly one fixture identity".into());
    };
    let within = Duration::from_secs(5);
    proc.expect("READY\n", within).await?;
    runner.oracle.pin_console(*fixture).await?;
    proc.write("release\n").await?;
    if proc.wait(within).await? != Some(0) {
        return Err("the console handshake fixture did not exit successfully".into());
    }
    Ok(())
}

async fn run_commands(runner: &mut Runner, total: u64) -> Result<(), String> {
    let path = runner.setup.root.join("qa/workloads/agent.json");
    let text = std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    let plan: Loop = serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))?;
    let timeout = Duration::from_millis(plan.timeout_ms);
    let indexes: Vec<u64> = (0..total).collect();
    for chunk in indexes.chunks(plan.concurrency.max(1)) {
        let mut tasks = Vec::new();
        let mut scratch = Vec::new();
        for &i in chunk {
            let Some(cmd) = usize::try_from(i)
                .ok()
                .and_then(|i| plan.commands.get(i % plan.commands.len()))
            else {
                return Err("agent.json lists no commands".into());
            };
            let ctx = runner.ctx();
            let args: Vec<&str> = cmd.args.iter().map(String::as_str).collect();
            let mut spec = ctx.spec(&cmd.program, &args);
            spec.cwd = Some(if cmd.cwd == "@tmp" {
                let dir = empty_project(&ctx.tag)?;
                scratch.push(dir.clone());
                dir
            } else {
                runner.setup.cache.join(&cmd.cwd)
            });
            spec.timeout = Some(timeout);
            let cancelled = i % plan.cancel_every == plan.cancel_every - 1;
            if cancelled {
                spec.cancel_after = Some(Duration::from_millis(spread(i) % plan.cancel_within_ms));
            }
            let arm = runner.arm;
            let body = Box::pin({
                let ctx = ctx.clone();
                async move {
                    let ran = arm::run(arm, spec, &ctx).await?;
                    match (cancelled, arm) {
                        (false, _) if !ran.ok() => Err(format!(
                            "{:?} {:?}: {}",
                            ran.how,
                            ran.code,
                            super::suites::tail(&ran.text())
                        )),
                        (true, Arm::Omni) if !(ran.ok() || ran.how == How::Aborted) => {
                            Err(format!("cancelled, it ended as {:?} {:?}", ran.how, ran.code))
                        }
                        _ => Ok(Outcome::default()),
                    }
                }
            });
            let name = format!("{}{}", cmd.name, if cancelled { "-cancelled" } else { "" });
            tasks.push(Task {
                name,
                ctx,
                bound: timeout + SLACK,
                body,
            });
        }
        runner.batch("QA-E", tasks).await?;
        for dir in scratch {
            let _ = std::fs::remove_dir_all(dir);
        }
    }
    Ok(())
}

/// A fixed spread of `i`, the same in every runner: `(i * 2654435761) mod 2^32`.
pub fn spread(i: u64) -> u64 {
    i.wrapping_mul(2_654_435_761) % (1 << 32)
}

/// A fresh directory holding an empty npm project.
fn empty_project(tag: &str) -> Result<PathBuf, String> {
    let dir = std::env::temp_dir().join(format!("omni-qa-{tag}"));
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    std::fs::write(dir.join("package.json"), "{}\n").map_err(|e| format!("{}: {e}", dir.display()))?;
    Ok(dir)
}
