//! QA-C prompt observation over the same reader as the command output.

use std::path::PathBuf;
use std::time::{Duration, Instant};

use super::Proc;

impl Proc {
    pub(in crate::rust) fn trace_node_prompt(&mut self, path: PathBuf) -> Result<(), String> {
        match self {
            Self::Omni(proc) => proc.terminal.as_deref_mut(),
            Self::Std(_) => None,
        }
        .ok_or("the Node REPL trace requires a terminal")?
        .trace_node_prompt(path);
        Ok(())
    }

    pub(in crate::rust) fn trace_repl_phase(&mut self, phase: &'static str) {
        if let Self::Omni(proc) = self
            && let Some(terminal) = proc.terminal.as_deref_mut()
        {
            terminal.trace_repl_phase(phase);
        }
    }

    pub(in crate::rust) fn track_node_prompt(&mut self) -> Result<(), String> {
        match self {
            Self::Omni(proc) => proc.terminal.as_deref_mut(),
            Self::Std(_) => None,
        }
        .ok_or("rendered Node prompts require a terminal")?
        .track_node_prompt();
        Ok(())
    }

    pub(in crate::rust) fn prompt_checkpoint(&self) -> Option<u64> {
        match self {
            Self::Omni(proc) => proc.terminal.as_deref()?.prompt_checkpoint(),
            Self::Std(_) => None,
        }
    }

    pub(in crate::rust) async fn expect_prompt(
        &mut self,
        needle: &str,
        after: Option<u64>,
        within: Duration,
    ) -> Result<(), String> {
        let Some(after) = after else {
            return self.expect(needle, within).await;
        };
        let Self::Omni(proc) = self else {
            return Err("rendered Node prompts require a terminal".into());
        };
        let until = Instant::now() + within;
        loop {
            let terminal = proc
                .terminal
                .as_deref()
                .ok_or("rendered Node prompts require a terminal")?;
            if terminal.node_prompt(after)? {
                return Ok(());
            }
            match proc.more(until).await {
                Ok(true) => {}
                Ok(false) => {
                    return Err(format!(
                        "output ended before the rendered Node prompt: {:?}",
                        proc.seen.tail()
                    ));
                }
                Err(error) => {
                    return Err(format!(
                        "{error} waiting for the rendered Node prompt: {:?}",
                        proc.seen.tail()
                    ));
                }
            }
        }
    }
}
