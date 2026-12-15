//! One-arm diagnostic. No Omni call, release verdict, injected delay or qualification output.
use serde::Deserialize;
use serde_json::json;
use std::io::{Write, stdout};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::Instant;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;

#[derive(Deserialize)]
struct Task {
    program: PathBuf,
    args: Vec<String>,
    cwd: PathBuf,
}

#[derive(Deserialize)]
struct Reference {
    code: i32,
    stdout: Vec<u8>,
    stderr: Vec<u8>,
}

#[derive(Deserialize)]
struct Config {
    commands: [Task; 10],
    expected: [Reference; 10],
    version: Reference,
}

async fn observe(config: &Config, width: usize, version: bool) -> Result<serde_json::Value> {
    let mut data = Vec::with_capacity(10);
    let start = Instant::now();
    for first in (0..10).step_by(width) {
        let mut tasks = Vec::with_capacity(width);
        for index in first..first + width {
            let task = &config.commands[index];
            let mut command = Command::new(&task.program);
            if version {
                command.arg("--version");
            } else {
                command.args(&task.args);
            }
            command.current_dir(&task.cwd)
                .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
            let begin = start.elapsed().as_nanos();
            let child = command.spawn()?;
            let pid = child.id();
            let spawned = start.elapsed().as_nanos();
            tasks.push(tokio::task::spawn_blocking(move || {
                let worker = start.elapsed().as_nanos();
                let result = child.wait_with_output();
                (index, pid, begin, spawned, worker, start.elapsed().as_nanos(), result)
            }));
        }
        for task in tasks {
            data.push(task.await?);
        }
    }
    let elapsed = start.elapsed().as_nanos();
    let mut events = Vec::new();
    for (index, pid, begin, spawned, worker, done, out) in data {
        let expect = if version { &config.version } else { &config.expected[index] };
        let output = out?;
        if pid == 0 || output.status.code() != Some(expect.code) || output.stdout != expect.stdout
            || output.stderr != expect.stderr {
            return Err(format!("parity failed at {index}").into());
        }
        events.push(json!([begin,spawned,worker,done]));
    }
    Ok(json!({"width":width,"version":version,"events":events,"elapsed":elapsed}))
}

fn main() -> Result<()> {
    let input: Config = serde_json::from_reader(std::io::stdin().lock())?;
    if std::env::consts::ARCH != "aarch64" || input.commands.iter().any(|t| !t.program.is_absolute()
        || !t.cwd.is_absolute() || t.program != input.commands[0].program) {
        return Err("expected native ARM64 and absolute Git paths".into());
    }
    let runtime = tokio::runtime::Builder::new_multi_thread().worker_threads(4).enable_all().build()?;
    let mut out = stdout().lock();
    // Balanced positions and preceding conditions. Preserve every observation.
    let orders = [[0,1,3,2],[1,2,0,3],[2,3,1,0],[3,0,2,1]];
    for round in 0..128 {
        for kind in orders[round % 4] {
            let (width,version) = [(10,false),(5,false),(1,false),(1,true)][kind];
            let value = runtime.block_on(observe(&input,width,version))?;
            writeln!(out,"{}",json!({"round":round,"sample":value}))?;
        }
    }
    out.flush()?;
    Ok(())
}
