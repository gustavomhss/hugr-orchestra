# native/omni/crates/omni-proto

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- The wire protocol between the `hugr-omni` host and `hugr-omni-supervisor`, as Rust types plus a codec. It is internal and not published. Requests such as `Spawn`, `Stop`, `Resize` and `List` go from the host to the supervisor; replies such as `Spawned`, `Stopped` and `Processes` come back, each echoing the request id. Strings that come from the OS (argv, environment, paths) travel as bytes: raw on Unix, WTF-8 on Windows.
  Source: git "native/omni/crates/omni-proto/README.md" @ 7ac4a9ed6a74b3b0073efe2ba1d3604223246b86 L3–6

- `src/codec/wire.rs`: the byte layout. `src/codec/mod.rs`: `encode` and `decode`. `src/codec/tests.rs`: codec tests.
  Source: git "native/omni/crates/omni-proto/README.md" @ 7ac4a9ed6a74b3b0073efe2ba1d3604223246b86 L12–12

- `src/lib.rs`: `Spawn`, the message enum, `Slot`, `VERSION` (2), `MAX_FRAME` (1 MiB, length prefix excluded; a bigger or malformed frame ends the connection) and the `INFO_*` bits of `Ready`.
  Source: git "native/omni/crates/omni-proto/README.md" @ 7ac4a9ed6a74b3b0073efe2ba1d3604223246b86 L10–11

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
