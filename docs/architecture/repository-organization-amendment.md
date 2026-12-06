# A1: packaging boundary and uncached inventory gate

Status: **FROZEN by the commit that introduces this amendment.** Implementation starts only after the lead
publishes and releases that commit. Independent architecture review accepted this scope. It extends the
[organization contract](repository-organization-contract.md), frozen in
`41067c32fb34ac0d9a30c12995546b2397114c36`. I1–I7 and the [baseline commitments](repository-organization-baseline.json)
remain in force. Only the changes enumerated here extend that contract's write-set.

## Why this amendment is needed

The integrated boundary gate reported two unledgered R5 imports: `native/omni/bindings/node/npm/pack.mjs` and
`verify.mjs` import `../../../scripts/vendor-conpty.mjs`, leaving the registered Node package root. Both consumers,
the helper, the checker and the module registry have identical bytes at the frozen source baseline and the
observed candidate. They are preexisting source defects, not relocation deltas. A replay on a detached worktree at
`f304b55e13bb44b79217986ac679260420769e91`, using the real boundary runner with
`--scope native/omni/bindings/node --base origin/dev`, exited 1: 52 files, 2 violations, 2 new, 0 ledgered, 0 stale.
It reported exactly these two R5 imports. The integrated full gate reported 91 violations, 89 ledgered, 2 new,
0 stale. The scope was only for baseline diagnosis; final acceptance requires the complete composed gate.
Candidate/baseline receipts must retain their exact source SHA, command, scope and results.

The skill inventory must also execute directly in the existing Linux repository gate. A cached package test can
otherwise miss a newly tracked `SKILL.md` under a previously unknown root outside that package's inputs.

## Independent mechanisms

| Functional requirement | Design parameter |
| --- | --- |
| FR1: npm packaging stays within its registered source boundary and retains standalone behavior | DP1: relocate the single packaging helper and retarget its three consumers (A1a). |
| FR2: every tracked skill is classified on each repository-gate run | DP2: invoke the existing inventory check directly outside Turbo (A1b). |
| FR3: required qualification results are attributable to the exact composed candidate | DP3: record a child snapshot containing only declared qualification files and execute the real gates (A1c). |

| | DP1 | DP2 | DP3 |
| --- | --- | --- | --- |
| FR1 | X | O | O |
| FR2 | O | X | O |
| FR3 | X | X | X |

FR1 and FR2 are independent; FR3 is **decoupled after both**. Freeze this amendment, implement A1a and A1b,
then qualify their composed candidate. The helper's producer and all three readers change atomically.

## Frozen source inputs

All hashes below are SHA-256 of exact Git blob bytes at `f304b55e13bb44b79217986ac679260420769e91`. Reconstruct each
input with `git --no-replace-objects cat-file blob <revision>:<path>`; no working-tree normalization applies.

| Path under `native/omni/` | Bytes | SHA-256 |
| --- | ---: | --- |
| `scripts/vendor-conpty.mjs` | 3610 | `9f5b89278dc14d2237f4f4d5e7f4fc0fd5d3880db8483fae3a426fd60fc16fae` |
| `bindings/node/npm/pack.mjs` | 13163 | `6d5d7f251ee262e85ffbdaf61400e490e0599d54669ca1dab26c22b65d5d2548` |
| `bindings/node/npm/verify.mjs` | 20494 | `26474bef8639a7528fd552a13a671892304287397a5fa1639d6269a4983c161f` |
| `scripts/build-artifacts.mjs` | 14528 | `8b2be00583b12e616cf171c1a7d13c084c2701def304ceead609d9aa68a5a909` |
| `scripts/vendor-conpty.json` | 1590 | `39e4e5db0296d5f974e355e7e1aa5b5ee14c98def01f9beabeb3aaaad1431f0c` |
| `scripts/vendor-conpty.ps1` | 3635 | `40181690580f9619abaa03d17c94a9782ff5a23859218dc096364c81b319a70d` |

Additional extension inputs: `native/omni/scripts/artifacts.node-smoke.mjs` has SHA-256
`c33de4592238d186d543875fe458befa84db737fbd9e39fe181f1d9ba9eeb316`;
`.github/workflows/test.yml` has SHA-256 `75afc501c506182294816cb0a011259af7fc2e17a130a8ba81ba2e201793e0d6`.

## A1a — one packaging helper, preserved standalone behavior

The helper belongs beside its npm packaging consumers. Move its single implementation from
`native/omni/scripts/vendor-conpty.mjs` to `native/omni/bindings/node/npm/vendor-conpty.mjs`.

| File | Exact permitted substitution |
| --- | --- |
| Relocated helper | Pin URL `./vendor-conpty.json` → `../../../scripts/vendor-conpty.json`; root URL `../` → `../../../` |
| `bindings/node/npm/pack.mjs` | Helper import `../../../scripts/vendor-conpty.mjs` → `./vendor-conpty.mjs` |
| `bindings/node/npm/verify.mjs` | Helper import `../../../scripts/vendor-conpty.mjs` → `./vendor-conpty.mjs` |
| `scripts/build-artifacts.mjs` | Helper import `./vendor-conpty.mjs` → `../bindings/node/npm/vendor-conpty.mjs` |

For any physical Omni root R, both layouts must resolve the pin to `R/scripts/vendor-conpty.json`, the helper root
to R, and the Windows stage to `R/dist/omni/<id>`. This applies when R is `native/omni` within Orchestra and when R
is the root of the standalone mirror. `checkoutSource()` continues to report the actual Git HEAD/tree and Omni
subtree and to reject a mismatched `HUGR_PROOF_HEAD`.

These are the complete active code consumers. Keep all exported names, verification bodies, assertion messages,
package/signature/license pins, CPU mapping and staged-binary checks unchanged. JSON and PowerShell bytes stay
identical. Package versions, explicit npm file lists, optional dependencies, CLI paths and mirror logic stay
identical. The helper remains source tooling outside the shipped npm file list. No wrapper, duplicate helper,
new package, waiver, ledger entry, scanner exclusion or checker alteration is allowed.

Extend the existing `native/omni/scripts/artifacts.node-smoke.mjs` only for the relocation proof. Use actual helper
source and pin bytes in isolated Git fixtures for both layouts, import through Node, compare the exported names,
and exercise real Git source identity and the wrong-head refusal. Exercise real `pack.mjs` importability and the
existing artifact controls. Verify resolved pin/stage paths against fixture paths; synthetic fixtures establish
source resolution and rejection behavior, not native Windows execution, binary signatures or release acceptance.

## A1b — direct Linux inventory gate

Add exactly one step to `.github/workflows/test.yml` beside the existing repository gates:

```yaml
- name: Check skill inventory
  if: matrix.repo_gates && runner.os == 'Linux'
  run: bun script/skill-inventory.ts --check
```

Run it outside Turbo so unknown roots, missing sources and stale generated catalog content fail independently of
package-test cache hits. Preserve the existing workflow, triggers, matrix planning, runners, permissions, cache
policy, timeouts and failure propagation. This is the sole amendment to W2's original no-workflow-edit rule.
It does not authorize dispatching the cross-platform epic workflow for this Linux-only qualification.

## A1c — qualification snapshots

The lead may add a temporary `packages/script/test/repository-qualification.test.ts` only to a `ci-run-linux-*`
child snapshot to invoke existing required package typechecks and repository gates when they cannot complete in
the local environment. The final product candidate must not contain this wrapper. The child retains the candidate
as its sole parent; its complete delta is the wrapper and the existing `.ci-run.json` request metadata.

Record the parent candidate SHA, child SHA, exact wrapper path/bytes/SHA-256, complete parent-to-child diff, selected
commands, working directories, exit codes and run/job URLs. The wrapper executes the real gates, propagates every
nonzero status and changes no checked source, assertion, compiler configuration, gate implementation or workflow
deadline. Any required materialization or mutation by an existing gate must be recorded and checked separately;
an unexplained source delta invalidates reuse for the parent. Distinguish tests of the snapshot from claims about
the parent: attribution requires that only the declared qualification files differ.

## Acceptance and stop conditions

1. Independent review proves the five exact locator substitutions above and the helper move; function bodies,
   JSON/PowerShell pins, npm payload declarations and both retained evidence scopes remain unchanged.
2. Linux CI runs the existing artifact smoke suite with both layout proofs. Expected exported names are
   `conptyFiles`, `conptyMode`, `checkoutSource`, `verifyConptyFiles`, `verifyConptyArtifact`, `readConptyArtifact`.
   Source identity and negative controls must execute, not merely import a test or inspect source strings.
3. The direct inventory command passes on the composed candidate. Existing inventory negative controls establish
   refusal of unknown roots and stale output; inspection proves the workflow calls the command outside Turbo.
4. The full boundary gate reports neither of the two R5 imports, no replacement violation and no added ledger
   entry. W5's removed R7 remains removed: the expected frozen-base remainder is 89 ledgered exceptions.
5. The original contract's applicable tests, typechecks, guards, source-less skill loading and preservation gates
   still pass on the exact composed candidate, with any snapshot attribution recorded as above.

No release, registry publication, native build or macOS/Windows qualification is claimed by these source-tooling
checks. A missing consumer, additional production-byte change, pin drift, changed workflow behavior or unexplained
snapshot delta returns to the lead for review before the scope expands. Record baseline failures separately;
neither a baseline failure nor an interrupted local typecheck permits weakening a required gate.

Rollback restores the helper's original location and URLs together with all three consumer imports atomically.

## A2 — Lucy's guide locators follow the canonical module unit

Status: **FROZEN by the commit that introduces this section.** The guide edit starts only after the lead
publishes and releases that commit. A1 above and all other organization invariants remain unchanged.

The existing `modules/maestro/coordination/test/v2-guide.test.ts` enumerates units below `apps`, `packages` and
`modules`. A directory containing only directories is a group whose direct children are units. The Git tree at
`ac076778f53f2e7cf28a1c57b7d93dda90d2f5e7` contains only `archie`, `backend`, `jimmy`, `lucy` and `team` directories
under `modules/specialists`. Consequently the relocated Lucy unit is `modules/specialists/lucy`. The intermediate
guide names `modules/specialists/lucy/skills`, so its `covers` value cannot match the existing unit enumeration and
the Lucy unit is uncovered. This is a source-inspection finding; no local test result is claimed.

The sole edited source is `modules/maestro/coordination/playbooks/maestro-orchestra/agents/team/SKILL.md`.
Preserve its mode `100644` and all bytes except these two exact substitutions:

| Locator | Intermediate value | Approved value |
| --- | --- | --- |
| Lucy member in `covers` | `modules/specialists/lucy/skills` | `modules/specialists/lucy` |
| Lucy section heading | ``## `modules/specialists/lucy/skills` `` | ``## `modules/specialists/lucy` `` |

| Guide state | Immutable source / Git blob | Bytes | SHA-256 of exact blob bytes |
| --- | --- | ---: | --- |
| Original baseline | Commit `f304b55e13bb44b79217986ac679260420769e91`; blob `ded1689c6a5e6dc435716e8c87a836e33e7ecfc7` | 8163 | `be586cbb626680b77708c7938460995cee44110dda3165f4a36205f3602ca905` |
| Intermediate W1 guide | Commit `ac076778f53f2e7cf28a1c57b7d93dda90d2f5e7`; blob `a2e6fda6271a7e8944393a9b8d581f507fb530c9` | 8163 | `7ec7b95686ec111d2165d46293d741a96378bfe27d279dce89313b02010ae0ba` |
| Approved result | Expected blob `20566e9e841f04ea72c8eb616dd7778ba1f7b4f7` | 8149 | `2f40cce892d7d2cb9fabb9f169b32181cb0dae158792242bf98dd0d52e555f31` |

Against the original baseline, the final guide still has exactly four locator substitutions: two occurrences of
`packages/jimmy-specialist` become `modules/specialists/jimmy`; two occurrences of
`packages/lucy-specialist/skills` become `modules/specialists/lucy`. All other guide bytes remain identical.
This refines only the Lucy destinations in W1's approved guide exception. The authored Lucy skills stay at
`modules/specialists/lucy/skills`; their bodies, source resolver, discovery, grants and packaged payload remain
unchanged. No unit enumerator, assertion, coverage rule or other test is modified.

Acceptance requires independent exact-byte comparison against both pinned guide blobs and the unchanged
`v2-guide.test.ts` in Linux CI on the composed candidate. The final Maestro payload digest changes only for this
approved locator correction; the frozen non-Maestro payload and all other skill bodies stay identical. Rollback
of A2 restores the intermediate guide blob together with its declared qualification status.

## A3 — check the binding's existing package-name helper

Status: **FROZEN by the introducing commit; implementation awaits the lead's published release.** The lead publishes this section in a separate
freeze commit after independent review. A1, A2, I1–I7 and all runtime/payload preservation commitments remain
unchanged. This amendment extends the checker observation scope; it creates no ignored source or waiver.

### Evidence and frozen inputs

The automatic Linux jobs [Omni service](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47692652164/job/146218484260)
and [Omni release](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47692652166/job/146218526354) both checked out
`4638608350ad350d38fe07de08d9cf52bd3ba0e9`. Both passed the existing surface-check fixture suite, then the real
`binding surface` command exited 1 with exactly one violation:
`bindings/node/index.js:4: loads another local file, which this check does not read`.
The loader already requires `./npm-names.cjs`; the checker reads only `index.js` and therefore refuses it.
The shared names helper is separate from A1's packaging provenance helper.

The following exact Git bytes are identical at source baseline `f304b55e13bb44b79217986ac679260420769e91`, the
observed failed CI revision and composed candidate `ed5361426b4dc9c7f80a0b352f2580ea405e2c71`:

| Path under `native/omni/` | Bytes | SHA-256 |
| --- | ---: | --- |
| `bindings/node/index.js` | 19854 | `b4637d8b5151b7de1363fc4a6ca87a6e2973a8c507b9d1ef4b766c8fb8074e3d` |
| `bindings/node/npm-names.cjs` | 376 | `9691e63e9ad37a9d20408da70626156ac3673cf28798b26d7807136f4da8c164` |
| `scripts/surface-check/binding.mjs` | 13134 | `a35a1ed20be3057603c1b49a84d4f95dcd9c0f7c101cb825a044b819772a71b2` |
| `scripts/surface-check/surface.test.mjs` | 24283 | `028c0d670e87065c36c9d35be94ab079655f5f1d3d8dfd1df77da32056a33c8d` |
| `scripts/ci.mjs` | 12957 | `c592a972eac64a929a27bc77a2c0eb23fbc494c820555f50bda462ff7df18f26` |

The authorized local diagnostic replay used the exact command from `ci.mjs`,
`node scripts/surface-check/binding.mjs`, with working directory `native/omni` in both the detached baseline
worktree and the composed candidate. **Both exited 2**, reporting
`CANNOT READ bindings/node/Cargo.toml: cargo cannot be started to read it (ENOENT)`.
Cargo is absent in this executor. These runs establish tool unavailability, not a local reproduction of exit 1.
No test suite, substituted Cargo output or simulated dependency manifest was used.

### Required outcome and bounded mechanism

| Functional requirement | Design parameter |
| --- | --- |
| FR1: the existing binding JavaScript is observed without changing runtime or allowing process control in the binding | DP1: the explicit two-file JavaScript read scope and one checked literal edge described below. |
| FR2: qualification distinguishes safe helper sharing from unread code and process/timer drift | DP2: additions to the existing surface-check fixture suite, followed by the real checker on Linux. |

| | DP1 | DP2 |
| --- | --- | --- |
| FR1 | X | O |
| FR2 | X | X |

Verdict: **decoupled by order**. Implement the fixed scope and edge atomically, then qualify it with independent
negative controls. The complete implementation write-set is `scripts/surface-check/binding.mjs` and
`scripts/surface-check/surface.test.mjs`, both under `native/omni/`.

The JavaScript scan reads exactly `bindings/node/index.js` and `bindings/node/npm-names.cjs`. Apply the existing
`JS_DENIED` and `JS_COMPUTED` checks to both complete files, with file and line diagnostics. Both are required
inputs: an unreadable or missing helper exits 2. The sole permitted local edge is the literal
`require("./npm-names.cjs")` from `index.js`, or its exact single-quoted spelling, with no whitespace inside the
call. Preserve and apply the existing `JS_COMPUTED` expression unchanged; its preexisting whitespace behavior is
outside this amendment. Recognize the complete literal call, including its closing parenthesis; a prefix match must not
admit concatenation or another argument. No template, computed argument, alternate path, other local import or transitive helper import is
admitted. Inspect every occurrence: a permitted require beside a forbidden local import on the same line must
still fail. Do not suppress a line, skip helper contents or broaden the existing loader's runtime behavior.

Preserve the existing JavaScript prohibited spellings, Rust/FFI checks, Cargo dependency policy and parser,
unreadable-input handling, exit-code convention and every existing negative assertion. Update scope comments
truthfully. The fixture may add the real package-name helper's bytes without changing the existing three-line
index fixture or its diagnostic line expectations. Add positive coverage for the one checked edge, and refusal
coverage for missing helper, prohibited process and timer operations in the helper, computed helper imports,
helper-local/transitive imports, concatenation of the permitted path, and permitted plus forbidden local imports on the same line. Cases must invoke
the real checker; do not reproduce its matching logic in tests.
Respect Omni's existing 400-physical-line limit: the test file starts at 384 lines. Use a compact, readable
data-driven case block; do not delete existing coverage, waive the size gate or add a second suite/runner.

### Baseline diagnostic and acceptance

The lead may create one diagnostic `ci-run-linux-*` child with **baseline commit
`f304b55e13bb44b79217986ac679260420769e91` as its sole parent**. Its entire delta is `.ci-run.json` and
`packages/script/test/repository-qualification.test.ts`. This temporary wrapper runs the real binding command
with real Cargo on Linux, using Omni's existing rustup preparation for its declared toolchain when needed.
Record that preparation and its result without changing manifests or lockfiles. The wrapper records source SHA/tree, complete delta, wrapper bytes/hash, command/cwd, stdout/stderr
and exit status, and verifies no checked source changes. Its expected result is the single observed exit-1 local
import refusal; it is a reproduction of a baseline failure, never a green product qualification. Missing Cargo,
another failure or no violation fails that diagnosis and requires investigation. It may run while implementation
proceeds after this section is frozen. This baseline exception does not relax A1c's attribution rules for the
final product candidate.

Acceptance requires unchanged loader/helper bytes and npm payload declarations; all existing and added
surface-check cases green on Linux; and the real `node scripts/surface-check/binding.mjs` green on the final
composed candidate with real Cargo. The automatic Linux Omni jobs must progress past the binding surface step;
their later failures, if any, remain separately visible. Required organization gates and source preservation
checks still apply. No runtime source, workflow, dependency, ledger, exclusion or unrelated checker is changed.

Rollback reverts the checker scope change and its added fixtures together. An additional reachable source,
changed runtime byte, lost negative control, unexpected baseline result or any required unavailable gate returns
to the lead before expanding this scope. Freeze and implementation remain separate commits.

## A4 — keep the skill inventory library inside its owning package

Status: **FROZEN by the introducing commit; implementation awaits the lead's published release.** The [Linux qualification job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47692954802/job/146219388850)
executed snapshot `05ad0e4aa9cc19b856b416c69d05282245ecf40f`, sole parent
`f65764dd005bddfd846b9d8040b9cd08979d8294`, with A1c wrapper SHA-256
`476db22a3fb75692793b5a484e571054f72744d906976ab4a37f1f5cd0543430`.
The complete boundary gate exited 1 for W2's new test import:
`R5 packages/script/test/skill-inventory.test.ts ../../../script/skill-inventory: relative import leaves packages/script`.
This is introduced boundary debt in W2, not a baseline defect. Passing fixture tests and five typechecks did not
qualify that snapshot globally. The existing ledgered archive-inventory test edge is not permission to add another.

Frozen inputs at composed source `ed5361426b4dc9c7f80a0b352f2580ea405e2c71`:

| Path | Bytes | SHA-256 |
| --- | ---: | --- |
| `script/skill-inventory.ts` | 9467 | `5525c58ff05f4992efa73658e4d10ce5d2b210baaa42fa9cd436a2ca5b4a8edf` |
| `packages/script/test/skill-inventory.test.ts` | 6510 | `32bbfd6cbfd246015401e7bf06068d6d417265602c57a3c5c9f6be9753539ca9` |
| `script/skill-source-registry.json` | 4627 | `f143ca54ce810820db3599ee429fadf4cb3894d60a5910e0a885bffd5465d1c3` |
| `docs/architecture/skills.md` | 5217 | `3c8b32ff43658b43af58c117bd1e650f4f253a217c1f3d0dab53ed424b82c9b2` |
| `packages/script/package.json` | 1056 | `4d8a777e2ec706cb81a8623c28d7821e560b34e10364396328ebf75e7ea226f5` |

| Functional requirement | Design parameter |
| --- | --- |
| FR1: inventory behavior remains identical while its test stays inside its package boundary | DP1: move the existing library to `packages/script/src/skill-inventory.ts`; retain the root CLI adapter. |
| FR2: the CLI still selects its own repository from any caller directory | DP2: preserve its root expression and qualify the adapter through a real subprocess from an unrelated fixture. |

| | DP1 | DP2 |
| --- | --- | --- |
| FR1 | X | O |
| FR2 | X | X |

The ordered move and adapter proof are one bounded transaction. The complete write-set is the new library,
`script/skill-inventory.ts`, and `packages/script/test/skill-inventory.test.ts`.
Move existing imports, types, constants, three public functions and private helpers without changing their bodies,
diagnostics or rendering. Only `catalogPath` gains an export on this internal module so the adapter does not copy
its locator. The root adapter imports that library and re-exports its existing three public functions for
compatibility. Preserve its complete `if (import.meta.main)` block: arguments, errors, stdout, writes and
`path.resolve(import.meta.dirname, "..")` retain their current semantics. The library continues to receive its
directory explicitly; its new location and caller cwd never become root discovery inputs.

Change the test's import to `../src/skill-inventory`; retain all existing assertions. Add one real Bun subprocess
calling the absolute root script with `--check` from a foreign temporary Git fixture that has no catalog. It must
exit 0 with the real repository's current-catalog output, proving the public CLI's root resolution. No fake CLI,
copied implementation or runtime skill registration is introduced.

The registry and generated catalog remain byte-identical. Package manifests, exports, `src/index.ts`, dependencies,
Turbo inputs, workflows, ledger and checkers remain unchanged. The existing `$TURBO_DEFAULT$` covers the new package
source; the exact root CLI input and A1b's direct check remain. Acceptance requires the focused inventory tests,
Script typecheck, direct catalog check, and complete boundary gate with no new/stale entry and the unchanged
89-entry ledger. Rollback restores library, adapter and test import together; no runtime or skill-tree migration
is involved.

## A5 — read the complete Git inventory in the godfile gate

Status: **FROZEN by the introducing commit; implementation awaits the lead's published release.** The same Linux qualification job's godfile command exited 1
with `spawnSync git ENOBUFS (stdout or stderr buffer reached maxBuffer size limit)`; its recorded stderr was
2,259,516 bytes with SHA-256 `19448d8354621ff67c1d16faa5bdca7b1b36683b6f124fa5538f5e71bdbbac7c`.
The failure occurs while collecting the file list, before the gate can apply its size policy.

The real static command `bun run script/godfile.ts --base origin/dev`, executed with Bun 1.3.14 in the detached
`f304b55e13bb44b79217986ac679260420769e91` worktree with `origin/dev` at that same revision, also exited 1 with
ENOBUFS at `runGodfileGate`'s Git listing. The worktree remained clean. An independent Git invocation of
`ls-files -co --exclude-standard -z` exited 0 and returned all 22,153 members: 1,519,670 bytes, exact NUL-output
SHA-256 `c84ddd1608d967473028fc348f5cddafe3b7f06ea3c176eea571a7f141fce6e6`. The real output exceeds the helper's
default one-MiB buffer. No test suite was run locally and no output was truncated to obtain a pass.

These inputs are byte-identical at that baseline and composed source `ed5361426b4dc9c7f80a0b352f2580ea405e2c71`:

| Path | Bytes | SHA-256 |
| --- | ---: | --- |
| `script/godfile.ts` | 7801 | `ff0bc0481377f98b235ff7f72dbee63579ce73f787884392a52c6878ad6266eb` |
| `packages/core/test/godfile.test.ts` | 14186 | `ffa7b23ffad8cfd58dc34b18d4e2f10c0315a6a6964761727dd19e1b3cb6ab2d` |
| `godfile-waivers.json` | 22000 | `9b5bc4f943cf6710d3d2814846034a817da10aed636cdb196cdf335e0084e28d` |

| Functional requirement | Design parameter |
| --- | --- |
| FR1: the existing size policy sees the complete repository inventory | DP1: set `maxBuffer: 64 * 1024 * 1024` on the existing Git helper's `execFileSync` call. |
| FR2: qualification observes violations beyond one MiB and among untracked source files | DP2: a real Git fixture with independent list-size/position observations and the existing gate. |

| | DP1 | DP2 |
| --- | --- | --- |
| FR1 | X | O |
| FR2 | X | X |

The complete write-set is `script/godfile.ts` and `packages/core/test/godfile.test.ts`. The sole production change
is that finite buffer option. Keep UTF-8 decoding, stdio, every Git argument, rename detection, merge-base logic,
filters, error handling and waiver policy. `TARGET_LOC=500`, `HARD_LIMIT_LOC=750` and all waiver bytes remain
unchanged. Exceeding the new buffer still fails; never consume or accept partial output.

Extend the existing test/cleanup fixtures with a real tracked NUL file listing exceeding one MiB, using moderate
path lengths. Observe its complete size and final tracked `zz-tail.ts` position through independent Git output,
then invoke the actual godfile function. A new tracked tail file and an untracked source file each contain 751
physical nonblank lines; both must be reported, and the complete source count must match the fixture. Preserve
all existing cases, use no mocked Git output, and leave temporary data outside the repository.

Acceptance requires the existing Core godfile suite plus the new regression on Linux and the full godfile gate
passing on the composed candidate. A4's boundary correction, A3's checker proofs and all original preservation
gates remain independent requirements. Rollback reverts the buffer option and its regression together. No file
limit, exclusion, waiver, workflow or unrelated Git consumer changes under this amendment.

**Protected-path delivery prerequisite.** `script/guards/rules/protected-paths.toml` protects `script/godfile.ts`;
the `guardrail-usage` skill requires review by an authorized reviewer and forbids approval of one's own PR.
Prepare A5 separately on `godfile-inventory`, based on `f304b55e13bb44b79217986ac679260420769e91`, with only its two
implementation files and a link to this published freeze. Finish its concrete diff and qualification evidence
before requesting the user's authorized review. Report any pending `protected-paths` refusal explicitly; no agent
self-approves, applies an approval label or simulates approval through the environment.

The existing Omni service workflow's Change guards step does not inject approval labels. Therefore do not add
A5 as a new protected-path diff to the organization PR. After authorized review and acceptance of the prerequisite
PR, integrate it through ancestry before final organization qualification. Do not change a workflow or rule to
route around this dependency. A3 and A4 may proceed independently while that review is pending.

## A6 — separate the checkout dependency graph from the npm distribution manifest

Status: **FROZEN by the introducing commit; implementation awaits the lead's published release.** This is a bounded ownership correction under W6, not a
package release. The source is the clean integration preview
`bd71ae80393e94f2f1df3d6f7c8d93013a6000d3`, tree `2618f401f8fa9b780178084c37016422fac26548`, with parents
`f50920c2e2b3b90905d9852c2c0c838e47ebc551` and `8e4b0cd98dd894dac5f1130387b5b2dfaf216bd2`.

### Observed problem and scope

The root explicitly owns `native/omni/bindings/node` as a workspace. Core and Desktop depend on its
`workspace:*` identity. Its current manifest also declares the eight public native optional packages at `0.1.0`;
`bun.lock` mirrors those declarations without resolved package entries for them. Thus installing the source
workspace asks the registry for distribution binaries, even though the canonical CI action builds/restores the
owned Cargo binaries and Core configures that exact addon/supervisor pair before importing the binding.

Six preview qualifications stopped in Setup Bun before their tests. Example: run `47701610791`, job
`146246697703`, Bun `1.3.14` (`0d9b296a`), `--frozen-lockfile`, eight minimum-release-age errors. Primary npm
metadata places all eight publications before both the earlier passing install and these failures. The exact
cause of the observed 23-versus-35 resolutions is unproved. At that Bun revision, the cached exact-version
minimum-age branch logs the observed error without the optional-dependency handling used by another resolution
branch; this explains a feasible failure path, not the missing original cache history.

Keep Bun, minimum-release-age policy and the canonical install action unchanged. The correction makes source
ownership explicit; it does not admit newer third-party packages. A version upgrade, allowlist, optional-omit
flag, altered registry/clock or artificially prepared cache would not establish this ownership boundary.

### Frozen inputs

The first nine rows are existing write-set inputs. The new public manifest must be a byte-for-byte copy of the
first row, mode `100644`, Git blob `c7429eec3a06fe0b5c7fc39cdc78fe03864c9d36`, before any packaging occurs.

| Path | Bytes | SHA-256 |
| --- | ---: | --- |
| `native/omni/bindings/node/package.json` | 1322 | `5d9c26a8559231016a37e2fe46ac98544909bf7ea505c0e25e95822b8725ad17` |
| `bun.lock` | 498465 | `9bb98a9aa70c526803d88e93033eb37a646de0d5dea7590c0b2a76bd7c0dd37f` |
| `native/omni/bindings/node/npm/pack.mjs` | 13148 | `6e9962e3138c3bc745cb962380132e53d96ead81f3a65570392e542d4802c2fa` |
| `native/omni/scripts/artifacts.node-smoke.mjs` | 10172 | `3803da67fb5e6ae4ef47553632c32af0207d6a90bdc233bbf8b44df333f8f055` |
| `native/omni/scripts/registry-preflight.mjs` | 4265 | `8ae9becf4b5a0534b45cb2a6910520175b3ed17637985d74323f3bbcae33694e` |
| `native/omni/bindings/node/npm/README.md` | 17563 | `bb06428256035f3756a5223f2925b68ebfeec293ddfc0f360baa67dafff52b2c` |
| `native/omni/RELEASING.md` | 15884 | `05d767add9feed65ad97294e6b97eaaf2fd69ae7f0820647a768e5dddc09a883` |
| `native/omni/skills/omni-release/SKILL.md` | 7962 | `3d7e44176598f5407ec43385710a7c49ea283b2bacd0f8b800167c2abade99e3` |
| `native/omni/skills/omni-release/references/new-target.md` | 2961 | `a95c53273447adcf846a554e6ac34e95df0fd354a9b740dc5b1aa48f306890d5` |

The independent public golden is the real POSIX artifact `16008173161` from release run `47697949075`, attempt 2,
head `f50920c2e2b3b90905d9852c2c0c838e47ebc551`. Its ZIP SHA-256 is
`8c20fb2375bceb5fd627f3a0c6e1c8cd4a2dc7cfc62211b57b8618c0bd5207a3`; main tarball
`dist/npm/tarballs/hugr-omni-0.1.0.tgz` SHA-256 is
`be88dc829af07065457ad514c1491ac31bfd7f180cd803eb8eedfa7acf01aee4`.
It has exactly 16 regular members. Its `package/package.json` is 1,437 bytes, mode `0644`, SHA-256
`a85fbd2f778007c1d4e9e05458e4652b656800a9b3131d12739a9656a67ec18f`.
The complete member commitment is `930bb875d9c018a7daf45ab5c09c91c467d60f3b0b76176a407023bf1c8960f9`:
for each member sorted by path, concatenate `path NUL octal-mode NUL sha256(content) NUL decimal-size LF`,
with modes spelled `0o644` or `0o755`, then SHA-256 the UTF-8 bytes. Reconstruct and compare the full sets from
the retained ZIP; do not accept a manifest that omits extra members. This is an external acceptance reference for
this candidate, not a permanent test that prevents a future authorized version change.

### Functional independence and order

| Functional requirement | Design parameter |
| --- | --- |
| FR1: installing the owned workspace does not resolve its own published native binaries | DP1: private checkout manifest and matching lock workspace entry, retaining the local package identity. |
| FR2: the public package keeps every existing field and all eight native optional dependencies | DP2: byte-preserved public manifest in `npm/package.json`, with one lazy packer validation of checkout/public coherence and the independent platform-matrix assertion. |
| FR3: release preparation and receipts observe the correct manifest without changing source provenance | DP3: retarget public-registry observation and contributor instructions; keep source and installed hashes tied to their actual bytes. |
| FR4: acceptance observes both real installation paths and the exact public payload | DP4: producer mutation controls, real canonical packaging/install evidence and independent golden comparison on the composed candidate. |

| | DP1 | DP2 | DP3 | DP4 |
| --- | --- | --- | --- | --- |
| FR1 | X | O | O | O |
| FR2 | X | X | O | O |
| FR3 | X | X | X | O |
| FR4 | X | X | X | X |

This lower-triangular design requires DP1 → DP2 → DP3 → DP4. Checkout and distribution metadata must land as
one atomic change. The literal public dependency map stays independent of `PLATFORMS`/`nativePackageName`;
do not generate the map from the same table that validates it. The public `package.json` retains future coverage
by the existing `**/package.json` dependency rules. No gate or rule is rewritten to accommodate the split.

### Complete write-set and preservation contract

Exactly ten implementation paths are authorized: the nine existing rows above plus
`native/omni/bindings/node/npm/package.json`. Existing A1–A5 documents and the original baseline stay immutable;
this section is appended to the amendment before implementation.

1. **Checkout manifest and lock.** In `bindings/node/package.json`, remove only `optionalDependencies` and add
   `private: true`; preserve all other fields and values, including name/version/type/main/types/bin/files/engines.
   The root workspace list and both `workspace:*` dependencies remain unchanged. In root `bun.lock`, remove only
   that workspace's eight optional declarations and their now-empty field. No other workspace, resolved package,
   integrity, version, override, catalog, patch, trusted-dependency or package-manager input changes. Do not run
   an updating install to make an unrelated resolution appear in this diff. The existing manifest/lock validator
   and a real frozen install must accept the committed pair without altering either file.
2. **Public manifest and packer.** Copy the old public manifest to `bindings/node/npm/package.json` exactly.
   Reuse `pack.mjs` for a small lazy exported reader/validator: require checkout `private === true`, no checkout
   optional dependencies and no lifecycle scripts; remove only `private`, reinsert the public literal optionals,
   and assert complete equality with the public manifest. The public manifest itself must have no `private` or
   scripts field. Keep the existing independent assertion of all eight names and exact versions against
   `PLATFORMS` and `nativePackageName`. Missing/extra entries, wrong versions, metadata drift or unexpected fields
   fail closed. No new manifest reads or pack execution occur merely from importing the pack module. Use the validated public
   object in the existing CLI; preserve argument handling, binary checks, target selection, license augmentation,
   file selection, executable modes, `npm pack` staging and failure propagation. The public template's type is the
   same CommonJS type previously inherited in this folder; tooling remains `.mjs`, and npm executes in its staged
   package directory. It is not a new workspace and receives no lock workspace entry.
3. **Readers and provenance.** `registry-preflight.mjs` reads `bindings/node/npm/package.json` for the same nine
   names, candidate version and `manifestSha256`; add an explicit relative `manifestPath` to describe those bytes.
   Network behavior, age/publisher observations, completeness rules and status semantics stay unchanged. The old
   public bytes are identical, so the manifest hash remains the same at this version. `serviceContext` continues
   hashing the real checkout `bindings/node/package.json`: that field already records source provenance, while
   K9/SDK independently record the installed package and tarballs. Do not reinterpret or edit historical receipts.
   `sdk-ci.mjs`, `readme-check/service.mjs`, workflows reading name/version and all receipt validators stay unchanged.
4. **Documentation.** In npm README, explain checkout ownership, the private source manifest and the canonical
   `node bindings/node/npm/pack.mjs` staging path. In RELEASING, release SKILL and new-target reference, retarget only
   the current version/optional-dependency maintenance instructions and coherence requirement. Preserve historical
   claims, receipts, publication authority, platform matrix and source snippets. The public binding README is
   byte-identical. These narrow release-skill instructions are the only additional skill-body exception in A6;
   no skill location, metadata, discovery, runtime payload or catalog membership changes.
5. **Regression controls.** Extend only `scripts/artifacts.node-smoke.mjs`, preserving all existing cases and their
   assertions. Exercise the actual lazy reader and pack command from both repository and standalone temporary
   layouts. Assert the public template is the dependency owner, the checkout is private and has no optional map,
   and the existing independent eight-platform schema still matches. Mutate copied real inputs to prove missing
   public manifest, missing/extra/wrong-version optional entries, workspace/public metadata mismatch, a nonprivate
   checkout and lifecycle-script introduction all fail. A real `--main-only` pack must expose the expected staged
   manifest with no private/scripts field, exact files and execute bits. Keep outputs in external temporary
   directories and preserve their cleanup. No mocked package manager, alternate packer or copied production
   validation is an acceptance oracle; code files remain at most 400 physical lines.

### Deliberate checkout change and preserved public behavior

A source-directory install no longer downloads public native packages. A clean source checkout needs its owned
Cargo artifacts or the existing explicit configuration/environment paths; the documented build and source CLI
recipes remain unchanged. Core still resolves/configures its pair before loading the binding. The loader's full
precedence, errors, lazy behavior and installed-package fallback stay byte-identical, including use of an already
installed matching platform package by a direct binding consumer.

Raw `npm pack` in `bindings/node` can still produce a private checkout archive; it no longer represents the public
distribution manifest. `private: true` prevents accidental publication, not packing. Current documented public
packaging already uses `npm/pack.mjs`, and published consumers install its tarballs or registry package. Do not
claim equivalence for automatic registry downloads from a raw source-directory install. The standalone mirror
retains the same source paths, Cargo fallback and canonical pack command. No npm package is published by A6.

Rust sources, Cargo manifests/lock/toolchain, runtime `index.js`, `index.d.ts`, `npm-names.cjs`, all CLI bytes,
public README, native platform schema, `verify.mjs`, source/installed acceptance runners, dependency age policy,
Bun version, CI actions/workflows/cache settings, install flags, validators, guards, waivers and allowlists remain
unchanged. All original evidence, moved-skill and non-Maestro payload commitments remain requirements.

### Independent acceptance gates and rollback

The following are prospective requirements; no earlier passing job qualifies these new inputs.

- **Source install:** use the unchanged canonical Setup Bun action and real Bun 1.3.14 frozen install on the final
  composed candidate. Record actual input/cache identities, stdout/status and before/after source hashes. Require
  the original manifest/lock validator to pass, no installer mutations and no eight public native dependency edges
  in the workspace graph. Natural cache invalidation from changed owned inputs is expected; do not steer cache,
  clock, registry, flags or environment to manufacture acceptance.
- **Public producer:** run the existing artifact smoke entry with all old and new controls in Linux CI. Run the
  canonical `--main-only` producer and compare all 16 tar members, modes, sizes and content hashes with the
  independent f509 artifact above, including exact final package.json bytes. Explain any archive-container-only
  difference; member equality does not permit payload differences. Preserve all eight platform dependencies even
  when only one native target is built.
- **Installed consumer:** obtain fresh canonical Linux build/pack/K9 and installed SDK/documentation receipts for
  the composed candidate, including clean Node, Bun and Deno installation where applicable. Keep the real
  localhost tarball registry used by this existing distribution test separate from the root public-registry
  install; it is not a replacement for Setup Bun. Runtime API/source parity and all native negative controls stay
  required. Earlier source/identity-bound native receipts remain historical evidence, not passes for the new tree.
- **Repository integration:** repeat the six selected suites and the strict A1c qualification wrapper on the
  final integration parent, with updated source pins, AppShell typecheck, real binding checker and the complete
  surface controls. Require the existing inventory, full boundaries, guards, godfile and spawn-import gates;
  no new/stale ledger entries or approval simulation. CI-only wrappers keep their exact parent/delta/hash and
  before/after artifact rules; pack outputs never become a new blanket exclusion. Reconcile target-dev drift
  again before merge and distinguish code equality from actual execution identity.
- **Cold review:** independent reviewers verify the ten-path delta, exact new public-manifest bytes, lock-only
  deletion, no public-member drift, both layouts, reader/receipt semantics and all retained original invariants.
  The lead accepts completed receipts, not dispatch or test counts predicted by this document. Any failure stays
  visible and blocks completion until understood.

Rollback restores checkout manifest, lock, public template, producer, registry reader and tests together, with
its four contributor documents. There is no runtime data migration or permission change. Do not roll back only
the lock or only the producer, and do not publish the private source manifest. If the frozen diff cannot satisfy
both the real source install and byte-identical public package, stop for a reviewed amendment; do not relax the
age gate or remove a public platform to complete this work.
