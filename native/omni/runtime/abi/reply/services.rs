//! Attempts, logical service names and request-specific reuse are separate.
use super::{Reply, c, ptr};
use crate::access::Link;
use fabric_runtime::services::{Service, ServiceState as State};

impl Reply {
    fn observation(&mut self, item: Option<&fabric_runtime::services::CheckObservation>) -> *const c::CheckObservation {
        use fabric_runtime::services::Probe;
        let Some(item) = item else { return ptr::null() };
        let mut criterion = c::ServiceCheck {
            struct_size: size_of::<c::ServiceCheck>() as u32,
            kind: 0,
            criterion: c::Bytes {
                data: ptr::null(),
                len: 0,
            },
            expected_status: 0,
            stream: c::STREAM_ABSENT,
        };
        let kind = match &item.probe {
            Probe::Tcp => c::CHECK_KIND_TCP,
            Probe::Http { path, status } => {
                criterion.criterion = self.text(path);
                criterion.expected_status = u32::from(*status);
                c::CHECK_KIND_HTTP
            }
            Probe::File(path) => {
                criterion.criterion = self.buffer(path.as_os_str().as_encoded_bytes().to_vec());
                c::CHECK_KIND_FILE
            }
            Probe::Output { stream, marker } => {
                criterion.criterion = self.buffer(marker.clone());
                criterion.stream = match stream {
                    hugr_fabric::Stream::Stdout => c::STREAM_STDOUT,
                    hugr_fabric::Stream::Stderr => c::STREAM_STDERR,
                    hugr_fabric::Stream::Pty => c::STREAM_PTY,
                };
                c::CHECK_KIND_OUTPUT
            }
        };
        criterion.kind = kind;
        let criterion = self.keep(criterion);
        let http_status = item.http_status.map_or(ptr::null(), |s| self.keep(u32::from(s)));
        self.keep(c::CheckObservation {
            struct_size: size_of::<c::CheckObservation>() as u32,
            phase: if item.initial {
                c::CHECK_PHASE_READINESS
            } else {
                c::CHECK_PHASE_HEALTH
            },
            kind,
            outcome: if item.positive {
                c::CHECK_OUTCOME_SATISFIED
            } else {
                c::CHECK_OUTCOME_NOT_SATISFIED
            },
            observed_at_ms: item.observed_at_ms,
            http_status,
            criterion,
            diagnostic: ptr::null(),
        })
    }
    pub(super) fn service_selector(
        &mut self,
        origin: &str,
        session: &str,
        name: &str,
        attempt: Option<u64>,
    ) -> (u32, *const core::ffi::c_void) {
        let session = c::SessionId {
            origin_id: self.text(origin),
            id: self.text(session),
        };
        let service_id = self.text(name);
        if let Some(id) = attempt {
            let execution = c::ExecutionKey {
                target_id: self.text(&format!("{origin}.local")),
                execution_id: self.text(&format!("service-{id}")),
            };
            (
                c::SUBJECT_SERVICE_INSTANCE,
                self.keep(c::ServiceTarget {
                    struct_size: size_of::<c::ServiceTarget>() as u32,
                    session,
                    service_id,
                    execution,
                })
                .cast(),
            )
        } else {
            (
                c::SUBJECT_SERVICE,
                self.keep(c::ServiceSubject {
                    struct_size: size_of::<c::ServiceSubject>() as u32,
                    session,
                    service_id,
                })
                .cast(),
            )
        }
    }

    pub(super) fn instance(&mut self, link: &Link, s: &Service) -> *const c::ServiceInstance {
        if s.attempt == 0 {
            return ptr::null();
        }
        let target = self
            .service_selector(link.origin(), &s.session, &s.name, Some(s.attempt))
            .1
            .cast();
        let lifecycle = match s.state {
            State::Running | State::Ready | State::Unhealthy => c::SERVICE_LIFECYCLE_RUNNING,
            State::Stopping => c::SERVICE_LIFECYCLE_STOP_REQUESTED,
            State::Stopped | State::Exiting => c::SERVICE_LIFECYCLE_ENDED,
            _ => c::SERVICE_LIFECYCLE_UNKNOWN,
        };
        let cleanup = match s.state {
            State::Stopped => c::CLEANUP_CONFIRMED,
            State::Failed | State::Unknown => c::CLEANUP_UNKNOWN,
            _ => c::CLEANUP_PENDING,
        };
        let endpoint = s
            .address
            .as_deref()
            .and_then(|a| {
                let port = a.trim_end_matches('/').rsplit_once(':')?.1.parse().ok()?;
                let address = self.text(a);
                Some(self.keep(c::ServiceEndpoint {
                    struct_size: size_of::<c::ServiceEndpoint>() as u32,
                    port,
                    address,
                }))
            })
            .unwrap_or(ptr::null());
        let dependencies = s
            .dependencies
            .iter()
            .map(|(name, id)| c::ServiceBinding {
                service_id: self.text(name),
                execution: c::ExecutionKey {
                    target_id: self.text(&link.target()),
                    execution_id: self.text(&format!("service-{id}")),
                },
                address: ptr::null(),
            })
            .collect();
        let dependencies = self.list(dependencies);
        let mission_id = self.string_ptr(s.mission.as_deref());
        let ready_proof = self.observation(s.ready_proof.as_ref());
        let last_check = self.observation(s.last_check.as_ref());
        self.keep(c::ServiceInstance {
            struct_size: size_of::<c::ServiceInstance>() as u32,
            lifecycle,
            target,
            mission_id,
            endpoint,
            readiness: if s.ready_proof.is_some() {
                c::READINESS_READY
            } else {
                c::READINESS_UNKNOWN
            },
            health: if s.state == State::Unhealthy {
                c::HEALTH_UNHEALTHY
            } else if s
                .last_check
                .as_ref()
                .is_some_and(|check| !check.initial && check.positive)
            {
                c::HEALTH_HEALTHY
            } else {
                c::HEALTH_UNKNOWN
            },
            ready_proof,
            last_check,
            dependencies,
            dependency_count: s.dependencies.len(),
            resources: ptr::null(),
            resource_count: 0,
            root: ptr::null(),
            cleanup,
        })
    }

    pub(super) fn service_links(&mut self, link: &Link, services: &[Service]) -> *const c::ServiceLinks {
        if services.is_empty() {
            return ptr::null();
        }
        let mut items = Vec::with_capacity(services.len());
        for s in services {
            let Some(created) = s.created else { return ptr::null() };
            let relation = if created {
                c::RELATION_CREATED
            } else {
                c::RELATION_REUSED
            };
            items.push(c::ServiceLink {
                relation,
                instance: self.instance(link, s),
            });
        }
        let items = self.list(items);
        self.keep(c::ServiceLinks {
            struct_size: size_of::<c::ServiceLinks>() as u32,
            items,
            count: services.len(),
            blocks: ptr::null(),
            block_count: 0,
        })
    }

    pub(super) fn service_row(&mut self, link: &Link, s: &Service, exact: bool) -> c::StateRow {
        let current = self.instance(link, s);
        if exact {
            return c::StateRow {
                kind: c::ROW_SERVICE_INSTANCE,
                value: current.cast(),
            };
        }
        let subject = self.service_selector(link.origin(), &s.session, &s.name, None).1.cast();
        let previous = s.previous.map_or(ptr::null(), |attempt| {
            self.service_selector(link.origin(), &s.session, &s.name, Some(attempt))
                .1
                .cast()
        });
        let restart_policy = self.keep(c::RestartPolicy {
            struct_size: size_of::<c::RestartPolicy>() as u32,
            max_restarts: s.max_restarts,
        });
        let restarts_used = self.keep(s.restarts_used);
        let state = self.keep(c::ServiceState {
            struct_size: size_of::<c::ServiceState>() as u32,
            subject,
            current,
            recovery: c::RECOVERY_UNKNOWN,
            previous,
            restart_policy,
            restarts_used,
            blocks: ptr::null(),
            block_count: 0,
        });
        c::StateRow {
            kind: c::ROW_SERVICE,
            value: state.cast(),
        }
    }
}
