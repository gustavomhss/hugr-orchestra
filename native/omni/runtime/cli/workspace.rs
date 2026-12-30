//! Manage durable identities through the same owner as named runs.
use std::ffi::OsString;
use std::io;
use std::path::PathBuf;
use std::process::ExitCode;

use fabric_runtime::admission::budget::Budget;
use fabric_runtime::owner::{Managed, Owner};

use super::managed::{directory, explain, slots};
use super::{Reply, set, value, write};

#[derive(Default)]
struct Args {
    origin: Option<PathBuf>,
    mission: Option<String>,
    concurrency: Option<u64>,
    protected: Option<u64>,
    words: Vec<String>,
}

fn parse(args: &[OsString]) -> Result<Args, String> {
    let mut out = Args::default();
    let mut words = args.iter();
    while let Some(word) = words.next() {
        let flag = value(word)?;
        if !flag.starts_with('-') {
            out.words.push(flag);
            continue;
        }
        let arg = words.next().ok_or_else(|| format!("missing value for {flag}"))?;
        let number = || {
            value(arg)?
                .parse::<u64>()
                .map_err(|_| format!("{flag} requires an integer"))
        };
        match flag.as_str() {
            "--origin" if !arg.is_empty() => set(&mut out.origin, PathBuf::from(arg), &flag)?,
            "--mission" => set(&mut out.mission, value(arg)?, &flag)?,
            "--concurrency" => set(&mut out.concurrency, number()?, &flag)?,
            "--reserve-interactive" => set(&mut out.protected, number()?, &flag)?,
            _ => return Err(format!("unexpected option {flag}")),
        }
    }
    Ok(out)
}

pub(super) fn id(prefix: char) -> Result<String, String> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).map_err(|_| "cannot generate an identity")?;
    Ok(format!("{prefix}-{:032x}", u128::from_be_bytes(bytes)))
}

fn show(line: String) -> Result<(), String> {
    write(io::stdout(), format!("{line}\n").as_bytes())
}

pub(super) async fn dispatch(action: &str, args: &[OsString]) -> Reply {
    let mut args = parse(args)?;
    let path = directory(args.origin.take())?;
    let words: Vec<_> = args.words.iter().map(String::as_str).collect();
    let new = matches!(words.as_slice(), ["new", _]);
    if args.mission.is_some() && !(action == "session" && new) {
        return Err("--mission requires session new".into());
    }
    if args.concurrency.is_some() || args.protected.is_some() {
        let slots = args.concurrency.unwrap_or(0);
        if action != "mission" || !new || slots == 0 || args.protected.unwrap_or(0) > slots {
            return Err("mission new requires positive concurrency covering the interactive reserve".into());
        }
    }
    let host = if new && action != "resources" {
        Managed::open(path, "local".into(), slots()?).await
    } else {
        Managed::reopen(path, "local".into(), slots()?).await
    }
    .map_err(explain)?;
    let result = apply(host.owner(), action, &words, &args).await;
    let closed = host.close().await;
    result?;
    closed.map_err(explain)?;
    Ok(ExitCode::SUCCESS)
}

async fn apply(owner: &Owner, action: &str, words: &[&str], args: &Args) -> Result<(), String> {
    match (action, words) {
        ("mission", ["new", name]) => {
            let key = id('m')?;
            let mission = if let Some(slots) = args.concurrency {
                let budget = Budget {
                    reserved_interactive: args.protected.unwrap_or(0),
                    ..Budget::slots(slots)
                };
                owner.create_mission_with_budget(key, (*name).into(), budget).await
            } else {
                owner.create_mission(key, (*name).into()).await
            }
            .map_err(explain)?;
            show(mission.id)
        }
        ("mission", ["cancel", key]) => {
            let count = owner.cancel_mission(key).await.map_err(explain)?;
            show(format!("{key} · cancellation requested for {count}"))
        }
        ("mission", ["complete", key]) => {
            owner.complete_mission(key).await.map_err(explain)?;
            show(format!("{key} · completed"))
        }
        ("mission", ["list"]) => {
            for item in owner.missions().await.map_err(explain)? {
                let state = if item.completed { "completed" } else { "open" };
                show(format!("{} · {} · {state}", item.id, item.name))?;
            }
            Ok(())
        }
        ("session", ["new", name]) => {
            let item = owner
                .create_session(id('s')?, (*name).into(), args.mission.clone())
                .await
                .map_err(explain)?;
            show(item.id)
        }
        ("session", ["list"]) => {
            for item in owner.sessions().await.map_err(explain)? {
                let state = if item.open { "open" } else { "closed" };
                let mission = item.mission.as_deref().unwrap_or("independent");
                show(format!("{} · {} · {state} · {mission}", item.id, item.name))?;
            }
            Ok(())
        }
        ("session", ["close", key]) => {
            owner.close_session(key).await.map_err(explain)?;
            show(format!("{key} · closed"))
        }
        ("session", ["bind", key, _] | ["detach", key]) => {
            let item = owner.session(key).await.map_err(explain)?.ok_or("unknown session")?;
            let mission = words.get(2).map(|s| (*s).to_owned());
            let item = owner
                .bind_session(item.id, item.version, mission)
                .await
                .map_err(explain)?;
            show(format!("{key} · {}", item.mission.as_deref().unwrap_or("independent")))
        }
        ("resources", []) => {
            for b in owner.resources().await.map_err(explain)? {
                show(format!(
                    "{} · {}/{} in use · {} available · {} reserved for interactive work",
                    b.scope, b.used, b.budget.slots, b.available, b.protected_free
                ))?;
            }
            Ok(())
        }
        _ => Err(super::USAGE.into()),
    }
}
