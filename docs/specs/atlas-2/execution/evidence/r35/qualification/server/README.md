# Atlas frozen leaf response — Linux functional qualification

**PASS.** [Run 47131498375](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47131498375) completed successfully on `ubuntu-24.04`, including cleanup. The real Server HTTP suite recorded **16 pass, 0 fail, 521 assertions**, one file, 855 ms, under Bun 1.3.14.

Executed snapshot: `b7fc82597c8478ceafa006ff2b9dd1dfb12e1918`. Source: `ed4a63c0a9d8e60e83d202cf355261f62cce4843`. The GitHub comparison reports source as merge base, one commit ahead, zero behind, and `.ci-run.json` as the only changed path. The source and test Git blobs also match combined candidate `b96c055f5f416b246773cc05c07f6239d888f9e0`; this does not relabel the executed source as the combined candidate.

The five added cases passed: frozen leaves with context mutation; shallow freezing of arrays/records; key order and negative zero; depth 128/129; and per-occurrence member/weight budgets for shared leaves. The existing fallback case includes frozen getters/proxies. Existing failure, identity isolation, body independence and out-of-order effectful encoding cases also passed.

Omni control was explicitly **not applicable**: this focused suite declared no Omni test, spawned none and proves nothing about spawning. Expected schema rejection warnings belong to the negative NaN and invalid-kind cases.

`server-job.log.gz` and `cleanup-job.log.gz` restore the exact decoded log strings returned by the GitHub connector, including timestamps and terminal escapes. `review.json` records the hashes of both compressed files and their restored bytes. `request.json` preserves the exact request bytes; `github-metadata.json` and `source-bindings.json` preserve run/job results and source comparisons.

This is functional Server qualification only. Combined types, page behavior and representative performance collection belong to their own runs. No local product/test/build/typecheck/generator or extra CI execution was performed by this evidence task.
