# Disposable hosted mutation probe

The candidate adds only `packages/core/test/atlas-hierarchy-mutation.test.ts` to an isolated CI snapshot. It must not be adopted into the product branch. The source and new semantic-test hashes are pinned to the reviewed hierarchy correction; a different input fails before any mutation.

Run the exact compact request in `hierarchyMutations.ci-run.json` on Linux. It selects this one Core test, has an empty request environment and uses the same closed request shape and 900,000 ms outer cap as the existing hosted Atlas qualification. Full Core runs and other selectors leave it inert. No allowlist or workflow is modified.

## Execution

1. Verify hosted identity, Linux and immutable snapshot HEAD through AppProcess/Omni.
2. Capture the original `build.ts`, semantic test and Atlas lockfile bytes, plus checkout status.
3. Copy Atlas to a temporary directory, excluding installed dependency and git metadata directories. All mutations occur in this copy. The checkout remains read-only.
4. Run `npm ci --no-audit --no-fund`, then the existing `npm run typecheck --workspace=@atlas/index` script. This builds only index and its contracts/kernel references so the public kernel import exists; it is not a separate product generator or the full quality suite.
5. Run only `packages/index/test/build-hierarchies.test.ts` under the unit project, using the installed Vitest 4.1.12 CLI and JSON reporter. Run intact, three independent mutants each constructed from the original bytes, then intact again.
6. Restore exact source bytes after every case with `Effect.acquireUseRelease`. After all child processes and the AppProcess layer join, restore once more in the final cleanup, verify copied and checkout files, compare checkout status, delete the whole temporary copy and prove its absence with ENOENT.

| Case | Expected tests 1 / 2 / 3 | Specific rejection |
| --- | --- | --- |
| intact-before | pass / pass / pass | Baseline control |
| aliased-view | fail / pass / pass | Territory vocabulary differs from spatial; message contains `project` |
| wrong-digest | fail / fail / fail | Territory material identity is wrong; pinned test names the unchanged root digest |
| stale-across-builds | pass / pass / fail | A WeakMap keyed by the same FileTree reuses stale hashes after input edits; assertion says `not to be` |
| intact-after | pass / pass / pass | Restored source control |

Each result must have exactly three tests, one matching test file, the exact three titles, exact expected pass/fail states, no skipped/pending/todo tests, and the corresponding exit status. Every failure must be an `AssertionError` whose stack names the semantic test. Syntax, reference, type, timeout and unhandled failures in process output are rejected. A nonzero process exit alone never qualifies a mutant. Irrelevant file-level `suite.message` metadata is deliberately not asserted.

The JSON fields and stack source were checked against the exact official [Vitest v4.1.12 JSON reporter](https://github.com/vitest-dev/vitest/blob/v4.1.12/packages/vitest/src/node/reporters/json.ts), Git blob `1b63f17cc67246712e201becbb59ce566a9f77ee`: it emits test title/status and original stack/message under `failureMessages`.

## Evidence transport

The existing Bun workflow does not upload arbitrary evidence directories. This probe therefore writes each original JSON report, its byte count and SHA256 into a single `ATLAS_HIERARCHY_MUTATION_REPORT` JSON log record. The `raw` field reconstructs the exact UTF-8 reporter bytes. The final `ATLAS_HIERARCHY_MUTATION_RECEIPT` records source hashes, snapshot, case counts, cleanup and qualification. Output uses the existing backpressure-aware Node stream pattern, and truncated child output fails the probe.

No workflow changes, producer-selection spoofing or additional artifact route are introduced. Save the completed workflow log, decode each report's `raw` field and verify the recorded hash. A missing final qualified receipt or incomplete cleanup cannot certify the probe.

## Static status

Prepared and reviewed as source only. No local or remote product/test/typecheck/build/generator has been executed by this agent for the probe. The two real quality/producer gates and native profiles are separate parent-dispatched jobs. The disposable harness must remain outside their source adoption.
