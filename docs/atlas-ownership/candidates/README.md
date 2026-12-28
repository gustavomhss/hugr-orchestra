# Atlas Ownership: documentary candidates

The [index](bulk-index.json) accounts for **93 proposed unit IDs** on landed `dev` at [`e12e82a8aaca9630da2721a0e2af8c586c359bd7`](https://github.com/gustavomhss/hugr-orchestra/tree/e12e82a8aaca9630da2721a0e2af8c586c359bd7). Applying the [historical proposed partition](https://github.com/gustavomhss/hugr-orchestra/blob/e4d7566d3ad59ed2620f9d8fa38ea832441142b2/modules/atlas/scripts/own-inventory-core.mjs) to that exact Git tree gave 22,949 tracked paths, 11,895 eligible files and 11,054 exclusions. This is a documentary denominator, not a deployed inventory or a ratified eligibility policy. See [scope evidence](evidence/inventory-scope.json). The latest base refresh added one eligible Core test and one excluded fixture; none of the 333 documentary witnesses or 93 IDs changed.

The original 92 unit IDs remain. Six earlier drafts retain their exact original paths and Git blobs, and 86 generated documents remain under `bulk/`. The new `interview-kit` ID is an explicit unclassified HOLD exception: its five Markdown files describe a portfolio/interview kit, not an established product Ownership unit. There is no generated body, and it is not silently removed from the denominator. The six preserved drafts retain their historical scope and have not been re-ratified or re-reviewed by refreshing the bulk input manifest.

**Publication: HOLD.** These are review documents. They do not populate the Own store, assign owners or tiers, load a seat skill, or prove consumption by Maestro. A cited source or test command is not evidence that a test ran. Unit-ID coverage is not file-level or production Own coverage.

The [input manifest](evidence/bulk-inputs.json) contains 333 Git-witnessed claims on 146 paths. All 333 source blobs match the landed revision above; 16 citations across seven changed paths were rechecked and refreshed, without changing the claims. Ten are in three generated units; the remaining six are manifest inputs for preserved drafts, not changes to those bodies. One existing Omni campaign advisory was also clarified to keep the owner-only local-test exception distinct from authorization; no test execution or policy change is implied.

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
