# Canonical guard for the R3 evaluation evidence

The first run on `985bce374003f93ce075f33bab5041df65602ead` failed the existing `agent-scratch` rule for three raw `.log` files. The full checkout used Bun 1.3.14 and the unchanged command `bun run check:guards --base origin/dev`. The observed base was `bc9ba965b0dd17a1da8505596c88dafafc54ec27`; the merge base was product C, `96f273df8a5896e6aef0343b60d5a424ba5e2f66`.

[The actual run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48896058994) and `attempt-1/receipt.json` preserve the failure: 78 rules, 518 paths, three gates, three warnings, zero execution errors. Raw log output stays outside the current Git tree. `log-locations.json` identifies the exact three earlier raw logs at their immutable prior commit, with byte counts, SHA-256, Git blobs and originating CI jobs. Historical manifests continue to describe that original snapshot.

The cleanup removes the three paths rather than renaming or recoding their contents. It does not modify the guard, original request, nine bodies, source snapshots, native candidate, or judgments. A fresh canonical guard on the corrected commit is required before claiming the current tree passed. The two original large provenance files and the exact runtime source snapshot retain their three advisory warnings.
