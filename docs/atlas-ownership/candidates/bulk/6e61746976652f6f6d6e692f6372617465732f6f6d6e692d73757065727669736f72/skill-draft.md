# native/omni/crates/omni-supervisor

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- The `hugr-omni-supervisor` binary. The host starts it once per host process, on first use, and it creates, contains, stops and reaps every managed child (ADR-0005). That is what lets a stop end a whole process tree, and it stops every tree when the host dies. It is started as `hugr-omni-supervisor --host-pid <pid> [--pipe <name>]`: on Unix the channel is the socket on fd 0, on Windows a named pipe the host created. Exit code 0 after a clean shutdown, 2 for a bad command line, 1 for anything else.
  Source: git "native/omni/crates/omni-supervisor/README.md" @ dbd8cc7803fc60e8d43309fe0a6381c4a5b8fc62 L3–7

- `src/main.rs`: argument parsing and the platform entry.
  Source: git "native/omni/crates/omni-supervisor/README.md" @ dbd8cc7803fc60e8d43309fe0a6381c4a5b8fc62 L11–11

- `src/unix`: process groups, spawn, stop, watching the host and sweeping trees. `src/pty_unix`: terminals.
  Source: git "native/omni/crates/omni-supervisor/README.md" @ dbd8cc7803fc60e8d43309fe0a6381c4a5b8fc62 L12–12

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
