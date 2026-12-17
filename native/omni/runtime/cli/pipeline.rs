//! A standalone :: separates stages. Every other word is passed directly to the Core.

use std::ffi::OsString;
use std::io::{self, Read, Write};
use std::process::ExitCode;
use std::time::Duration;

use super::managed::{directory, explain, slots};
use fabric_runtime::execution::pipeline::{Outcome, Pipeline, Report};
use fabric_runtime::owner::{Managed, RunOptions};
use hugr_fabric::Command;

use super::{Reply, write};

fn split(args: &[OsString]) -> Result<Vec<Vec<&OsString>>, String> {
    let mut stages = Vec::new();
    let mut stage = Vec::new();
    let mut words = args.iter();
    while let Some(word) = words.next() {
        if word == "--literal" {
            stage.push(words.next().ok_or("--literal needs one more argument")?);
        } else if word == "::" {
            if stage.is_empty() {
                return Err(format!("missing program in stage {}", stages.len() + 1));
            }
            stages.push(std::mem::take(&mut stage));
        } else {
            stage.push(word);
        }
    }
    if stage.is_empty() {
        return Err("missing program after ::".into());
    }
    stages.push(stage);
    Ok(stages)
}

fn forward(mut reader: io::PipeReader) -> io::Result<()> {
    let mut stdout = io::stdout().lock();
    let mut buf = [0; 32768];
    loop {
        match reader.read(&mut buf) {
            Ok(0) => return Ok(()),
            Ok(n) => {
                stdout.write_all(&buf[..n])?;
                stdout.flush()?;
            }
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        }
    }
}

pub(super) async fn run(args: &[OsString], timeout: Option<Duration>) -> Reply {
    let stages = split(args)?;
    let mut commands = Vec::with_capacity(stages.len());
    for stage in &stages {
        let mut command = Command::new(stage[0]);
        command.args(&stage[1..]).text(false);
        commands.push(command);
    }
    let mut pipeline = Pipeline::new(commands);
    pipeline.timeout = timeout;
    let (reader, writer) = io::pipe().map_err(|e| format!("opening stdout · {e}"))?;
    let cancel = pipeline.cancel.clone();
    let forwarding = tokio::task::spawn_blocking(move || forward(reader).inspect_err(|_| cancel.cancel()));
    let report = pipeline
        .run_streaming(writer)
        .await
        .map_err(|e| format!("invalid pipeline · {e:?}"))?;
    let forwarded = forwarding.await.map_err(|e| format!("stdout worker · {e}"))?;
    forwarded.map_err(|e| format!("writing stdout · {e}"))?;
    render(&report)
}

pub(super) async fn named(args: &[OsString], options: super::Options) -> Reply {
    let key = options.name.ok_or("managed pipeline requires --name KEY")?;
    let stages = split(args)?;
    let mut commands = Vec::with_capacity(stages.len());
    for stage in stages {
        let mut words = stage
            .into_iter()
            .map(|word| word.to_str().map(str::to_owned))
            .collect::<Option<Vec<_>>>()
            .ok_or("managed pipelines require UTF-8 arguments")?
            .into_iter();
        commands.push((words.next().ok_or("missing program")?, words.collect()));
    }
    let settings = RunOptions {
        session: options.session,
        timeout: options.timeout,
        interactive: options.interactive,
    };
    let host = Managed::open(directory(options.origin)?, "local".into(), slots()?)
        .await
        .map_err(explain)?;
    let result = host.pipe(&key, &commands, settings).await;
    let closed = host.close().await;
    let (receipt, report) = result.map_err(explain)?;
    closed.map_err(explain)?;
    let report = report.ok_or_else(|| format!("{key} · existing pipeline · {:?} · no new dispatch", receipt.status))?;
    if let Some(output) = &report.output {
        write(io::stdout(), &output.data)?;
        if !output.complete {
            write(
                io::stderr(),
                format!("fabric: incomplete output · {} bytes dropped\n", output.dropped).as_bytes(),
            )?;
        }
    }
    render(&report)
}

fn render(report: &Report) -> Reply {
    for (index, stage) in report.stages.iter().enumerate() {
        let label = format!("stage {}/{}", index + 1, report.stages.len());
        let mut err = io::stderr().lock();
        write(&mut err, &stage.diagnostic.data)?;
        if !stage.diagnostic.complete && stage.diagnostic.dropped > 0 {
            write(
                &mut err,
                format!(
                    "fabric: {label} · incomplete stderr · {} bytes dropped\n",
                    stage.diagnostic.dropped
                )
                .as_bytes(),
            )?;
        }
        let why = if let Some(failure) = stage.facts.start_failure.as_ref().or(stage.error.as_ref()) {
            Some(failure.message.to_string())
        } else if let Some(exit) = &stage.facts.root {
            (!exit.success()).then(|| {
                exit.code
                    .map_or_else(|| format!("{:?}", exit.reason), |n| format!("exit {n}"))
            })
        } else {
            Some(format!("{:?} · no confirmed exit", stage.facts.creation))
        };
        if let Some(reason) = why {
            write(&mut err, format!("fabric: {label} · {reason}\n").as_bytes())?;
        }
    }
    if !report.cleanup {
        return Err("tree cleanup unconfirmed".into());
    }
    if matches!(report.result, Outcome::Success) {
        return Ok(ExitCode::SUCCESS);
    }
    write(
        io::stderr(),
        format!("fabric: pipeline {:?}\n", report.result).as_bytes(),
    )?;
    Ok(ExitCode::FAILURE)
}
