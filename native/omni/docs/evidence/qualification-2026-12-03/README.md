# Linux contracts and full-workload qualification — 2026-12-03

Status: **PREPARED; NEW RUNTIME RESULTS NOT_RUN**. This round starts from canonical Orchestra
`38ea5b85143e318f1a8009f2d178190070989a00`, after PR #1840. Version remains `0.1.0`, with the main npm
package and all eight native optional packages. The previous [release evidence](../release-2026-12-03/README.md)
retains its own source identities and results.

## Finite acceptance boundary

The existing `omni-release-linux` workflow adds the following qualification to its Linux package lanes.
These are required executions, not results; no row is green until its complete receipt has been checked.

| Target | Required source suites against the staged distribution |
| --- | --- |
| Linux arm64 glibc | Rust core/contract/runner controls; Node 22 teeth/contract/idioms/hardening; Node 24 contract/idioms; Bun contract/idioms/hardening; Deno contract/idioms |
| Linux x64 musl | Same Rust, Node 22/24 and Bun coverage in native Alpine guests; Deno N/A |
| Linux arm64 musl | Same Rust, Node 22/24 and Bun coverage in native arm64 Alpine guests; Deno N/A |
| Linux x64 glibc | Existing release gate, plus full QA-A..E and K6 in Rust and TypeScript on a separate runner |

The new contract wrappers retain every executed scenario/case, reject pending or missing results, and bind the
source, shipped binaries, fixture and runtimes. Rust tests link the debug core; JavaScript source runners use
the release addon/supervisor. These are distinct from the workflow's clean installed-package SDK proofs.

Full workload qualification requires all 20 invocations: QA-A/D at three repetitions, QA-B at ten rounds,
QA-E at 600 commands per arm/language, all five applicable interactive Linux programs, and K6 at 1,000 measured
tasks after 50 warmups. The original judge and KPI thresholds apply. A separate quick negative control must
observe the injected orphan in each Omni QA-A..E invocation for both languages. Setup errors, crashes and
timeouts cannot satisfy that control. Original full and negative outputs are retained separately.

K4 remains in its existing independent release job, with its original two metrics and thresholds. Linux full
QA does not establish K8 Windows parity or qualify workloads on the other CPU/libc variants. The internal
measurement budgets remain 30 minutes for full and six minutes for quick; external bounds cover setup failures.

## Publication and completion

This round requires applicable Linux CI, retained original evidence, independent review without P0/P1 blockers,
canonical merge and exact mirror verification. Runtime results, run/job IDs, artifact identities and any failed
attempts will be recorded here once observed; this preparation is not a passing receipt.

The [publisher procedure](../../release-publisher.md) identifies the future standalone publishing route.
Publisher authority/configuration remain **NOT_VERIFIED**. Native macOS/Windows, full cross-platform WP-H,
W14/W21, nine qualified tarballs, registry publication and release tags remain separate requirements.
The signed historical Q2 acceptance is not a measurement of this candidate and is not reopened by this round.
