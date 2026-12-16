//! Mirror contracts/parse.mts. JSON objects keep the last value of a repeated key.
use super::{Artifact, Detail, Error, Event, Execution, Outcome, Sample, Trace};
use Error::Invalid;
use serde_json::Value;

const MAX_SAFE: u64 = (1 << 53) - 1;

fn closed(v: &Value, keys: &[&str], at: &'static str) -> Result<(), Error> {
    let fields = v.as_object().ok_or(Invalid(at))?;
    if fields.keys().any(|k| !keys.contains(&k.as_str())) {
        return Err(Invalid(at));
    }
    Ok(())
}

fn count(v: &Value, field: &'static str) -> Result<u64, Error> {
    // JSON.parse uses binary64 even for integer-looking tokens.
    let n = v.as_f64().ok_or(Invalid(field))?;
    if n < 0.0 || n > MAX_SAFE as f64 || n.fract() != 0.0 {
        return Err(Invalid(field));
    }
    Ok(n as u64)
}

fn id(v: &Value, field: &'static str) -> Result<String, Error> {
    let s = v.as_str().ok_or(Invalid(field))?;
    if s.len() > 128
        || !s.as_bytes().first().is_some_and(u8::is_ascii_alphanumeric)
        || !s.bytes().all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))
    {
        return Err(Invalid(field));
    }
    Ok(s.to_owned())
}

fn choice(v: &Value, field: &'static str, allowed: &[&str]) -> Result<String, Error> {
    v.as_str()
        .filter(|s| allowed.contains(s))
        .map(str::to_owned)
        .ok_or(Invalid(field))
}

fn execution(v: &Value) -> Result<Execution, Error> {
    closed(v, &["version", "id", "session", "target"], "execution")?;
    if count(&v["version"], "version")? != 1 {
        return Err(Invalid("version"));
    }
    let s = &v["session"];
    closed(s, &["id", "name", "owner"], "session")?;
    let name = s["name"].as_str().ok_or(Invalid("session.name"))?;
    // ECMAScript trim includes BOM and excludes NEXT LINE.
    if name.encode_utf16().count() > 128
        || name.bytes().any(|b| b < 32 || b == 127)
        || name
            .chars()
            .all(|c| c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}'))
    {
        return Err(Invalid("session.name"));
    }
    let t = &v["target"];
    closed(t, &["id", "os", "arch", "capabilities"], "target")?;
    let caps = &t["capabilities"];
    closed(caps, &["sessions", "memory", "cpu"], "capabilities")?;
    let metrics = &["observe", "enforce", "unsupported", "unknown"];
    Ok(Execution {
        id: id(&v["id"], "execution.id")?,
        session: id(&s["id"], "session.id")?,
        name: name.to_owned(),
        owner: choice(&s["owner"], "session.owner", &["host", "service"])?,
        target: id(&t["id"], "target.id")?,
        arch: id(&t["arch"], "target.arch")?,
        os: choice(&t["os"], "target.os", &["linux", "macos", "windows"])?,
        sessions: choice(
            &caps["sessions"],
            "capabilities.sessions",
            &["host", "persistent", "unsupported", "unknown"],
        )?,
        memory: choice(&caps["memory"], "capabilities.memory", metrics)?,
        cpu: choice(&caps["cpu"], "capabilities.cpu", metrics)?,
    })
}

fn outcome(v: &Value) -> Result<Outcome, Error> {
    closed(v, &["reason", "exitCode", "signal"], "outcome")?;
    let reason = choice(
        &v["reason"],
        "reason",
        &["exit", "signal", "killed", "timeout", "aborted", "memory_exceeded"],
    )?;
    let exit = v.get("exitCode").ok_or(Invalid("exitCode"))?;
    let signal = v.get("signal").ok_or(Invalid("signal"))?;
    match (exit, signal) {
        (Value::Null, Value::String(s))
            if reason != "exit"
                && s.strip_prefix("SIG").is_some_and(|tail| {
                    !tail.is_empty() && tail.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
                }) =>
        {
            Ok(Outcome {
                reason,
                code: None,
                signal: Some(s.clone()),
            })
        }
        (n, Value::Null) if reason != "signal" => {
            let code = u32::try_from(count(n, "exitCode")?).map_err(|_| Invalid("exitCode"))?;
            Ok(Outcome {
                reason,
                code: Some(code),
                signal: None,
            })
        }
        _ => Err(Invalid("outcome")),
    }
}

fn sample(v: &Value) -> Result<Sample, Error> {
    closed(v, &["rssBytes", "cpuMs"], "resources")?;
    let rss_bytes = v.get("rssBytes").map(|v| count(v, "rssBytes")).transpose()?;
    let cpu_ms = v.get("cpuMs").map(|v| count(v, "cpuMs")).transpose()?;
    if rss_bytes.is_none() && cpu_ms.is_none() {
        return Err(Invalid("resources"));
    }
    Ok(Sample { rss_bytes, cpu_ms })
}

fn artifact(v: &Value) -> Result<Artifact, Error> {
    closed(v, &["id", "bytes", "sha256"], "artifact")?;
    let sha256 = v["sha256"]
        .as_str()
        .filter(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_digit() || matches!(b, b'a'..=b'f')))
        .ok_or(Invalid("sha256"))?;
    Ok(Artifact {
        id: id(&v["id"], "artifact.id")?,
        bytes: count(&v["bytes"], "bytes")?,
        sha256: sha256.to_owned(),
    })
}

pub(super) fn decode(raw: &[u8]) -> Result<Trace, Error> {
    let mut doc: Value = serde_json::from_slice(raw).map_err(|_| Error::Json)?;
    closed(&doc, &["execution", "events"], "trace")?;
    let execution = execution(&doc["execution"])?;
    let Value::Array(items) = doc["events"].take() else {
        return Err(Invalid("events"));
    };
    if items.is_empty() {
        return Err(Invalid("events"));
    }
    let mut events = Vec::with_capacity(items.len());
    let (mut last, mut gap, mut root, mut stopped) = (0u64, false, false, false);
    for item in items {
        let seq = count(&item["seq"], "seq")?;
        let at_ms = count(&item["atMs"], "atMs")?;
        if item["executionId"].as_str() != Some(&execution.id) || seq <= last {
            return Err(Invalid("event identity or sequence"));
        }
        let kind = item["type"].as_str().ok_or(Invalid("event.type"))?;
        if (seq == 1) != (kind == "started") {
            return Err(Invalid("started"));
        }
        // A missing #1 can only be 'started', so by itself cannot hide root exit.
        gap |= seq > last.max(1) + 1;
        let (detail, fields) = match kind {
            "started" => (Detail::Started, 4),
            "sample" => (Detail::Sample(sample(&item["resources"])?), 5),
            "artifact" => (Detail::Artifact(artifact(&item["artifact"])?), 5),
            "root-exited" if !root && !stopped => {
                root = true;
                (Detail::RootExited(outcome(&item["outcome"])?), 5)
            }
            "tree-stopped" if !stopped && (root || gap) => {
                stopped = true;
                (Detail::TreeStopped, 4)
            }
            _ => return Err(Invalid("event.type or order")),
        };
        // All required fields were read above. A larger object has an unknown key.
        if item.as_object().map(|v| v.len()) != Some(fields) {
            return Err(Invalid("event fields"));
        }
        events.push(Event { seq, at_ms, detail });
        last = seq;
    }
    Ok(Trace { execution, events })
}
