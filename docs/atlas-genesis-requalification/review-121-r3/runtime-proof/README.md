> Archive location correction: the raw `runtime-build.log` and `evaluation-pilot.log` files were removed from the current tree to satisfy the canonical `agent-scratch` gate. Their exact bytes remain at [the original evidence freeze](https://github.com/gustavomhss/hugr-orchestra/tree/985bce374003f93ce075f33bab5041df65602ead/docs/atlas-genesis-requalification/review-121-r3/runtime-proof). See `../../review-121-evaluation/ci/log-locations.json` for byte counts, hashes, Git blobs and source runs. The original result and scan manifests below still describe that immutable snapshot.

# Actual evaluation runtime at R

The existing evaluation runtime was packaged on Linux from exact source `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`, with real Bun 1.3.14 and the installed dependency tree. The successful [Actions run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48890248054) executed `npm ci` and the existing `bun typecheck`, then captured the real runtime identity and uploaded the executable artifact. No implementation changes, bundle or substituted identity fingerprints were used.

The artifact ZIP SHA-256 is `e462cbb86efbcf1f2c58de0c85bc779cf765c8a6590f047d8a03202b5a581b77`. The downloaded three inner checksums were verified before extraction. The real runtime identity function, executed after relocation, yielded the exact same 1,172 records and bytes as CI: SHA-256 `30719c33f328d0a12ef752a72dae2ade3aedf5904e974ad02891a9fabb9fa398`. This is an identity observation, not a local product test.

`prior-evidence-reuse.json` preserves the earlier in-progress checkpoint. `result.json` and the actual build log now provide completion evidence. The earlier workflow attempt failed before creating any job; the corrected workflow moved `runner.temp` from job-level environment to step-level environment. That attempt is retained rather than counted as a failed product test.

## Reused proof and its limits

The actual historical job log in `evaluation-pilot.log` records 54 tests in the four evaluation-specific files (278 tests in the complete job). The comparison from that tested revision to R contains no changes to those evaluation implementations or tests; the declared Noble dependency change is separately covered by the qualification evidence linked in `prior-evidence-reuse.json`. These are mechanism tests with synthetic fixtures, not decisions or consumer results for the current documents. A new real installed identity is used for this run.

## Next data operations

The existing `genesis-evaluation` route preserves all 51 final native criteria in an obligation set with status `PENDING_FINAL_EVIDENCE`. Its four separate admission criteria need new decisions from the same two judges for the exact candidate. Native prepare, evaluation admission and actual reader consumption have their own subsequent receipts; none is claimed by this runtime package. No production activation, PR or merge occurs here.

Only small public provenance is archived in this directory. The executable artifact is identified by its CI artifact ID and immutable hashes; it contains neither the campaign document corpus nor reserved oracle material.
