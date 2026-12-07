# Native site proof 05 — finite preparation and execution protocol

Status: prepared for independent source review and credential-free Linux CI.
No model execution or completed task is established by this source change.

### Preparation capture 02

The first preparation capture, `c6efcf0868e964426538ec781c9291635ee088f3`,
ran as `47723018487`. Source verification, frozen controls, Linux prerequisites,
normal frozen installation, ripgrep and Omni preparation passed. The inline
repository guard stopped on its own newly created `site-task-evidence/guardrails.log`
as an untracked scratch file. The separate PR guard passed. No sandbox probe,
model request, native task or review ran in that preparation capture.

Its original artifact `16017844211` is retained with ZIP SHA-256
`da3bc3a16cabb109f6858ddfc7a8cb70afa9e1a80a17caa6c95389dba6b90824`.
Capture 02 changes only the inline log's temporary destination: the guard runs
against the same source and rules while its output is written to runner temp.
An EXIT trap then copies the exact output into the evidence directory, including
on guard failure. The source gate is unchanged and no ignore or exclusion is
added. This is a new source capture with one preparation run, not a workflow
rerun or a native model attempt. Any further preparation failure is retained.

The founder authorized implementing the complete V32 website review and has
asked to resume the recovered `sitesite` work. C02 remains a bounded native
delivery proof. This protocol preserves attempts 01–04 and prepares a new
capture rather than rerunning or rewriting any previous attempt.

## Prior result and preparation basis

Attempt 04, run `47708735251`, stopped during dependency installation, before
its sandbox probe, model, implementation or review. Bun rejected eight Omni
package versions under the existing 259200-second minimum release-age policy.
That run remains a preparation failure, not an observed model failure.

The new runtime base is `96433910c3c3ba1f72f336e830d6576e1971f79a`:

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
- Runtime base: `96433910c3c3ba1f72f336e830d6576e1971f79a`; the exact new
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
