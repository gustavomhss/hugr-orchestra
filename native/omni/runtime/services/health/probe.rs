//! Native checks for one live attempt. No stdout replay, path guessing or shell.

use super::super::{Definition, Delivery, Failure, Probe};
use crate::execution::streams::{Marker, Streams};
use hugr_fabric::Command;
use std::net::{Ipv4Addr, TcpListener};
use std::path::Path;
use std::time::{Duration, SystemTime};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpStream;

type Stamp = Option<(SystemTime, u64)>;

pub(super) struct Checker {
    probe: Probe,
    before: Stamp,
    marker: Option<Marker>,
}

fn stamp(path: &Path) -> Result<Stamp, Failure> {
    match std::fs::metadata(path) {
        Ok(meta) => Ok(Some((meta.modified().map_err(|_| Failure::Unavailable)?, meta.len()))),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err(Failure::Unavailable),
    }
}

impl Checker {
    fn new(probe: &Probe, streams: &Streams) -> Result<Self, Failure> {
        let mut checker = Self {
            probe: probe.clone(),
            before: None,
            marker: None,
        };
        match probe {
            Probe::File(path) => checker.before = stamp(path)?,
            Probe::Output { stream, marker } => {
                checker.marker = Some(streams.mark(*stream, marker).map_err(|_| Failure::Invalid)?)
            }
            _ => {}
        }
        Ok(checker)
    }

    async fn test(&self, port: u16) -> Option<(bool, Option<u16>)> {
        let satisfied = match &self.probe {
            Probe::Output { .. } => self.marker.as_ref()?.wait().await?,
            Probe::File(path) => {
                let path = path.clone();
                let now = tokio::task::spawn_blocking(move || stamp(&path)).await.ok()?.ok()?;
                now.is_some() && now != self.before
            }
            Probe::Tcp => TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await.is_ok(),
            Probe::Http { path, status } => {
                let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await.ok()?;
                let request = format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
                stream.write_all(request.as_bytes()).await.ok()?;
                let mut line = String::new();
                BufReader::new(stream.take(4096)).read_line(&mut line).await.ok()?;
                if !line.ends_with("\r\n") {
                    return None;
                }
                let mut tokens = line.split_ascii_whitespace();
                if !matches!(tokens.next(), Some("HTTP/1.0" | "HTTP/1.1")) {
                    return None;
                }
                let code = tokens.next()?.parse::<u16>().ok()?;
                return Some((code == *status, Some(code)));
            }
        };
        Some((satisfied, None))
    }

    pub(super) async fn check(&self, port: u16) -> (bool, Option<u16>) {
        if self.marker.is_some() {
            return self.test(port).await.unwrap_or_default();
        }
        tokio::time::timeout(Duration::from_secs(2), self.test(port))
            .await
            .ok()
            .flatten()
            .unwrap_or_default()
    }
}

pub(super) struct Prepared {
    pub command: Command,
    pub port: u16,
    pub address: Option<String>,
    pub startup: Option<Checker>,
    pub ongoing: Option<Checker>,
}

pub(super) fn prepare(mut d: Definition, streams: &Streams) -> Result<Prepared, Failure> {
    let mut command = Command::new(&d.program);
    for limit in d.reservation.limits {
        crate::execution::limits::apply(&mut command, limit, crate::admission::budget::Coverage::Tree)
            .map_err(|_| Failure::Invalid)?;
    }
    if let Some(cwd) = d.cwd {
        command.cwd(cwd);
    }
    let mut endpoint = None;
    let mut port = 0;
    if let Some(spec) = d.port {
        // This check never claims ownership of a later bind by the child.
        let socket = TcpListener::bind((Ipv4Addr::LOCALHOST, spec.number)).map_err(|e| {
            if e.kind() == std::io::ErrorKind::AddrInUse {
                Failure::Occupied(spec.number)
            } else {
                Failure::Unavailable
            }
        })?;
        port = socket.local_addr().map_err(|_| Failure::Unavailable)?.port();
        match spec.delivery {
            Delivery::Fixed => {}
            Delivery::Env(name) => {
                d.env.insert(name, port.to_string());
            }
            Delivery::Arg(index) => *d.args.get_mut(index).ok_or(Failure::Invalid)? = port.to_string(),
        }
        let prefix = if spec.http { "http://" } else { "" };
        endpoint = Some(format!("{prefix}127.0.0.1:{port}"));
    }
    command.args(d.args);
    for (key, value) in d.env {
        command.env(key, value);
    }
    Ok(Prepared {
        command,
        port,
        address: endpoint,
        startup: d.readiness.as_ref().map(|p| Checker::new(p, streams)).transpose()?,
        ongoing: d.health.as_ref().map(|p| Checker::new(p, streams)).transpose()?,
    })
}
