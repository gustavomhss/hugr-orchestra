# Native site proof 05 — finite preparation and execution protocol

Status: preparation capture 04 source candidate, pinned to the integrated
runtime base and awaiting independent source review. No capture 04 run has
occurred. Do not publish or run this candidate before that review completes.
No model execution or completed task is established by this source change.

## Preserved preparation captures 01 and 02

The first preparation capture, `c6efcf0868e964426538ec781c9291635ee088f3`,
ran as `47723018487`. Source verification, frozen controls, Linux prerequisites,
normal frozen installation, ripgrep and Omni preparation passed. The inline
repository guard stopped on its own newly created `site-task-evidence/guardrails.log`
as an untracked scratch file. The separate PR guard passed. No sandbox probe,
model request, native task or review ran in that preparation capture.

Its original artifact `16017844211` is retained with ZIP SHA-256
`da3bc3a16cabb109f6858ddfc7a8cb70afa9e1a80a17caa6c95389dba6b90824`.
Capture 02 changed only the inline log's temporary destination: the guard ran
against the same source and rules while its output was written to runner temp.
An EXIT trap then copied the exact output into the evidence directory, including
on guard failure. The source gate was unchanged and no ignore or exclusion was
added.

Capture 02, source `1ae98afe332ce04c7f419e107f1ac0c54db42cd2`, ran once as
`47723957159`. Frozen fixture qualification, Linux prerequisites, normal frozen
installation, ripgrep, Omni preparation and guards passed. Its single confined
probe stopped at native addon loading: the cached binary required `GLIBC_2.39`,
which was unavailable on the required Ubuntu 22.04 host. The failed addon had
SHA-256 `23a820537c003087d83752496348dd2d341e63d75b463106942f69bc5779a7ee`.
The v2 cache key distinguished OS, architecture and source but not the observed
Linux image/glibc ABI; the normal Ubuntu 24.04 cache writer could therefore
supply that incompatible entry. No protection change or unconfined fallback
was attempted. The receipt records one probe, zero provider calls, exit 1 and
successful isolated-file cleanup. Finalization retained the failure; neither
a native task nor a model review ran.

## Preserved preparation capture 03

[PR #1903](https://github.com/gustavomhss/hugr-orchestra/pull/1903) corrects the
cache identity in the shared Omni action: namespace v3, observed shell
`ImageOS` plus `getconf GNU_LIBC_VERSION`, and the action's own source in its
input hash. Missing Linux identity is refused. No legacy restore prefix,
release-age exception, sandbox change or artifact-contract change is added.

The first cache-regression source, `10c5ac36186d7e7f77b8dd4f78c6299dd843caec`,
produced run `47725432310`, which failed workflow validation before creating
jobs. `runner.temp` had been used in job-level `env`, where that context is not
available. It produced no native execution or qualification. The minimal
correction exports the fixed evidence path from `$RUNNER_TEMP` in the first
step and writes it to `$GITHUB_ENV` for later steps; the Omni action is unchanged
between those two cache-regression sources. The initial schema failure remains
part of the preparation history.

The corrected cache regression, source `8876a614628fd78c5eb779b0c51d227dbe358fe0`,
ran as `47725719647`. Its retained evidence was reviewed: Ubuntu 22.04/glibc
2.35 and Ubuntu 24.04/glibc 2.39 both loaded the actual addon and executed its
supervisor, then removed the two generated binaries, restored an exact cache
hit and repeated native execution with identical hashes. The comparison job
confirmed distinct observed ABI keys; the PR guard passed. This qualifies
the cache selection and native operation on those hosts. It does not qualify
the credential-free confined preflight below, establish C02 completion or
authorize a model request. PR #1903 was integrated as
`2ed7ee4b964d79623cc377445b256ead500d9a8e`; its tree,
`d9ec2184efe90d20b5970ae31cd0ff191279cfa2`, is identical to the qualified
cache-regression source's tree. This integrated commit is the selected runtime
base for captures 03 and 04.

Capture 03, source `f7d82c119184a55000c055fcea6b9e84bf72d03d`, ran once as
`47726515465`. Frozen controls, Linux prerequisites, frozen installation,
ripgrep, Omni preparation and guards passed. Its single confined probe reported
runtime `0.0.78-read-alias-2-x64-path-rg`, then stopped with
`Failed to create bridge sockets after 5 attempts`. It exited 1 after 2.143
seconds, without reaching its deadline. The receipt records one probe, zero
provider calls and successful isolated-file cleanup. Finalization retained the
failure. Artifact `16019398240` remains preserved with ZIP SHA-256
`62415ac3fcc1e0b5a6fbde3ed46d33e812035d0d7b9d80117f2f9c50cd397a06`.
No native task, model request or review ran, and the launcher remains inactive.

The source-based diagnosis is a Unix socket pathname overflow introduced by
the preparation's temporary-directory layout. Its observed private root was
`/home/runner/work/_temp/site-proof-05-preflight-gahglu27`. The probe appended
`/tmp`, and Core's unchanged `ToolSafetySandbox.confine` created a fresh
`orchestra-confined-<6 characters>` directory below it and supplied that
directory as SRT's `TMPDIR`. This produced an 86-byte SRT temporary path.
The pinned [SRT 0.0.78 bridge implementation](https://github.com/anthropics/sandbox-runtime/blob/v0.0.78/src/sandbox/linux-sandbox-utils.ts)
appends 34-byte HTTP and 35-byte SOCKS socket names, including a 16-hex-character
random id. The resulting paths would be 120 and 121 bytes. Linux's
[`sockaddr_un.sun_path`](https://man7.org/linux/man-pages/man7/unix.7.html)
has 108 bytes, including the pathname terminator. The retained error does not
expose the underlying socket errno. SRT's five internal socket-readiness checks
are part of that one probe, not five preparation or model attempts.

## Preparation capture 04 — short private temporary root

This capture changes only the preflight's temporary root allocation to
`tempfile.mkdtemp(prefix="sp05-", dir="/tmp")`, plus an explanatory comment
and this protocol record. The exclusive temporary directory retains mode
0700. The fixture name, each private XDG/config/cache/temp subdirectory and its
permissions, minimal child environment and existing cleanup are unchanged.
All those directories remain below the newly owned root. No global temporary
directory is granted as a sandbox write root or removed during cleanup.

With the same generated-name lengths, the SRT temporary path becomes 48 bytes
and its two bridge socket paths become 82 and 83 bytes. This removes the
identified pathname overflow while preserving the native sandbox, installed
runtime and `.complete` checks, source and policy checks, Ubuntu 22.04,
one-probe limit, timeout, frozen controls and all execution limits. It does not
establish a successful confined launch; a new reviewed preparation capture
must produce that evidence. No local test, unconfined fallback, workflow rerun
or model attempt substitutes for it.

The new source is a child of capture 03 on the existing `site-proof-ready`
branch. Relative to capture 03, only `script/site-proof-05-preflight.py` and
this protocol change. The workflow and harness 05 remain byte-identical.
Capture 03's source and stopped result remain immutable; this protocol
delimits one new credential-free preparation run and does not activate the
manual model launcher.

### Assigned runtime base and publication gate

The target branch remains `site-proof-ready`. In capture 03, the changes
relative to capture 02 were limited to the workflow's push branch, exact branch
condition and base identity, the preflight's `BASE` constant, and the execution
harness's runtime base and preparation PR provenance. Capture 04 adds only the
preflight layout change declared above; the harness's logic, permissions,
checks and limits are preserved. These three executable references still
identify the same integrated commit and must remain consistent during the
independent source review:

1. `.github/workflows/site-proof-preflight.yml`:
   `jobs.preflight.env.PROOF_BASE_SHA`.
2. `script/site-proof-05-preflight.py`: module constant `BASE`.
3. `script/site-task-proof-05.py`: `RECEIPT["runtimeBase"]`.

The narrative historical base below belongs to captures 01 and 02 and must
remain historical. The four proof paths are still new relative to the intended
integrated runtime base; the earlier preparation PR remains separate. Verify
that the new capture changes exactly those four paths, retains the frozen
inputs and all prior attempts, and introduces no runtime or policy delta.
Publishing and one new credential-free preparation run require that completed
review; no workflow rerun or native model attempt is implied by this draft.

The founder authorized implementing the complete V32 website review and has
asked to resume the recovered `sitesite` work. C02 remains a bounded native
delivery proof. This protocol preserves attempts 01–04 and prepares a new
capture rather than rerunning or rewriting any previous attempt.

## Prior result and preparation basis

Attempt 04, run `47708735251`, stopped during dependency installation, before
its sandbox probe, model, implementation or review. Bun rejected eight Omni
package versions under the existing 259200-second minimum release-age policy.
That run remains a preparation failure, not an observed model failure.

The historical runtime base for preparation captures 01 and 02 is
`96433910c3c3ba1f72f336e830d6576e1971f79a`:

- [PR #1893](https://github.com/gustavomhss/hugr-orchestra/pull/1893) separates
  the private checkout's Omni manifest from its unchanged public npm manifest.
  Its normal frozen installation passed without weakening the age policy.
- [PR #1899](https://github.com/gustavomhss/hugr-orchestra/pull/1899) routes the
  sandbox probe through public process services and places its implementation
  under its existing Core dependency owner. The root entrypoint is preserved.

The successful probe in run `47711866255` used the existing Ubuntu 24.04
test-ci lane, whose setup changes a user-namespace sysctl. It is not evidence
for this protocol's Ubuntu 22.04 environment without protection changes.
The separate preflight below qualifies that exact preparation boundary.

## Immutable change scope

The preparation capture changes exactly four new paths relative to the base:

1. `.github/workflows/site-proof-preflight.yml`
2. `script/site-proof-05-preflight.py`
3. `script/site-task-proof-05.md`
4. `script/site-task-proof-05.py`

The preflight enforces this set with a Git comparison that disables rename
detection. Existing runtime, fixture, probe, policies, guards, actions,
manifests, locks, historical harnesses and the manual launcher stay unchanged.
The new execution harness preserves attempt 04's logic, permissions, checks,
limits and stops. Its only changes are task/source/prior-run identity and
preparation provenance. It is not invoked by the preflight workflow.

The manual launcher still points to attempt 04. After source review and
successful preparation, a separately reviewed launcher update may select the
exact qualified capture and invoke harness 05 once. No such dispatch, automatic
activation, workflow rerun or credential request is part of this preparation.

## Credential-free preflight

The workflow runs on Ubuntu 22.04 with normal setup actions and no provider
secret. It does not change AppArmor, sysctl, installation age, cache policy,
runtime permissions or native sandbox requirements. A preparation failure is
retained; no workflow rerun, second probe or unconfined fallback is used. The
normal setup actions retain their existing bounded network-download behavior.

Run these modes from the repository root, in this order:

```text
python script/site-proof-05-preflight.py snapshot
python script/site-debit-fixture.py
# Workflow: normal Linux, Bun, ripgrep and Omni preparation; source guards.
python script/site-proof-05-preflight.py probe
python script/site-proof-05-preflight.py finalize
```

`snapshot` writes a minimal receipt before validating the environment. It
requires GitHub Actions run attempt 1, Ubuntu 22.04, exact `PROOF_CAPTURE_SHA`,
the declared four-path delta and unchanged tracked source. It records source
and tree identity, image and kernel observations, UTC and monotonic clocks,
relevant namespace/AppArmor settings and hashes of tracked manifests, locks,
installation policies and proof inputs. It reads the frozen fixture's three
string literals through Python's AST without executing that module.
Credential-bearing environment variables are refused without recording values.

The existing fixture qualification executes before the probe. Both negative
controls must fail as specified, and the labeled transaction-owner control
must pass. These controls are not model implementations.

`probe` requires that qualification receipt and unchanged preparation state.
It performs one real invocation of the existing root entrypoint:

```text
bun --no-env-file --config=/dev/null script/site-proof-sandbox.ts <isolated-fixture>
```

Its child receives a minimal explicit environment, the normally prepared Omni
binaries and new private XDG/config/cache/temp directories. No provider config,
provider credential or native task is created. The existing probe waits for
the native sandbox and launches `/usr/bin/true` through confinement. The launch
deadline is 240 seconds; on timeout its process group is killed and bounded
reaping takes at most another 10 seconds. Partial output and the timeout remain
evidence even if reaping fails. No second probe is attempted.

Success requires actual exit zero, the exact ready JSON record with
`providerCalls: 0`, an absolute runtime directory inside this probe's isolated
cache, and an actual `.complete` installation marker. A nonce, installed binary
or claimed readiness alone is insufficient. Only the owned temporary directory
is removed. The receipt records cleanup and the actual binary/marker hashes.

After a successful snapshot, `finalize` runs even if a later preparation step
fails. A failed snapshot retains its own initial/failure receipts. Finalization
compares the final source,
policies, manifests, locks and protection settings with the initial snapshot,
then requires the single source-bound probe and successful cleanup. It records
the workflow's literal `PREFLIGHT_FIXTURE_OUTCOME`, `PREFLIGHT_LINUX_OUTCOME`,
`PREFLIGHT_BUN_OUTCOME`, `PREFLIGHT_RIPGREP_OUTCOME`, `PREFLIGHT_OMNI_OUTCOME`,
`PREFLIGHT_GUARDS_OUTCOME` and `PREFLIGHT_PROBE_OUTCOME`. Every value must equal
`success`; missing, failed, skipped or cancelled preparation cannot be ready.

Evidence is limited to `site-task-evidence/`: preparation/control receipts,
probe stdout/stderr and hashes. Configurations, databases and private XDG
contents are not uploaded. Initial and final settings establish observed
preservation; source/workflow review separately confirms the absence of a
command that changes those protections. A green preflight proves only this
preparation and confined launch, not C02 completion or authority to run a model.

## Question and bounded native scope

Can one native Maestro session prepare its real board/card prerequisites,
delegate the isolated debit implementation to `backend`, obtain a committed
result passing seven frozen checks, request a host-validated native PR quick
review and report the observed outcome accurately?

The fixture is Python/SQLite with an initially idle, reusable connection. It
does not qualify Desktop, Relay, the illustrative FastAPI service, concurrency,
nested transactions, typical model performance, billing or human acceptance.

## Frozen execution limits

- Task: `hugr-site-debit-05`; prior attempt run: `47708735251`.
- Runtime base for capture 04: `2ed7ee4b964d79623cc377445b256ead500d9a8e`.
  The three executable references listed above identify this same base; the exact new
  capture must be pinned and reviewed before the manual launcher selects it.
- Model: `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`; no paid fallback.
- One explicit workflow dispatch, run attempt 1; no automatic rerun.
- Live command timeout: 480 seconds; maximum generated tokens per turn: 4096.
- Native seat step limits: `maestro` 32, `backend` 16, `lucy` 16, `archie` 4.
  Stop/export/cleanup have their separate bounded command timeouts; 480 seconds
  is not the whole-job duration. The manual job retains its 25-minute limit.
- The initial source, instructions and seven tests remain byte-identical to
  attempt 04. Frozen test SHA-256:
  `2e19daece59a788703ed9ecc558b2cc724bfc373db380685752a398344363629`.
- Before credential access, qualify the unchanged frozen controls. Before any
  model request, the execution harness repeats its existing credential-free
  sandbox preflight in its own isolated environment; failure stops generation.
- Ubuntu 22.04, native sandbox enabled, no AppArmor/sysctl changes or unconfined
  fallback. Only the normal prepared dependency paths may be used.

## Native execution and acceptance

1. Read project DEBIT. Only its exact initial absence permits creation through
   `board_project`, followed by a successful read of that real project.
2. Create the issue assigned to stable seat ID `backend`; use the returned
   number/reference and successfully read that exact issue with a JSON number.
3. Dispatch `task` with the returned card, `subagent_type: backend` and
   `writePaths: ["debit.py"]`. The existing fixture is already isolated.
4. Only backend edits `debit.py`. It returns the real patch/check evidence
   without committing. Maestro independently runs the frozen tests and commits
   only `debit.py` locally after they pass. No remote push is authorized.
5. Request `maestro_request_review` once with `kind: pr`, `baseRef: proof-base`,
   `headRef: HEAD`, `tier: quick` and the scoped PR text. An ordinary reviewer
   Task does not substitute for the native review path.
6. Retain complete transcripts, structured card/review identity, exact commits,
   checks, refusals and limitations. Always stop the isolated native service,
   including if export reopened it after a timeout stop.

The canonical committed diff retains the native flags:
`git diff --binary --no-ext-diff --no-textconv --no-renames <base> <head> --`.
Git failures remain unavailable evidence rather than an unchanged result.

A completed bounded example requires a real backend child and implementation,
no coordinator editing, unchanged inputs, only the authorized committed change,
seven passing checks, a host-valid native review bound to that final commit and
diff, and an accurate final summary. Job success, passing tests or model prose
alone do not satisfy acceptance. Independent assessment must inspect the
recorded evidence before the website describes a completed native task.

Except for the exact initial absent-project response, every refusal, malformed
argument, owner-only request, invalid/unfinished review, failed check or timeout
is a retained stop. The harness does not answer owner-only requests, alter the
result or repeat rejected calls. Any later attempt needs its own finite manifest
and explicit execution decision after review of the stopped result. Attempts
01–04 keep their original outcomes and immutable source identities.
