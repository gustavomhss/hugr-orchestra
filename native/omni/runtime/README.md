# Fabric runtime · C1

A command can exit successfully while a descendant is still running. If B3 holds
the last slot, B4 must wait for confirmation that the entire tree stopped.
[The B3 integration scenario](tests/b3.rs) exercises that boundary with the
workspace supervisor and `omni-fixture`.

This internal crate is unpublished. The private Core entry points remain
independent of the origin, its worker and SQLite.

## Managed command path

1. The trusted host supplies an existing private directory, a verified origin
   binding, an opaque request key, an intent fingerprint and the applicable
   budgets. [Owner](owner/bootstrap/mod.rs) takes the writer lock and opens
   SQLite on a dedicated thread. A lost client reply does not cancel a queued job.
2. [Admission](admission/budget/mod.rs) checks the whole charge before applying
   any part of it. The [journal](storage/journal/mod.rs) commits the obligation
   and all scopes in one transaction. A matching repeat returns the original
   receipt. Reusing a key for a different fingerprint fails.
3. [Dispatch](owner/dispatch/mod.rs) rechecks cancellation, deadline and binding
   after commit. The host's execution worker receives one launch right. The
   writer retains a separate observation of that exact attempt.
4. [Custody](execution/lifecycle/mod.rs) tracks creation, root exit, output and
   tree cleanup separately. The host retains the child, handles its output and
   stops the tree when appropriate. It calls `Owner::settle` after an observation.
   Only proven absence of creation or confirmed cleanup can retire the debit.
   The writer persists retirement before making capacity available again.

## Limits of this increment

The persisted path handles a single command charged one slot per scope. The
host still supplies the trusted identity and intent. There is no public client
transport in this path. A sender must keep the association between the command
and the request it admitted. Closing the owner drains decisions, so the host
must coordinate the lifetime of live children separately.

An unresolved obligation on reopen permits lookup and blocks new dispatch.
There is no automatic replay or record pruning. The bundled SQLite version is
pinned via the workspace lockfile. WAL and FULL are checked at open. System
crash and power-loss guarantees require separate qualification on each target.

[The ABI catalog](abi/catalog/README.md) describes the table and initial layouts.
Generated declarations do not authorize opening a client context.

## Evidence in CI

The workspace gate builds the fixture and supervisor before the Rust suites.
The [CI script](../scripts/ci.mjs) also checks the ABI catalog. Review the
native result on each of Linux, macOS and Windows before claiming parity.
A missing marker, timeout or absent executable fails the integrated case.
