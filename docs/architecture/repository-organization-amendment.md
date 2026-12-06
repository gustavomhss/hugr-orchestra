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
