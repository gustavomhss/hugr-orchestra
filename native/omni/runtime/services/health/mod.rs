//! One monitor per attempt. Probe I/O never holds the owner's decision path.

mod probe;

use super::{Definition, Failure, Job, Key, ServiceState};
use crate::owner::{Handoff, Worker};
use std::time::{Duration, Instant};
use tokio::sync::mpsc;

struct EventTarget {
    sender: mpsc::WeakSender<Job>,
    key: Key,
    attempt: u64,
}

enum Event {
    Started(Option<String>),
    Observation {
        ready: bool,
        status: Option<u16>,
        initial: bool,
    },
    RootExited,
    End {
        failure: Option<Failure>,
        confirmed: bool,
    },
}

impl EventTarget {
    async fn emit(&self, event: Event) -> bool {
        let Some(sender) = self.sender.upgrade() else {
            return false;
        };
        let key = self.key.clone();
        let attempt = self.attempt;
        sender
            .send(Box::new(move |worker| worker.service_event(key, attempt, event)))
            .await
            .is_ok()
    }
}

impl Worker {
    fn service_event(&mut self, key: Key, attempt: u64, event: Event) {
        let Some(s) = self.services.instances.get_mut(&key) else {
            return;
        };
        if s.view.attempt != attempt || s.custody.is_none() {
            return;
        }
        let stopping = s.view.state == ServiceState::Stopping;
        let ended = s.custody.as_ref().is_some_and(|c| c.snapshot().root.is_some());
        match event {
            Event::Started(address) if !stopping && !ended => {
                s.view.state = ServiceState::Running;
                s.view.address = address;
            }
            Event::Observation { ready, status, initial } if !stopping && !ended => {
                s.view.http_status = status;
                s.view.state = if ready && s.definition.readiness.is_some() {
                    ServiceState::Ready
                } else if initial || s.definition.readiness.is_none() {
                    ServiceState::Running
                } else {
                    ServiceState::Unhealthy
                };
            }
            Event::RootExited if !stopping => s.view.state = ServiceState::Exiting,
            Event::End { failure, confirmed } => {
                let requested = stopping || s.custody.as_ref().is_some_and(|c| c.snapshot().cancel_requested);
                let can_retry = confirmed
                    && !requested
                    && failure.is_none()
                    && s.retries < s.definition.restarts
                    && self.sessions.get(&key.0) == Some(&s.owner);
                s.view.state = if !confirmed {
                    ServiceState::Unknown
                } else if requested {
                    ServiceState::Stopped
                } else {
                    ServiceState::Failed
                };
                s.failure = failure;
                self.services.history.push(s.view.clone());
                if confirmed {
                    s.custody = None;
                    if can_retry {
                        s.retries += 1;
                        s.view.state = ServiceState::Waiting;
                        s.view.http_status = None;
                        s.view.attempt = 0;
                        s.view.key = None;
                        s.view.address = None;
                        s.view.dependencies.clear();
                    }
                    s.publish();
                    if !matches!(self.settle(attempt), Ok(true)) {
                        self.journal.recovery_required = true;
                    }
                }
            }
            _ => return,
        }
        if let Some(instance) = self.services.instances.get(&key) {
            instance.publish();
        }
        self.pump_queue();
    }
}

async fn monitor(target: &EventTarget, p: probe::Prepared, interval: Duration) {
    if !target.emit(Event::Started(p.address)).await {
        return;
    }
    if let Some(startup) = p.startup {
        loop {
            let (ready, status) = startup.check(p.port).await;
            if !target
                .emit(Event::Observation {
                    ready,
                    status,
                    initial: true,
                })
                .await
            {
                return;
            }
            if ready {
                break;
            }
            tokio::time::sleep(interval).await;
        }
    }
    if let Some(health) = p.ongoing {
        loop {
            tokio::time::sleep(interval).await;
            let (ready, status) = health.check(p.port).await;
            if !target
                .emit(Event::Observation {
                    ready,
                    status,
                    initial: false,
                })
                .await
            {
                return;
            }
        }
    }
    std::future::pending::<()>().await;
}

pub(super) async fn drive(
    sender: mpsc::WeakSender<Job>,
    key: Key,
    d: Definition,
    handoff: Handoff,
    deadline: Option<Instant>,
) {
    let Handoff { custody, launch } = handoff;
    let target = EventTarget {
        sender,
        key: key.clone(),
        attempt: custody.stage().obligation,
    };
    let interval = d.interval;
    let streams = custody.streams();
    let launched = tokio::task::spawn_blocking(move || {
        let p = probe::prepare(d, &streams)?;
        if deadline.is_some_and(|t| Instant::now() >= t) {
            return Err(Failure::Expired);
        }
        let child = launch.spawn(&p.command).map_err(|_| Failure::Failed(key.1))?;
        Ok((child, p))
    })
    .await;
    let failure = match launched {
        Ok(Ok((child, prepared))) => {
            tokio::select! {
                _=child.wait()=>{}
                ()=monitor(&target,prepared,interval)=>{}
            }
            target.emit(Event::RootExited).await;
            let _ = child.stop(None).await;
            None
        }
        Ok(Err(err)) => Some(err),
        Err(_) => Some(Failure::Unavailable),
    };
    let confirmed = custody.wait_cleanup().await.is_some();
    target.emit(Event::End { failure, confirmed }).await;
}
