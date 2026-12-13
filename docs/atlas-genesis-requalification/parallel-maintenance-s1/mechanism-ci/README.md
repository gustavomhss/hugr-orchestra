# V2 maintenance mechanism controls — fixture only

`evaluation-v2-maintenance.test.ts` is a bounded, synthetic supplement to the seven existing tests in `evaluation-rebuild.test.ts`. It contains **11 cases** and calls the unchanged `prepareEvaluationUpdate` / `finalizeEvaluationUpdate` APIs. It does not import or rerun the existing test file.

The coordinator must copy only this test file into `modules/atlas/packages/adapter-io/test/` in the **Linux GitHub Actions unpacked runtime**. Do not copy it into `src` or `dist`, change the frozen installed runtime, or execute it locally. A `beforeAll` guard rejects execution outside Linux GitHub Actions before fixture setup. The coordinator owns the remote CI invocation and any concrete fixes from that run.

## Fixed scope and expectations

The fixture has A → B, where B requires the complete result ID of A. C has no build dependencies and navigates A. Every fixture uses a new temporary Git repository and an in-memory CAS. The source and membership versions come from the real `observeOwnershipInput`, without injected seams, copied hashing logic or a substituted planner.

| Cases | Change | Literal expected affected set | Literal expected recipe calls | Additional evidence |
| --- | --- | --- | --- | --- |
| 1 | Edit A's source | `[A, B]` | `[A, B]` | C's result, input identity and semantic evidence remain unchanged; a finalized private read retains C's body and navigation; baseline manifest and candidate remain intact. |
| 2 | Same A body, changed authority | `[A, B]` | `[A, B]` | A body identity stays equal while complete result identity changes; B binds that new complete result. |
| 3 | Same A body, changed gaps | `[A, B]` | `[A, B]` | A body identity stays equal while complete result identity changes; B binds that new complete result. |
| 4 | Same A body, supported → blocked | HOLD | `[A]` | Exact `ownership-blocked` refusal; no B execution or semantic evidence callback. |
| 5 | Changed source/receipt, unchanged complete A result | `[A, B]` | `[A]` | B stops; all three result IDs remain equal; A's input binding changes; no fresh semantic evidence is requested. |
| 6 | Add an optional, untracked member | `[A, B]` | `[A, B]` | Real FS/Git membership changes; exact expected input-key inventory includes the new file; the target observation includes it. |
| 7 | Remove an optional, indexed member from the worktree | `[A, B]` | `[A, B]` | Real observer establishes absence and membership change; exact expected inventory removes only that member; target observations exclude it. |
| 8 | Change A's mandatory intent input | `[A, B]` | `[A, B]` | Exact new input version is bound; C remains unchanged. |
| 9 | Change A's recipe input and bind the new implementation | `[A, B]` | `[A, B]` | Exact new recipe version is bound; a separate call marker proves the replacement implementation ran. |
| 10 | Remove the existing A dependency from B.required | HOLD | `[]` | Exact `ownership-dependency-changed` refusal naming B. This is deletion of a real edge, not addition of a nonexistent edge. |
| 11 | Remove A's real mandatory intent declaration | HOLD | `[]` | Intent is removed from both declared and mandatory registry lists while its baseline receipt remains; exact V2 `undeclared-input` refusal names the real input. |

The source/receipt case intentionally distinguishes **immutable baseline preservation** from **target wrapper identity**. Preparation creates a new target because inputs changed. Finalization creates a new private manifest bound to the new candidate and reviews. The original baseline manifest stays byte-for-byte unchanged, and all complete result IDs stay equal; the target manifest is not asserted to equal the baseline manifest.

## Review and authority boundary

Most cases stop at raw preparation because that is enough to measure the frozen mechanism. Only cases 1 and 5 exercise finalization and private reads. Their synthetic bindings are constructed **after** target preparation, bind every exact target entry, and use explicit `fixture-only` reviewer names, request bytes, response bytes and provenance. Synthetic semantic evidence is also explicitly labelled fixture-only.

These records are fixture data, not actual campaign judge votes, admissions or semantic acceptance. No actual campaign candidate, store, generation, publication, policy, evaluation budget or consumer answer is read or changed. There are no paid calls and no remote writes. In-memory fixture CAS writes and temporary fixture Git writes occur only when the coordinator runs the tests in CI.

The file contains no planner import, expected-set derivation from the implementation, global monkeypatch, duplicate executor, admission call or publication call. Recipe body construction is deliberately small fixture logic; B consumes A's complete result identity. The filesystem member-list callback only enumerates the fixture's single flat directory; production membership identity and absence verification remain with the actual observer.

## Provenance and limits

Implementation was based on the frozen installed runtime at `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`, with read-only inspection of its sources and tests, and the pre-frozen G1–G4 gaps in `genesis-parallel/maintenance-reuse/report.json`.

| Read-only source | SHA-256 |
| --- | --- |
| `adapter-io/src/evaluation-rebuild.ts` | `1e511bd090ab303f0ee9cb8c69c1d6289a5a5c5cabbe5cd96c56833ad6a52a9e` |
| `adapter-io/test/evaluation-rebuild.test.ts` | `0dfb9a23fb59a906077ca75c010bcf17ea58e39f7e9e93486fa91defff8b3516` |
| `adapter-io/src/ownership-input.ts` | `9cb3d220d5f2de83e34c0303e5e6744c83e08a22e5ffdf5f5151355d88056f36` |

Validation during implementation is restricted to TypeScript syntax parsing and static source/bookkeeping inspection. **No product test or runtime function was executed locally; no CI run was started by this implementer.** Syntax validity is not a typecheck or a passing CI result. Import resolution, semantic TypeScript compatibility, FS/Git behavior and assertions await the coordinator's Linux Actions run.

Even if all eleven cases pass, their evidence applies only to these synthetic controls against the unchanged R mechanism. They do not test or qualify the actual current nine- or ten-unit candidate, restore actual required consumer reads, produce independent semantic reviews, or close G1–G4 acceptance obligations for that candidate. Actual unit-level proof remains the coordinator's separate work.
