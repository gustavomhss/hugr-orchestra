# Linux contract qualification

`scripts/contracts-ci.mjs` composes the existing Rust and JavaScript test runners
on native Linux CPUs and libcs. It supplies bounded execution, immutable input
identities and a complete matrix receipt. Scenarios, assertions and product code
remain in their existing harnesses.

This is a source qualification. Rust uses the native debug core and fixture with
the staged release supervisor. JavaScript uses the checkout binding and the exact
staged release addon and supervisor. Clean installed SDK tests and full workload
KPIs retain their separate receipts and acceptance criteria.

## Runtime matrix

| Mode | Existing suites | Targets |
| --- | --- | --- |
| `rust` | Core library, contract, teeth; core includes Rust idioms | All four Linux CPU/libc combinations |
| `node` | Teeth, contract, idioms, hardening | Node 22, all Linux targets |
| `node24` | Contract, idioms | Node 24, all Linux targets |
| `bun` | Contract, idioms, hardening | Bun 1.4.5, all Linux targets |
| `deno` | Contract, idioms | Deno 2.9.6, GNU only |

Deno on musl is explicitly `not_applicable`. It never counts as a passing test.
The wrapper does not add a Deno Worker requirement. The pre-existing x64 GNU
release gate remains in place; the package lanes use this wrapper to extend
contract coverage to ARM64 GNU and x64/ARM64 musl.

## Inputs and execution

Run only in GitHub Actions from `native/omni`, with a clean checkout at the exact
40-character `HUGR_PROOF_HEAD` and `HUGR_PROOF_ID` set to the target. The staged
`dist/omni/<id>/proof.json`, addon, supervisor and service must already match that
checkout. Git, native CPU execution, `/proc`, `/dev/ptmx` and the standard Linux
process tools are prerequisites. There is no systemd prerequisite for these
selected suites.

The invocation is `node scripts/contracts-ci.mjs <id> <mode>`. Run `rust` first,
then the JavaScript modes, then `verify`. `node` uses the invoking Node 22
executable. Other modes require prepared absolute executable paths in
`HUGR_NODE24`, `HUGR_BUN` and, on GNU, `HUGR_DENO`. Runtime preparation occurs
before qualification; no fallback download or compatibility layer is attempted.
The runtime probe, ELF CPU/libc inspection and file hashes identify what ran.

Rust uses the checked-in toolchain, lockfile and native target triple. The fixture
is `target/<native-triple>/debug/omni-fixture`; setting `CARGO_TARGET_DIR` changes
that root consistently for every invocation. Cargo's machine-readable build
output identifies the three actual test executables. Each is listed and then
run without filtering. A positive test count alone cannot replace a missing
suite or missing applicable scenario.

The unchanged H4 configure-host test resolves its addon through
`CARGO_TARGET_DIR/debug/libhugr_fabric_node.so`. Each JavaScript mode creates a
private temporary alias containing a byte-for-byte copy of the staged release
addon, checks its hash before and after all suites, and removes it in `finally`.
The source fixture and release supervisor use explicit paths.

### Native Alpine guests

The workflow shares the checkout at `/repo` across three native guests:

| Guest | Preparation | Qualification |
| --- | --- | --- |
| `rust:1.98-alpine` | `nodejs npm git gcc musl-dev coreutils procps bash`; checked-in Rust toolchain | Native Rust tests and static musl fixture |
| `node:24-alpine` | `git coreutils procps`; `HUGR_NODE24` points to this guest's Node | Node 24 contract and idioms |
| `node:22-alpine` | `git tar python3 coreutils procps`; prepared Bun 1.4.5 | Node 22, Bun, aggregate verification, existing installed SDK |

Each guest configures Git's safe directory for the shared checkout. The official
Node 24 Alpine binary qualifies Node 24 on musl; a GNU npm Node binary is not used
as a substitute. The Node 22 guest remains the installed SDK consumer.

The Rust host-death tests execute `kill -s SIGNAL -- TARGET`. Alpine's coreutils
and procps builds exclude `kill`, leaving the BusyBox applet, which rejects that
syntax. The Rust guest therefore puts a two-line Bash-builtin forwarding command
in a private temporary PATH directory. It forwards every argument and exit status
without changing the tests. The workflow records the Bash package/hash and command
hash, then checks external command resolution with signal 0 before starting Rust.
This test-only directory is discarded with the guest; no product dependency changes.
See Alpine's [coreutils build](https://github.com/alpinelinux/aports/blob/3.24-stable/main/coreutils/APKBUILD)
and [procps-ng build](https://github.com/alpinelinux/aports/blob/3.24-stable/main/procps-ng/APKBUILD).

The aggregate verifies the preserved runtime probe and before/after runtime
hashes without opening paths inside a guest that has already exited. Source,
fixture, staged bytes and raw test logs remain on the shared mount and are
checked again. Container root identity is recorded in receipts; it is not
presented as an unprivileged-host proof.

## Receipts and failure rules

Outputs live in `qa/out/contracts/<id>/`. `inputs.json` hashes tracked source and
harness files. Each mode has its own `receipt.json`, stdout/stderr logs for each
command, exit status, bounds and measured duration. The workflow retains the
directory even on failure.

`verify` requires every applicable runtime and suite, one Actions run and attempt,
the same source tree, fixture and staged artifacts, unchanged runtimes and addon
aliases, successful process exits and complete raw runner results. It rejudges
the captured logs and rejects missing files, changed hashes, duplicate summaries,
zero cases, pending entries, skipped cases and partial execution. Receipts cannot
be overwritten: another attempt needs a fresh workflow checkout.

The sole existing ignored Rust item is
`client::tests::ledger::ledger`. Its core test
`client::tests::ledger::every_error_path_returns_fds_threads_and_processes`
executes that helper in an isolated subprocess and asserts its result. The wrapper
requires that parent to pass, records the helper separately and refuses any
additional ignored test. It does not turn an ignored test into a contract pass.

Preparation commands have a 15-minute bound, Rust suites 10 minutes, JavaScript
suites 5 minutes and inventory/runtime probes 30 seconds. A timeout, signal,
output overflow or nonzero exit fails qualification and preserves available
logs. The temporary addon alias is removed on ordinary success or failure;
workflow/container teardown is the outer cleanup boundary after forced stops.
The wrapper adds no retry loop or relaxed acceptance threshold.

Completion means a passing `verify/receipt.json` for the exact candidate on each
of the three extended lanes, together with the existing x64 GNU release and
installed SDK proofs. These receipts do not qualify other operating systems,
claim full workload KPIs or authorize publication.
