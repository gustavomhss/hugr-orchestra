# Atlas Ownership: documentary candidates

The [index](bulk-index.json) covers all **92 unit IDs** in the [rollout inventory](https://github.com/gustavomhss/hugr-orchestra/blob/e4d7566d3ad59ed2620f9d8fa38ea832441142b2/docs/atlas-ownership/inventory.json). Six earlier drafts keep their original paths and Git blobs. The other 86 are under `bulk/`; look them up by ID in the index. The inventory and candidate input are pinned to the rollout revision, not an implicit checkout of `dev`.

**Publication: HOLD.** These are review documents. They do not populate the Own store, assign owners or tiers, load a seat skill, or prove consumption by Maestro. A cited source or test command is not evidence that a test ran. Unit-ID coverage is not file-level or production Own coverage.

Four claims in three units (`packages/client`, `tooling/http-recorder`, `tooling/httpapi-codegen`) cite both current Git evidence and a public document whose bytes match the corresponding Genesis readback. [The evidence index](evidence/genesis-readback-s1.json) records 36 public S1 document identities, not 36 generated or ratified skills. It contains no private archive. [The input manifest](evidence/bulk-inputs.json) records each claim and its witness.

## Reproduce the batch

From the repository root in a Linux checkout with Node:

```sh
set -eu
src=docs/atlas-ownership/candidates
tmp=$(mktemp -d)
node modules/atlas/scripts/render-ownership-candidates.mjs \
  "$src/evidence/bulk-inputs.json" "$src/evidence/inventory-ids.json" "$tmp/out"
diff -ru "$src/bulk" "$tmp/out/bulk"
cmp "$src/bulk-index.json" "$tmp/out/bulk-index.json"
```

The output directory must not already exist. This checks reproducibility of the supplied manifest; it does not independently validate source semantics, check a live store, or promote a candidate. Review each changed witness before updating its input. To verify the six preserved bodies against Git, compare the blob at each indexed path to its `gitBlob`; the bulk renderer never rewrites those bodies.

## Earlier six-body loader preview

The [isolated ordinary-loader test](https://github.com/gustavomhss/hugr-orchestra/actions/runs/50227773324) exercised the six earlier bodies, not the bulk batch or native `atlas_context`. `modules/atlas/scripts/prepare-candidate-preview.mjs` is a separate review-only utility for those six bodies; it writes a temporary ordinary-skill directory. Do not register it in a live session.
