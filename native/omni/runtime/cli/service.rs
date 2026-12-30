//! Keep the owner alive while the operator inspects a foreground service.
use super::managed::{directory, explain, slots};
use super::{Reply, set, value, write};
use fabric_runtime::owner::Managed;
use fabric_runtime::services::{Definition, Delivery, Plan, Port, Probe, Service, ServiceState};
use hugr_fabric::Stream;
use std::ffi::OsString;
use std::io::{self, BufRead};
use std::path::PathBuf;
use std::process::ExitCode;
use std::time::{Duration, Instant};
use tokio::sync::mpsc;

pub(super) async fn up(args: &[OsString]) -> Reply {
    let (first, mut args) = args.split_first().ok_or("up requires a service name")?;
    let name = value(first)?;
    let (mut origin, mut session, mut readiness, mut timeout) = (None, None, None, None);
    while let Some((flag, rest)) = args.split_first() {
        if flag == "--" {
            args = rest;
            break;
        }
        let flag = value(flag)?;
        let (arg, rest) = rest.split_first().ok_or_else(|| format!("missing value for {flag}"))?;
        match flag.as_str() {
            "--session" => set(&mut session, value(arg)?, &flag)?,
            "--origin" if !arg.is_empty() => set(&mut origin, PathBuf::from(arg), &flag)?,
            "--ready" => set(&mut readiness, value(arg)?, &flag)?,
            "--timeout-ms" => {
                let ms = value(arg)?
                    .parse::<u64>()
                    .ok()
                    .filter(|n| *n > 0)
                    .ok_or("expected a positive timeout")?;
                set(&mut timeout, Duration::from_millis(ms), &flag)?;
            }
            _ => return Err(format!("unexpected option {flag}. Use -- before the program")),
        }
        args = rest;
    }
    let (program, rest) = args.split_first().ok_or("up requires -- PROGRAM [ARG ...]")?;
    let argv = rest
        .iter()
        .map(|s| s.to_str().map(str::to_owned))
        .collect::<Option<Vec<_>>>()
        .ok_or("service arguments require UTF-8")?;
    let mut definition = Definition::new(name.clone(), value(program)?, argv);
    if let Some(path) = readiness {
        definition.port = Some(Port {
            number: 0,
            delivery: Delivery::Env("PORT".into()),
            http: true,
        });
        definition.readiness = Some(Probe::Http { path, status: 200 });
    }
    let plan = Plan::new(vec![definition]).map_err(|e| format!("invalid definition · {e:?}"))?;
    let session = session
        .or_else(|| std::env::var("HUGR_FABRIC_SESSION").ok())
        .ok_or("select a session with --session ID")?;
    let key = super::workspace::id('u')?;
    let deadline = Instant::now()
        .checked_add(timeout.unwrap_or(Duration::from_secs(30)))
        .ok_or("timeout too large")?;
    let host = Managed::reopen(directory(origin)?, "local".into(), slots()?)
        .await
        .map_err(explain)?;
    write(
        io::stderr(),
        format!("fabric: request {key} · waiting for {name}\n").as_bytes(),
    )?;
    let result = match host.owner().up(&key, &session, plan, deadline).await {
        Ok(_) => observe(&host, &session, &name).await,
        Err(e) => Err(format!("{name} · unable to confirm startup · {e:?}")),
    };
    let closed = host.close().await;
    let code = result?;
    closed.map_err(explain)?;
    Ok(code)
}

fn actions() -> Result<mpsc::Receiver<String>, String> {
    let (sender, reader) = mpsc::channel(8);
    // A console read cannot be cancelled on all three systems. Keep it off Tokio's
    // blocking pool so an unexpected service exit also ends this short-lived CLI.
    std::thread::Builder::new()
        .name("fabric-operator".into())
        .spawn(move || {
            for line in io::stdin().lock().lines() {
                let Ok(text) = line else { break };
                if sender.blocking_send(text).is_err() {
                    break;
                }
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(reader)
}

async fn observe(host: &Managed, session: &str, name: &str) -> Reply {
    let mut changes = host
        .owner()
        .observe_service(session, name)
        .await
        .map_err(explain)?
        .ok_or("service is no longer available")?;
    let mut input = actions()?;
    loop {
        let state = changes.borrow_and_update().clone();
        show(&state)?;
        match state.state {
            ServiceState::Stopped => return Ok(ExitCode::SUCCESS),
            ServiceState::Failed | ServiceState::Unknown => return Ok(ExitCode::FAILURE),
            _ => {}
        }
        tokio::select! {
            event = changes.changed() => event.map_err(|_|"service observation ended")?,
            Some(command) = input.recv() => match command.trim() {
                "status" => {},
                "logs" => logs(host, &state).await?,
                "stop" => {
                    if !host.owner().stop_service_attempt(session,name,state.attempt).await.map_err(explain)? {
                        write(io::stderr(), b"attempt changed; inspect status before stopping\n")?;
                    }
                }
                _ => write(io::stderr(), b"enter logs, status or stop\n")?,
            }
        }
    }
}

fn show(item: &Service) -> Result<(), String> {
    let state = match item.state {
        ServiceState::Running => "running · readiness unknown".into(),
        ServiceState::Ready => "ready".into(),
        other => format!("{other:?}").to_ascii_lowercase(),
    };
    let address = item.address.as_ref().map(|v| format!(" · {v}")).unwrap_or_default();
    let http = item.http_status.map(|v| format!(" · HTTP {v}")).unwrap_or_default();
    write(
        io::stdout(),
        format!("{} · {state}{address}{http} · attempt {}\n", item.name, item.attempt).as_bytes(),
    )
}

async fn logs(host: &Managed, item: &Service) -> Result<(), String> {
    let Some(key) = &item.key else {
        return write(io::stderr(), b"no attempt yet\n");
    };
    let Some(streams) = host.streams(key, 0).await.map_err(explain)? else {
        return write(io::stderr(), b"output unavailable\n");
    };
    for stream in [Stream::Stdout, Stream::Stderr] {
        let view = streams.capture(stream);
        if view.dropped > 0 {
            write(
                io::stderr(),
                format!("fabric: {stream:?} · {} bytes missing\n", view.dropped).as_bytes(),
            )?;
        }
        write(io::stderr(), &view.data)?;
    }
    Ok(())
}
