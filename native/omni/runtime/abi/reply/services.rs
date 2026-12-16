//! Attempts, logical service names and request-specific reuse are separate.
use super::{Reply, c, ptr};
use crate::access::Link;
use fabric_runtime::services::{Service, ServiceState as State};

impl Reply {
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
        self.keep(c::ServiceInstance {
            struct_size: size_of::<c::ServiceInstance>() as u32,
            lifecycle,
            target,
            mission_id,
            endpoint,
            readiness: if matches!(s.state, State::Ready | State::Unhealthy) {
                c::READINESS_READY
            } else {
                c::READINESS_UNKNOWN
            },
            health: if s.state == State::Unhealthy {
                c::HEALTH_UNHEALTHY
            } else {
                c::HEALTH_UNKNOWN
            },
            ready_proof: ptr::null(),
            last_check: ptr::null(),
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
        let state = self.keep(c::ServiceState {
            struct_size: size_of::<c::ServiceState>() as u32,
            subject,
            current,
            recovery: c::RECOVERY_UNKNOWN,
            previous: ptr::null(),
            restart_policy: ptr::null(),
            restarts_used: ptr::null(),
            blocks: ptr::null(),
            block_count: 0,
        });
        c::StateRow {
            kind: c::ROW_SERVICE,
            value: state.cast(),
        }
    }
}
