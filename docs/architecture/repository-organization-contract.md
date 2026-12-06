# Repository organization: preservation contract

Status: **FROZEN by the commit that introduces this contract and its baseline.** Implementation starts only
after the lead releases that commit. Independent skills and retention/navigation reviewers accepted the scope;
the lead accepted the compact source commitments and exact byte exceptions. Baseline:
`f304b55e13bb44b79217986ac679260420769e91` (`dev`, 2026-12-06).

This is one bounded delivery under the [existing restructuring plan](restructure-plan.md), not a declaration that
the entire monolith programme is complete. Source inspection is complete for the named seams; execution gates
below are **NOT_RUN** until their candidate-bound receipts exist. Refresh the baseline against concurrent work
before integration without silently changing this contract.

[Compact source commitments](repository-organization-baseline.json) bind the baseline commit, subtree Git tree
IDs, canonical member-set SHA-256/count/bytes and seat metadata. The JSON defines the exact enumeration and hash
format. Every full member set is reconstructible from pinned Git objects; thousands of evidence rows are not
copied into this document. Reviewers: `/root/skills_audit` (skills/packaging) and `/root/repository_density`
(retention/navigation); their acceptance covers the plan, not successful test execution.

## Outcome and scope

1. Every existing specialist skill asset has a consistent authored home under `modules/specialists/<id>`.
2. A contributor can find maintenance skills, shipped seat trees, Maestro playbooks and independent module skills
   from one catalog, with their ownership and lifecycle clearly distinguished.
3. The current source map is the navigation entry; old plans and evidence retain their historical meaning.
4. The two large evidence scopes below are registered for retention and inventoried completely.
5. The Server skill handler stops importing Core's private skill-file module through the existing Skill domain.

No product feature, new seat tree, dependency upgrade, service extraction, cache cleanup, evidence removal or
Git-history rewrite belongs to this delivery. `live.skills` is empty and there is no live asset directory at the
baseline. Atlas, Relay and Omni keep their own skills and toolchains in place.

## Frozen invariants

| ID | Preservation requirement | Observable proof |
| --- | --- | --- |
| I1 | Stable seat IDs, root lists, grants, prompts, routing, readiness and return schemas are unchanged. Shared `team-*` roots remain one authored tree. | Compare pinned seat definitions/prompts and root sets; existing seat and permission tests. |
| I2 | All 70 relocated Jimmy/Lucy `SKILL.md` bodies retain exact UTF-8 bytes, relative names and modes. The complete non-Maestro packaged map stays identical. No README enters a shipped `skills/` tree. | Independent Git member manifest plus both real `packagedSkills()` and `seatSkillsModule()` embeddings, excluding only the approved Maestro leaf delta, and source-less build tests. |
| I3 | Source discovery, ordering, reserved-name precedence, roots-only listing, generated child indexes, scoped access and writable-location policy are unchanged. | Existing skill/catalog/write/seat tests. Source `location` changes only by the two approved root mappings; checkout mtimes are not content identity. |
| I4 | Bun and Node production builds use the same approved skill payload. Extraction, content-addressed cache keys, corruption handling and retained older copies keep their current algorithms. | Existing source-less and extraction tests; payload equality against baseline. The Maestro exception below intentionally changes only its content digest. |
| I5 | Runtime/wire errors, routes, data paths, migrations, service identity, lifetimes, cancellation and Session admission/continuation semantics are unchanged. | Type-only Core seam diff, existing skill HTTP/permission tests, unchanged API/schema and persistence files. No installed runtime is restarted. |
| I6 | Historical source revisions, claims, evidence members and licenses are preserved. A navigation link update never reinterprets an old receipt as proof of current code. | Evidence member-set equality against independent Git enumeration; exact approved historical-link substitutions only. |
| I7 | Boundary, godfile, spawn and guard checks retain or improve their scope. No new exception, wildcard, bypass, broadened exclusion or duplicated implementation is introduced. | Existing gates on the candidate, exception diff and independent review. |

### Approved path and byte deltas

| Source | Destination / permitted change |
| --- | --- |
| `packages/jimmy-specialist/**` | `modules/specialists/jimmy/**`; retain the same members and modes. |
| `packages/lucy-specialist/**` | `modules/specialists/lucy/**`; retain the same members, modes and bytes. |
| `modules/maestro/coordination/playbooks/maestro-orchestra/agents/team/SKILL.md` | Exactly four locator substitutions: the two old specialist prefixes in `covers` and the two matching section headings become their new prefixes. All other bytes remain identical. |
| Seven relocated Jimmy historical notes | In `BASELINE-BENCHMARK.md`, `EPIC-CONFIRMATION.md`, `EVALUATION.md`, `FIXTURE-SETUP.md`, `MUTATIONS.md`, `QUALIFICATION-MUTATIONS.md`, `QUALITY-PILOT-CLAUDE.md`, change only the existing Path note link `../../docs/architecture/source-paths.md` to `../../../docs/architecture/source-paths.md`. |

Active readers, generators, cache inputs, attributes, test fixtures and current maintenance documentation receive
the corresponding path retargets in the same work package. Frozen historical quotations and manifests keep their
old paths and resolve through the current source map. A residual old path needs an explicit historical role;
none may remain an active reader. Additional content edits require an amended contract before implementation.

## Functional requirements and independent mechanisms

The repository's `axiomatic-design` skill supplies this FR↔DP check. These are changeable outcomes; I1–I7 are
fixed constraints on every row. X means the mechanism affects the outcome, O means it does not.

| FR: required outcome | DP: mechanism and owner |
| --- | --- |
| FR1: specialist assets have one consistent home with preserved behavior | DP1: existing `Seats.skillSource`, scaffold and packaging readers; skill implementation agent (W1). |
| FR2: the selected Core domain is consumed through its public entry | DP2: expose its existing write-error type through `SkillV2`, then retarget the Server consumer; boundary agent (W5). |
| FR3: retained evidence is fully accounted for at its final paths | DP3: existing `archive-scopes.json` and `archiveInventory`; retention agent (W4). |
| FR4: maintainers can select the right skill source without changing runtime discovery | DP4: repository-only catalog from source-root metadata and the tracked inventory; catalog agent (W2). |
| FR5: readers find current implementation and recognize historical records | DP5: existing source map and links from primary entry pages; navigation agent (W3). |

| | DP1 | DP2 | DP3 | DP4 | DP5 |
| --- | --- | --- | --- | --- | --- |
| FR1 | X | O | O | O | O |
| FR2 | O | X | O | O | O |
| FR3 | X | O | X | O | O |
| FR4 | X | O | O | X | O |
| FR5 | X | X | X | X | X |

Verdict: **decoupled by order**. Freeze the common path map first; W1 and W5 can proceed independently. W4 and W2
consume W1's final locations. W3 is the final navigation projection. No consumer invents its own path convention.
W1's cross-module edits form one atomic relocation transaction owned by the skill implementer; other agents do
not edit its reader files concurrently. This is not a new cross-module runtime dependency.

## Work packages and gates

| WP | Bounded work and completion condition | Required evidence |
| --- | --- | --- |
| W0 — freeze | Lead records the compact commitments linked above: immutable baseline commit; moved/evidence subtree IDs and canonical member-set SHA-256/count/bytes; packaged payload digests; current root/seat metadata; the exact R7 row. Two independent agents review I1–I7 and this scope; lead releases one frozen commit. | Commit + review verdicts. All members are reconstructible from pinned Git; no path/runtime mutation before release. |
| W1 — specialist assets | Move Jimmy/Lucy only; make source resolution and `script/seat.ts` scaffolding consistently use `modules/specialists/<id>/skills`; update all active readers, architecture asset entries, attributes and build inputs. Apply only the shipped-guide and seven note exceptions above. | I1–I4 equality checks; `seat-framework`, `seat-scaffold`, `seat-skills-build`, `seat-skill-root`, `v2-skills`, catalog/guide coverage and affected source-reader tests on Linux CI. Include Lucy in both Bun and Node source-less build cases. |
| W2 — skill navigation | Add metadata-only `script/skill-source-registry.json`, deterministic `script/skill-inventory.ts` and generated `docs/architecture/skills.md`. Account for every tracked `SKILL.md` exactly once (396 at baseline), including the 73 maintenance skills. The page primarily shows source groups, owner, purpose, count, lifecycle and direct directory links; it does not copy the bodies. Distinguish shipped seat/playbook, maintenance, source-only/governed, proposal and fixture entries; source presence does not establish runtime availability. | Reject unclassified members, overlapping roots, stale counts and broken source locations. Focused `packages/script/test/skill-inventory.test.ts` joins the existing script suite. Reuse existing inventory helpers where practical; no workflow edits, runtime registration/import, frontmatter injection or second skill loader. |
| W3 — current navigation | `docs/architecture/source-paths.md` is the current entry, linked by README/CONTRIBUTING and archive guidance. Link the skill catalog and existing module READMEs; state current ownership and the exact remaining boundary debt. Historical plans stay labeled and traceable. | Cold reviewers locate a seat skill, a maintenance rule, the Core skill owner and one historical receipt from the root entry without knowing campaign names. Validate all changed navigation links; preserve historical body/receipt bytes. |
| W4 — retention coverage | Keep backend research retention; retarget Jimmy's existing runtime scope atomically with W1. Add the two disjoint scopes below using existing archive tooling. No evidence file is moved, deleted, rewritten or exported in this delivery. | Candidate inventory has the same path/mode/blob/byte members as independent baseline Git enumeration for both evidence scopes; existing inventory/recovery tests pass. |
| W5 — Core skill boundary | Remove exactly `R7: packages/server/src/handlers/skill.ts → @orchestra/core/skill/file`. Use the existing error type via `SkillV2` without recreating its class, adding a runtime wrapper or changing HTTP mapping. No new package export path. Prune only the obsolete ledger row. | Existing skill CRUD/HTTP tests and Core/Server typechecks; module gate proves the row gone and no replacement debt. At the pinned baseline: R7 14→13, total 90→89; R5 remains 76. Reconcile unrelated concurrent changes separately. |
| W6 — integration | Lead integrates reviewed work, reconciles current dev, verifies exact allowed delta and reruns affected gates against the integrated candidate. An agent other than each author reviews its changes. | Candidate SHA, Linux CI run URLs, exact selected files, outcomes and scope limitations; merge only after required green results. |

Retention additions:

| Scope | Disposition / owner | Known reader entry points |
| --- | --- | --- |
| `docs/specs/atlas-2/execution/evidence` | `retain-recovery` / `atlas` | `docs/specs/atlas-2/execution/CURRENT.md`, `docs/specs/atlas-2/execution/RESUME.md` |
| `native/omni/docs/evidence` | `retain-recovery` / `omni` | `native/omni/HANDOFF.md`, `native/omni/docs/release-publisher.md` |

These readers are known entry points, not an assertion of exhaustive consumer closure. Future removal requires a
separate contract: independent source/restore member-set equality, an externally pinned manifest digest and
verified durable location, and reference migration. Reconstruct split archives when claiming recovery from those
archives. A self-consistent recovery manifest alone does not prove complete source coverage.

```mermaid
flowchart TD
  W0["W0: freeze contract"] --> W1["W1: specialist assets"]
  W0 --> W5["W5: Core skill boundary"]
  W1 --> W2["W2: skill catalog"]
  W1 --> W4["W4: retention coverage"]
  W2 --> W3["W3: current navigation"]
  W4 --> W3
  W5 --> W3
  W3 --> W6["W6: integrate and qualify"]
```

W2/W3/W4 may prepare disjoint drafts after W0; their final validation consumes completed dependencies. The lead
owns shared navigation and registry files at integration. No concurrent edits to the same file or blanket search
and replace over historical evidence.

## Definition of done and quality standard

All six implementation outcomes W1–W6 must meet their completion conditions; an unrun/failed required gate is
incomplete. The review proves every baseline member has one permitted disposition, every active reader uses the
approved path, every catalog row has a source, and every claim cites the candidate or an explicitly historical
revision. No tests run locally. Reuse `test:ci`/`ci-run-linux-*` and existing `.ci-run.json` workflow contracts; do
not trigger the cross-platform epic workflow for this Linux-only qualification.

Use existing suites, meaningful missing regression coverage only, package typechecks, generated-output checks
where their inputs changed, `check:boundaries --base origin/dev`, `check:guards --base origin/dev`, godfile and
spawn-import checks. Preserve all negative controls; tests must exercise the real readers/embeds, not copied
implementations or a list that merely mirrors the new paths. Documentation-only changes do not justify a new
runtime test system. Green typechecking does not substitute for source-less skill loading.

Success means a consistent specialist location, one accurate skill entry point, understandable current/history
navigation, complete retention coverage for the two named scopes, and one closed Core boundary leak. It does not
mean all remaining 89 baseline exceptions are removed or that the repository's full historical plan is complete.

## Rollback and stop conditions

Each work package is a reversible commit. Revert dependent projections first, then the relocation and its reader
retargets together; restore source payloads from the frozen manifest. No user data/schema change is introduced.
Content-addressed cache copies from older builds remain available; never purge them to make a test pass. The only
expected new packaged digest is Maestro's guide locator correction.

Stop integration and return to the lead if a missing reader, additional payload delta, changed grant/prompt,
evidence-member difference, new boundary exception or required unavailable gate is found. The lead either fixes
the implementation within this contract or amends and independently reviews the contract before expanding work.
An existing baseline failure is reported separately; it never authorizes weakening a gate or claiming green.
