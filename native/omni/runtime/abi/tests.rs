//! Exercise the negotiated C surface against one real, authorized Linux owner.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use crate::{Host, hugr_fabric_get_api_v1, raw as c};
use fabric_runtime::owner::Managed;
use std::{
    path::PathBuf,
    ptr,
    sync::Arc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

fn text(s: &str) -> c::Bytes {
    c::Bytes {
        data: s.as_ptr(),
        len: s.len(),
    }
}

struct Owned(&'static c::ApiV1, u64);

impl Drop for Owned {
    fn drop(&mut self) {
        // SAFETY: each opaque context, connection and result in this test has one owner.
        let _ = unsafe { self.0.release.unwrap()(self.1) };
    }
}

impl Owned {
    fn open(supervisor: &str) -> Self {
        let mut info = c::ApiInfoV1 {
            struct_size: size_of::<c::ApiInfoV1>() as u32,
            abi_major: 0,
            abi_minor: 0,
            capabilities: 0,
            table_size: 0,
            table: ptr::null(),
        };
        // SAFETY: writable negotiation descriptor with the full capacity.
        let status = unsafe { hugr_fabric_get_api_v1(1, &mut info) };
        assert_eq!(status, c::STATUS_OK);
        assert_eq!(info.table_size as usize, size_of::<c::ApiV1>());
        assert!(!info.table.is_null());
        // SAFETY: successful negotiation returns the immutable provider-owned table.
        let api = unsafe { &*info.table.cast::<c::ApiV1>() };
        assert!(api.complete());
        let path = text(supervisor);
        let options = c::ContextOptions {
            struct_size: size_of::<c::ContextOptions>() as u32,
            path_format: c::PATH_FORMAT_UTF8,
            supervisor_explicit: &path,
            supervisor_env: ptr::null(),
            supervisor_package: ptr::null(),
        };
        let (mut id, mut error) = (0, 0);
        // SAFETY: both outputs are writable and options reference live UTF-8 bytes.
        let status = unsafe { api.context_open.unwrap()(&options, &mut id, &mut error) };
        assert_eq!((status, error), (c::STATUS_OK, 0));
        Self(api, id)
    }

    fn complete(&self, expected: u32, submit: impl FnOnce(*mut u64, *mut u64) -> u32) -> Self {
        let (mut operation, mut error) = (0, 0);
        assert_eq!(submit(&mut operation, &mut error), c::STATUS_OK);
        assert_ne!(operation, 0);
        assert_eq!(error, 0);
        let api = self.0;
        let id = self.1;
        let (sender, receiver) = std::sync::mpsc::sync_channel(1);
        let worker = std::thread::spawn(move || {
            // SAFETY: this one waiter borrows the context until joined or released on timeout.
            let _ = sender.send(unsafe { api.wait.unwrap()(id) });
        });
        let status = receiver
            .recv_timeout(Duration::from_secs(30))
            .expect("missing completion");
        worker.join().expect("waiter");
        assert_eq!(status, c::STATUS_OK);
        let (mut count, mut required) = (0, 0);
        let mut item = c::Completion {
            correlation: 0,
            operation: 0,
            kind: 0,
            code: 0,
            result: 0,
        };
        // SAFETY: writable storage for one entry and two separate counts.
        let status = unsafe { api.take.unwrap()(id, &mut item, 1, usize::MAX, &mut count, &mut required) };
        assert_eq!((status, count, required), (c::STATUS_OK, 1, 0));
        assert_eq!((item.operation, item.correlation), (operation, 27));
        assert_eq!(item.code, expected);
        assert_ne!(item.result, 0);
        Self(api, item.result)
    }

    fn view(&self, kind: u32) -> c::ResultView {
        let mut view = c::ResultView {
            struct_size: size_of::<c::ResultView>() as u32,
            kind: 0,
            resource_kind: 0,
            value: ptr::null(),
            error: ptr::null(),
        };
        // SAFETY: this output borrows a live, unreleased Result.
        let status = unsafe { self.0.result_view.unwrap()(self.1, &mut view) };
        assert_eq!(status, c::STATUS_OK);
        assert_eq!(kind, view.kind);
        if kind != c::KIND_NONE {
            assert!(!view.value.is_null());
        }
        view
    }

    fn connect(&self, expected: u32) -> Self {
        let options = c::ConnectOptions {
            struct_size: size_of::<c::ConnectOptions>() as u32,
            origin_id: text("local"),
            purpose: c::PURPOSE_WORK,
            binding: ptr::null(),
        };
        self.complete(expected, |op, err| {
            // SAFETY: borrowed options and two separate outputs remain live for submission.
            unsafe { self.0.origin_connect_start.unwrap()(self.1, 27, &options, op, err) }
        })
    }

    fn claim(&self) -> Self {
        let view = self.view(c::KIND_CONNECTION);
        assert_eq!(view.resource_kind, c::RESOURCE_CONNECTION);
        let mut claimed = 0;
        let mut second = 0;
        // SAFETY: the original result and two writable destination handles remain live.
        unsafe {
            let claim = self.0.result_claim.unwrap();
            assert_eq!(claim(self.1, c::RESOURCE_CONNECTION, &mut claimed), c::STATUS_OK);
            assert_ne!(claimed, 0);
            assert_eq!(
                claim(self.1, c::RESOURCE_CONNECTION, &mut second),
                c::STATUS_INVALID_REFERENCE
            );
        }
        assert_eq!(second, 0);
        Self(self.0, claimed)
    }
}

fn exercise(host: &Host, target: PathBuf) {
    let supervisor = target.join("hugr-fabric-supervisor");
    let fixture = target.join("omni-fixture");
    let ctx = Owned::open(supervisor.to_str().unwrap());
    let api = ctx.0;
    let rejected = ctx.connect(c::ERROR_BINDING_REQUIRED);
    assert_eq!(rejected.view(c::KIND_NONE).resource_kind, c::RESOURCE_NONE);
    drop(rejected);
    host.authorize(ctx.1, "operator".into(), true)
        .expect("one trusted grant");
    let connection = ctx.connect(c::ERROR_OK).claim();
    let spec = c::SessionSpec {
        struct_size: size_of::<c::SessionSpec>() as u32,
        lifetime: c::LIFETIME_HOST,
        name: text("CI"),
        mission: ptr::null(),
        budget: ptr::null(),
        priority: c::PRIORITY_DEFAULT,
    };
    let session = ctx.complete(c::ERROR_OK, |op, err| {
        // SAFETY: authorized connection and borrowed session spec in this same context.
        unsafe { api.session_create_start.unwrap()(ctx.1, 27, connection.1, &spec, op, err) }
    });
    let view = session.view(c::KIND_SESSION);
    // SAFETY: KIND_SESSION checked above and the result remains alive for every use.
    let value = unsafe { &*view.value.cast::<c::SessionState>() };
    let key = c::RequestKey {
        origin_id: text("local"),
        request_id: text("test-27"),
    };
    let managed = c::ManagedRun {
        struct_size: size_of::<c::ManagedRun>() as u32,
        priority: c::PRIORITY_DEFAULT,
        connection: connection.1,
        key,
        session: &value.identity,
        expected_binding: value.binding,
        target_id: ptr::null(),
        initial_wait_ns: ptr::null(),
        requirements: ptr::null(),
        requirement_count: 0,
        external_ref: ptr::null(),
        services: ptr::null(),
    };
    let run = |arg: &str, expected: u32| {
        let args = [text(arg)];
        let command = c::CommandSpec {
            struct_size: size_of::<c::CommandSpec>() as u32,
            flags: c::COMMAND_BINARY_OUTPUT,
            program: text(fixture.to_str().unwrap()),
            args: args.as_ptr(),
            arg_count: args.len(),
            cwd: ptr::null(),
            environment: ptr::null(),
            windows_verbatim_args: ptr::null(),
            pty: ptr::null(),
            timeout_ns: 0,
            grace_ns: 0,
            max_rss_bytes: 0,
        };
        let request = c::RunRequest {
            struct_size: size_of::<c::RunRequest>() as u32,
            flags: c::RUN_MANAGED,
            command: &command,
            input: ptr::null(),
            max_output_bytes: 0,
            managed: &managed,
        };
        ctx.complete(expected, |op, err| {
            // SAFETY: no borrowed command or binding expires before the synchronous call returns.
            unsafe { api.run_start.unwrap()(ctx.1, 27, &request, op, err) }
        })
    };
    let first = run("out=abc", c::ERROR_OK);
    let view = first.view(c::KIND_REQUEST);
    // SAFETY: checked tag, all pointers below borrow the first live result.
    unsafe {
        let request = &*view.value.cast::<c::RequestState>();
        assert_eq!(request.result, c::REQUEST_RESULT_SUCCESS);
        let execution = request.execution.as_ref().expect("execution");
        let outcome = execution.outcome.as_ref().expect("capture");
        assert!(!outcome.stdout_data.data.is_null());
        assert_eq!(
            std::slice::from_raw_parts(outcome.stdout_data.data, outcome.stdout_data.len),
            b"abc"
        );
    }
    let conflict = run("out=other", c::ERROR_CONFLICT);
    assert_eq!(conflict.view(c::KIND_NONE).resource_kind, c::RESOURCE_NONE);
    let selector = c::StateSubject {
        struct_size: size_of::<c::StateSubject>() as u32,
        kind: c::SUBJECT_REQUEST,
        selector: ptr::from_ref(&key).cast(),
    };
    let query = c::StateQuery {
        struct_size: size_of::<c::StateQuery>() as u32,
        mode: c::QUERY_MODE_NOW,
        subject: &selector,
        projection: c::PROJECTION_COMPACT,
        condition: c::CONDITION_ABSENT,
        after: ptr::null(),
        wait_ns: ptr::null(),
        conditions: ptr::null(),
        condition_count: 0,
    };
    let observed = ctx.complete(c::ERROR_OK, |op, err| {
        // SAFETY: the query and request selector borrow the original key for this call.
        unsafe { api.state_read_start.unwrap()(ctx.1, 27, connection.1, &query, op, err) }
    });
    let view = observed.view(c::KIND_SNAPSHOT);
    // SAFETY: KIND_SNAPSHOT checked above, and the snapshot remains owned throughout the read.
    unsafe {
        let snapshot = &*view.value.cast::<c::StateSnapshot>();
        assert_eq!(snapshot.status, c::READ_STATUS_OBSERVED);
        assert_eq!(snapshot.count, 1);
        let row = snapshot.rows.as_ref().expect("one row");
        assert_eq!(row.kind, c::ROW_REQUEST);
        assert!(!row.value.is_null());
        assert_eq!((*row.value.cast::<c::RequestState>()).state, c::REQUEST_STATE_FINISHED);
    }
}

#[test]
fn authorized_origin_requires_one_claim_and_preserves_original_request() {
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    let path = std::env::temp_dir().join(format!("fabric-abi-{}-{stamp}", std::process::id()));
    let target = std::env::current_exe()
        .unwrap()
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .to_owned();
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap();
    let managed = runtime
        .block_on(Managed::open(path.clone(), "local".into(), 1))
        .expect("owner");
    let shared = Arc::new(managed);
    let host = Host::new(shared.clone());
    exercise(&host, target);
    drop(host);
    let Ok(managed) = Arc::try_unwrap(shared) else {
        panic!("context and connection were not released")
    };
    runtime.block_on(managed.close()).expect("clean owner shutdown");
    std::fs::remove_dir_all(path).unwrap();
}
