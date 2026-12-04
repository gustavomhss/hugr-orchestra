//! QA-C: shells and REPLs in a terminal (`qa/workloads/shells.json`): a command, Ctrl-C on a long one, `exit`.
//! omni only: the stdlib has no terminal.

use std::collections::BTreeMap;
use std::path::Path;
use std::time::{Duration, Instant};

use serde::Deserialize;

use super::arm::{self, Arm};
use super::{Outcome, Runner, Task};

#[derive(Debug, Clone, Deserialize)]
pub struct Shell {
    pub name: String,
    pub os: Vec<String>,
    pub program: String,
    pub args: Vec<String>,
    pub env: BTreeMap<String, String>,
    pub prompt: String,
    pub say: String,
    pub said: String,
    pub long: String,
    pub longing: String,
    pub interrupted: Option<String>,
    pub exit: String,
}

#[derive(Deserialize)]
struct Shells {
    shells: Vec<Shell>,
}

const STEP: Duration = Duration::from_secs(20);
const GRACE: Duration = Duration::from_secs(1);

pub fn load(root: &std::path::Path) -> Result<Vec<Shell>, String> {
    let path = root.join("qa/workloads/shells.json");
    let text = std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    let all: Shells = serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))?;
    let os = crate::os_name();
    Ok(all
        .shells
        .into_iter()
        .filter(|s| s.os.iter().any(|o| o == os))
        .collect())
}

pub async fn shells(runner: &mut Runner, trace: Option<&Path>) -> Result<(), String> {
    if runner.arm != Arm::Omni {
        return Err("QA-C has no std arm: the stdlib has no terminal".into());
    }
    for shell in load(&runner.setup.root)? {
        let ctx = runner.ctx();
        let name = shell.name.clone();
        let trace = trace.map(Path::to_path_buf);
        let body = Box::pin({
            let ctx = ctx.clone();
            async move {
                let args: Vec<&str> = shell.args.iter().map(String::as_str).collect();
                let mut spec = ctx.spec(&shell.program, &args);
                spec.env.extend(shell.env.clone());
                let Some(mut sh) = arm::spawn_pty(spec, &ctx)? else {
                    return Ok(Outcome {
                        skip: Some(format!("{} is not installed", shell.program)),
                        ..Outcome::default()
                    });
                };
                if cfg!(windows) && shell.name == "node-repl" {
                    sh.track_node_prompt()?;
                    if let Some(path) = trace {
                        sh.trace_node_prompt(path)?;
                    }
                }
                let startup = sh.prompt_checkpoint();
                sh.expect_prompt(&shell.prompt, startup, STEP).await?;
                let after_say = sh.prompt_checkpoint();
                sh.write(&shell.say).await?;
                sh.expect(&shell.said, STEP).await?;
                sh.expect_prompt(&shell.prompt, after_say, STEP).await?;
                let fixture = ctx.setup.fixture.to_string_lossy();
                sh.write(&shell.long.replace("${FIXTURE}", &fixture)).await?;
                sh.expect(&shell.longing, STEP).await?;
                let after_interrupt = sh.prompt_checkpoint();
                sh.trace_repl_phase("before-ctrl-c");
                sh.write("\u{3}").await?;
                let interrupt_deadline = Instant::now() + STEP;
                let remaining = || interrupt_deadline.saturating_duration_since(Instant::now());
                let restarted = async {
                    if let Some(marker) = &shell.interrupted {
                        sh.expect(marker, remaining()).await?;
                    }
                    sh.expect_prompt(&shell.prompt, after_interrupt, remaining()).await
                };
                let restarted = restarted.await;
                sh.trace_repl_phase(if restarted.is_ok() { "prompt-returned" } else { "prompt-failed" });
                restarted.map_err(|e| format!("Ctrl-C: {e}"))?;
                sh.write(&shell.exit).await?;
                let code = sh.wait(STEP).await?;
                sh.stop(GRACE).await?;
                match code {
                    Some(0) => Ok(Outcome {
                        keep: Some(sh),
                        ..Outcome::default()
                    }),
                    code => Err(format!("{} exited {code:?}", shell.name)),
                }
            }
        });
        let bound = STEP * 8;
        runner.task("QA-C", Task { name, ctx, bound, body }).await?;
    }
    Ok(())
}
