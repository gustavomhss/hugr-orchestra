//! Nonqualifying Windows ARM64 QA context experiment using the ordinary schedule, controls and driver.

use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};

use serde_json::{Value, json};

use crate::oracle::Watch;
use crate::setup::SOAK;

const FIXTURE: &str = "HUGR_QA_DIAG_FIXTURE";

pub(super) struct Context {
    pub(super) output: PathBuf,
    pub(super) fixture: PathBuf,
    prefix: bool,
}

pub(super) fn main(args: &[String]) -> ExitCode {
    match run(args) {
        Ok(0) => ExitCode::SUCCESS,
        Ok(status) => ExitCode::from(status),
        Err(error) => {
            eprintln!("ARM64 QA context: {error}");
            ExitCode::from(2)
        }
    }
}

fn run(args: &[String]) -> Result<u8, String> {
    let [mode, output] = args else {
        return Err("expected <full|negative-prefix> <fresh absolute output directory>".into());
    };
    let prefix = match mode.as_str() {
        "full" => false,
        "negative-prefix" => true,
        _ => return Err("expected full or negative-prefix".into()),
    };
    let output = PathBuf::from(output);
    if !cfg!(all(windows, target_arch = "aarch64"))
        || std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true")
        || std::env::var("RUNNER_ARCH").as_deref() != Ok("ARM64")
        || !output.is_absolute()
    {
        return Err("the control requires hosted native Windows ARM64 and an absolute output directory".into());
    }
    let fixture = exact_input(FIXTURE)?;
    let supervisor = exact_input("HUGR_QA_SUPERVISOR")?;
    let addon = exact_input("HUGR_QA_ADDON")?;
    std::fs::create_dir(&output).map_err(|error| format!("{}: {error}", output.display()))?;
    let context = Context { output, fixture, prefix };
    let mut ordinary = vec![if prefix { "--quick" } else { "--full" }, "--no-k4", "--lang", "rust,ts"];
    if prefix {
        ordinary.push("--inject-orphan");
    }
    let arguments = ordinary.iter().map(|arg| (*arg).to_owned()).collect::<Vec<_>>();
    let result = super::plan(&arguments, Some(&context));
    let observation = context.observation();
    let original_exit = match &result {
        Ok(true) => 0,
        Ok(false) => 1,
        Err(_) => 2,
    };
    let status = if observation["traceCollected"] == true && observation["invocationsComplete"] == true {
        original_exit
    } else {
        2
    };
    let receipt = json!({
        "qualifying": false,
        "mode": mode,
        "originalArguments": ordinary,
        "originalExit": original_exit,
        "diagnosticExit": status,
        "error": result.as_ref().err(),
        "originalReport": context.output.join("report.json"),
        "fixture": context.fixture,
        "supervisor": supervisor,
        "addon": addon,
        "observation": observation,
    });
    std::fs::write(context.output.join("receipt.json"), format!("{receipt:#}\n")).map_err(|error| error.to_string())?;
    println!("OMNI_ARM64_QA_CONTEXT={receipt}");
    Ok(status)
}

fn exact_input(key: &str) -> Result<PathBuf, String> {
    let path = std::env::var_os(key)
        .map(PathBuf::from)
        .ok_or_else(|| format!("missing {key}"))?;
    if !path.is_absolute() || !path.is_file() {
        return Err(format!("{key} must name an existing absolute file"));
    }
    Ok(path)
}

fn read_json(path: &Path) -> Value {
    std::fs::read(path)
        .ok()
        .and_then(|raw| serde_json::from_slice(&raw).ok())
        .unwrap_or_default()
}

impl Context {
    pub(super) fn is_prefix(&self) -> bool {
        self.prefix
    }

    pub(super) fn configure(&self, cmd: &mut Command, lang: &str, workload: &str, arm: &str) {
        cmd.env_remove(FIXTURE);
        match (self.prefix, lang, workload, arm) {
            (true, "rust", "QA-C", "omni") => {
                cmd.arg(self.output.join("node-repl-io.json"));
            }
            (false, "ts", "K6", "omni") => {
                cmd.env(Watch::SOAK_TRACE, "1");
            }
            _ => {}
        }
    }

    fn observation(&self) -> Value {
        let report = read_json(&self.output.join("report.json"));
        let (lang, workload, expected) = if self.prefix { ("rust", "QA-C", 5) } else { ("ts", "K6", 20) };
        let invocations = report["invocations"].as_array().map_or(&[][..], Vec::as_slice);
        let invocation = invocations
            .iter()
            .find(|entry| entry["lang"] == lang && entry["workload"] == workload && entry["arm"] == "omni");
        let evidence = self.output.join(if self.prefix {
            "node-repl-io.json"
        } else {
            "logs/ts-K6-omni.ownership.json"
        });
        let trace = read_json(&evidence);
        let records = invocation
            .and_then(|inv| inv["records"].as_array())
            .map_or(&[][..], Vec::as_slice);
        let focus = records.iter().find(|r| {
            if self.prefix {
                r["kind"] == "task" && r["name"] == "node-repl"
            } else {
                r["kind"] == "k6" && r["samples"] == SOAK
            }
        });
        let traced = focus.is_some_and(|r| {
            if self.prefix {
                trace["truncated"] == false && trace["events"].as_array().is_some_and(|events| !events.is_empty())
            } else {
                trace["incompleteTotal"].as_u64().is_some()
                    && trace["incompleteTotal"].as_u64() == r["incomplete"].as_u64()
            }
        });
        let complete = invocations.len() == expected && report["oracle_control"]["ok"] == true
            && invocations.iter().all(|inv| {
                inv["records"].as_array().and_then(|records| records.last()).is_some_and(|r| r["kind"] == "end")
            });
        json!({
            "originalVerdict": report["verdict"],
            "invocationsRecorded": invocations.len(),
            "invocationsExpected": expected,
            "invocationsComplete": complete,
            "traceCollected": traced,
            "trace": evidence,
            "focusRecord": focus,
        })
    }
}
