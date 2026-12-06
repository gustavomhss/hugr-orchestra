# Site proof sandbox process contract

Status: FROZEN by this introducing commit; implementation requires the lead's published release.

## Problem and scope

The concurrent `dev` commit `df262dd220f44f577a5bffcc80382fdd7f269910` introduces `script/site-proof-sandbox.ts`. The real global spawn-import gate fails on its direct `node:child_process` import in integration preview `fbe6876eb6b32763c9edee014b505d1c6954ca75` (tree `11c25cc66493d5d8a442ded4526cf69aae7bfe55`, parents cleanup `c33b7e9dcdeea20d4ed0e4b52f6b926cc3288438` and that `dev`). Correct this consumer through the existing public process service, without changing process infrastructure or the gate.

Exact write-set: this contract at `docs/architecture/site-sandbox-probe-contract.md`; `script/site-proof-sandbox.ts`; and the explicit Linux proof `packages/script/test/site-proof-sandbox.test.ts`. Deliver a separate prerequisite PR based on `df262dd`; qualify its union with cleanup `c33`, which contains the independently reviewed source/distribution dependency fix. No source edit precedes this contract's freeze.

## Frozen inputs

These bytes are identical at `df262dd` and preview `fbe6876e`:

| Path | Bytes | SHA-256 |
| --- | ---: | --- |
| `script/site-proof-sandbox.ts` | 1664 | `c7ac40e7202307dfdeac3d88841bdbf7a83ae7e22d2bd4dcbc5d3aca8a6c540a` |
| `script/site-task-proof-04.py` | 24033 | `84fdb38b50810f19d5368d802eaed6c1d3e61b92352a9b274d3b431c4b692e0e` |
| `.github/workflows/site-task-proof.yml` | 3272 | `e20a3d1365db875939d6376990faef0e3f17f83a13b00d768981b714f34e4faf` |
| `packages/core/src/process.ts` | 14691 | `d41fe1225e995181eb9db1ffb5baba21236050843f7f12363aefbdeb22ee658a` |
| `script/spawn-allowlist.json` | 4984 | `2131adbaf9b4d012543c3e5cbd6c112397cb86a876d30ba6b83f1215cf898278` |

The probe's original Git blob is `ce0523d0b6d7fc7b8d37a7f5b9367c7e3acb58b2`. The workflow's immutable capture `83f7f4e32e1c0c136566e48f8132c6c2bcaa1172` stays unchanged; this correction does not rewrite or rerun that historical proof.

## Requirements and implementation

| FR | Preservation requirement | DP |
| --- | --- | --- |
| FR1 | The probe executes through the sanctioned process boundary. | Import public `@orchestra/core/process` and `@orchestra/core/effect/layer-node`; use `AppProcess.Service.run` with `ChildProcess.make`, provided by `LayerNode.compile(AppProcess.node)`. Retarget existing sandbox imports to their public exports; no new adapter or export. |
| FR2 | The credential-free confined `/usr/bin/true` preflight preserves the caller's decision. | Keep validation, runtime readiness, confinement, exact argv, cwd, sanitized environment and scope lifetime; record normal exit outcomes and let typed execution failures remain failures. |
| FR3 | Acceptance proves the real consumer and the unchanged global policy on the integration. | Execute the actual probe in Linux CI, then the existing full gates and typechecks with immutable parent/delta attribution. |

Matrix, rows FR1–FR3 and columns DP1–DP3: `[X O O; X X O; X X X]`. Order: replace the consumer through its public dependency; preserve its decision semantics; qualify that integration. No loader, process wrapper, fallback, gate exception, dependency, manifest or workflow change is authorized.

### Observable invariants

- Missing fixture directory and any non-empty `OPENROUTER_API_KEY` are refused before readiness or process execution. The probe performs zero provider calls and no task work.
- Retain `ToolSafetySandboxRuntime.ready()` and its blocked result, then `ToolSafetySandbox.confine({ command: '/usr/bin/true', args: [], cwd: directory, env: process.env, acquire: false })`. Do not add an unconfined fallback or change sandbox policy. The Effect scope remains alive through child completion.
- Execute the returned command and args verbatim, with the same cwd and `confined.env`, explicitly `extendEnv: false`, `stdin: 'ignore'`, `stdout: 'pipe'`, `stderr: 'pipe'`. Pass the existing `{ requireCompleteOutput: true }` run option, without introducing an output cap. Forward the resulting stdout/stderr bytes to their original streams before the probe's final JSON. The only intentional I/O change is buffering those streams until normal completion; no shell, argv rewriting or environment merging.
- Normal exit zero retains `{ status: 'ready', runtime, probe: '/usr/bin/true', providerCalls: 0, exitCode: 0, signal: null }` and process exit zero. Other normal exit codes retain `blocked`, the actual exit code, and `signal: null`, with nonzero process exit.
- Spawn failures and signal termination use the existing typed `AppProcess` failure, exit nonzero and never declare readiness. Do not invent a signal, convert a signal to a normal exit code, or parse failure text. This intentionally normalizes failure diagnostics: the old signal JSON is not guaranteed. The unchanged Python caller rejects every nonzero/timed-out subprocess before reading JSON; only exit-zero output is parsed for `status == 'ready'` and `providerCalls == 0`.
- Core process/spawner/sandbox source, native Omni, the four original manual-proof inputs except this consumer, immutable capture, credentials, model authority, retry policy, dependency-age policy, setup actions, locks, allowlists and every gate remain unchanged. Do not dispatch the credentialed manual workflow.

## Independent qualification and completion

1. Two reviewers compare the exact write-set, pins and preservation against this freeze before publication. Static source inspection is not execution evidence.
2. Add a normal Bun `.test.ts` proof, selected on Linux for this delivery. It invokes the actual CLI as the Python caller does (`bun --no-env-file --config=/dev/null <absolute probe> <fixture>`), from isolated temporary fixture/XDG directories, through a subprocess with a bounded timeout. CI's existing sandbox-dependencies and omni-binaries steps provide prerequisites. No mocking readiness, confinement, process services, binaries or registry; no skip on the selected Linux lane; an explicit non-Linux skip is permitted for other platforms. Require the real ready record, exit zero, exact normal-exit fields and providerCalls zero. Keep the existing missing-directory and credential guards byte-identical; no synthetic success or new authority is introduced. Remove only test-owned temporary files.
3. Run that proof through the existing Linux `test-ci` workflow against the composed integration; selected proof absence, skip, timeout or failure blocks acceptance. Keep immutable parent/tree/request attribution. The test's own timeout may cover the existing 240-second readiness bound; no production timeout or caller change.
4. Run the existing full spawn-import gate (zero new or stale sites), skill inventory, boundaries, guards, Godfile and existing typechecks against the final composed candidate. Prove unchanged source/artifacts after qualification. The unchanged native/skills results remain attributed to `c33` with independent input equality; do not relabel them as newly executed on this candidate. No native rerun is required solely by this root consumer correction.
5. Before merge, require the product tree to equal the qualified integration and recheck target ancestry. Merge the prerequisite first, then the cleanup only after its final union is qualified. No manual-proof execution or acceptance is claimed from this credential-free probe.

Rollback is atomic: revert the consumer and its explicit proof together. The original gate failure then returns honestly; never compensate with an allowlist entry, approval environment or weaker gate. The contract remains as the decision record.
