# Fabric Rust SDK

The CI producer builds an unpublished, target-specific Cargo package. The
application depends only on `fabric-runtime-sdk`. Its build script checks the
target triple and links the bundled ABI. The package includes the generated
Rust declarations, every record fragment and the matching supervisor.
Consumers need neither Node nor the runtime source.

## Packaging an application

Select a candidate from the isolated registry for the application's exact
target. The CI examples use `=0.1.0-rc.1` and `=0.1.0-rc.2` with identical
native components. The installed consumer check compares the hashes of the
extracted components and Rust sources before compiling the example.

In a conventional Cargo build, `Client::connect()` can use a supervisor staged
by Cargo in the SDK build output. This hint applies only to a binary in that
profile directory, `deps`, or `examples` with no sibling supervisor. A deployed
binary ignores the build-time hint. Explicit configuration through
`Client::with_supervisor` and the Core's `HUGR_FABRIC_SUPERVISOR` override
take precedence. Leave both unset for an ordinary package installation.

Locate the resolved SDK manifest with `cargo metadata --offline --format-version 1`.
From its adjacent `native` directory, deploy the following files beside your
executable. Preserve executable permissions on Unix and keep this installation
directory private to its owner.

| Target | Files to deploy | Loader integration |
|---|---|---|
| Linux musl | `hugr-fabric-supervisor` | The runtime is already statically linked. |
| Linux GNU | `hugr-fabric-supervisor`, `libfabric_runtime_abi.so` | Link the application with an executable-relative runtime search path such as `$ORIGIN`. |
| macOS | `hugr-fabric-supervisor`, `libfabric_runtime_abi.dylib` | Set the application's library reference to `@loader_path/libfabric_runtime_abi.dylib` before signing. |
| Windows MSVC | `hugr-fabric-supervisor.exe`, `fabric_runtime_abi.dll` | The import library is required only at link time. |

The installed example runs with an incompatible executable in the Cargo cache
and again after removing the build and registry directories. The macOS host
exercise uses volatile test storage and does not establish Keychain continuity.

## Observing a managed request

A trusted host retains the request and starts the approved observer through
`transport::link::serve_child`. That host binds a private channel to a single
origin, request key, participant, connection generation and set of rights.
Only the host can grant rights. It supervises the child and owns revocation
and deadlines. Keep stdin and stdout exclusively for that channel. Send
diagnostics to stderr.

In the supervised process, use the host-supplied identifiers for one operation.

```rust,ignore
let client = fabric_runtime_sdk::Client::connect()?;
let report = client.observe_host("origin", "migration-042", generation).await?;
if let Some(r) = report {
    eprintln!("obligation {} has outcome {:?}", r.obligation, r.outcome);
}
```

A stop requires a separate host grant with stop rights. A positive receipt
acknowledges the stop request. Wait for a cleanup observation before treating
capacity as free. Reconnection requires a new grant for the original key.
This supervised path supports status and stop. Submission stays with the host.
The workspace-only embedded host API is absent from the installed crate.

For an authenticated embedded connection, `Origin::lookup(key)` returns
`Ok(None)` when no confirmed row is available, including
`READ_STATUS_UNAVAILABLE`. The request may already have started or completed.
Likewise, a missing host observation gives no proof that an effect did not
occur. Keep the original key, consult the authorized host again and avoid
automatically resubmitting the work.
