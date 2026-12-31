# Atlas Ownership: documentary candidates

The [index](bulk-index.json) accounts for **93 proposed unit IDs** on landed `dev` at [`3d183a3d24`](https://github.com/gustavomhss/hugr-orchestra/tree/3d183a3d24a39e7211a8cc9e9768c13cfc3c7989). Applying the [historical proposed partition](https://github.com/gustavomhss/hugr-orchestra/blob/e4d7566d3ad59ed2620f9d8fa38ea832441142b2/modules/atlas/scripts/own-inventory-core.mjs) to that Git tree gave 23,326 tracked paths, 12,160 eligible files and 11,166 exclusions. See [scope evidence](evidence/inventory-scope.json). The [project guide inventory](../../../modules/maestro/coordination/guide-coverage.ts) targets the same IDs for orientation.

The original 92 unit IDs remain. Six earlier drafts retain their exact original paths and Git blobs, and 86 generated documents remain under `bulk/`. The new `interview-kit` ID is an explicit unclassified HOLD exception: its five Markdown files describe a portfolio/interview kit, not an established product Ownership unit. There is no generated body, and it is not silently removed from the denominator. The six preserved drafts retain their historical scope and have not been re-ratified or re-reviewed by refreshing the bulk input manifest.

**Publication: HOLD.** These are review documents. They do not populate the Own store, assign owners or tiers, load a seat skill, or prove consumption by Maestro. A cited source or test command is not evidence that a test ran. Unit-ID coverage is not file-level or production Own coverage.

The [input manifest](evidence/bulk-inputs.json) contains 333 citations on 146 paths. All match the pinned Git blobs. For 23 citations across 11 changed files, each previous excerpt had a unique identical match. Four line ranges moved. Nineteen citations feed eight generated drafts; the other four are manifest inputs for preserved drafts. The claim text is unchanged.

Four claims in three units (`packages/client`, `tooling/http-recorder`, `tooling/httpapi-codegen`) retain both current Git evidence and a public document whose bytes match the corresponding historical Genesis readback. The 36 public document identities in [the evidence index](evidence/genesis-readback-s1.json) were independently rechecked against their pinned Git refs and SHA-256, as was the readback. The historical documents remain pinned, not asserted to exist at their old paths on `dev`. This is not 36 generated or ratified skills, and includes no private archive.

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

The [isolated ordinary-loader test](https://github.com/gustavomhss/hugr-orchestra/actions/runs/50227773324) exercised the six earlier bodies, not the bulk batch or native `atlas_context`. The [historical preview utility](https://github.com/gustavomhss/hugr-orchestra/blob/fce67a4ea56b45380b17292a235986b137c0535d/modules/atlas/scripts/prepare-candidate-preview.mjs) was separate. It is not included in this documentation-only refresh; do not register candidates in a live session.
