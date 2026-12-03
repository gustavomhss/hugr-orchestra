//! Sequential Windows fixture spawns for the scratch PID phase trace.

#[cfg(not(windows))]
fn main() -> std::process::ExitCode {
    eprintln!("the diagnostic requires a native Windows runner");
    std::process::ExitCode::FAILURE
}

#[cfg(windows)]
#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    use std::path::PathBuf;
    use std::time::{Duration, Instant};

    let fixture = PathBuf::from(std::env::args_os().nth(1).ok_or("expected the fixture executable path")?);
    let trace = PathBuf::from(std::env::var_os("HUGR_OMNI_WIN_PID_TRACE").ok_or("expected a trace directory")?);
    if std::env::var("GITHUB_ACTIONS").as_deref() != Ok("true")
        || !fixture.is_absolute()
        || !trace.is_absolute()
        || !trace.is_dir()
    {
        return Err("requires GitHub Actions, an absolute fixture path, and an existing absolute trace directory".into());
    }
    let supervisor = PathBuf::from(std::env::var_os("HUGR_OMNI_SUPERVISOR").ok_or("expected an explicit supervisor")?);
    if !supervisor.is_absolute() || !supervisor.is_file() {
        return Err("expected an absolute path to the instrumented supervisor".into());
    }
    let mut samples = Vec::with_capacity(48);
    for index in 1..=49 {
        let start = Instant::now();
        let child = hugr_omni::Command::new(&fixture).arg("exit=0").spawn()?;
        let nanos = start.elapsed().as_nanos();
        let status = tokio::time::timeout(Duration::from_secs(5), child.wait()).await??;
        if !status.success() {
            return Err(format!("fixture {} did not exit successfully", child.pid()).into());
        }
        // The 49th spawn drains the earlier host marks before proceeding.
        if index <= 48 {
            samples.push((index, child.pid(), nanos));
        }
    }
    let marks = std::fs::read_to_string(trace.join(format!("host-{}.tsv", std::process::id())))?;
    let ready = marks
        .lines()
        .map(|line| line.split('\t').collect::<Vec<_>>())
        .filter(|columns| columns.get(1) == Some(&"host_ready"))
        .map(|columns| -> Result<u32, Box<dyn std::error::Error>> {
            Ok(columns.get(4).ok_or("missing child PID")?.parse()?)
        })
        .collect::<Result<Vec<_>, Box<dyn std::error::Error>>>()?;
    if !ready.iter().copied().eq(samples.iter().map(|&(_, pid, _)| pid)) {
        return Err("host trace did not observe every timed fixture PID in order".into());
    }
    println!("index\tpid\tnanos");
    for (index, pid, nanos) in samples {
        println!("{index}\t{pid}\t{nanos}");
    }
    Ok(())
}
