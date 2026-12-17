# `atlas own-export`

Build a reviewed Own snapshot for selected units from the live Atlas store. This CLI command writes an export file;
it does not replace `OWN-SNAPSHOT.json` or the skills. Review the export before passing it to the materializer.

## Invocation

### Orchestra host

Run from the repository root with the Atlas project and store available.

Before a first export, prepare evidence for the independent review:

```sh
atlas own-export apps/cli apps/desktop --project <id> --prepare-review --out <new-preparation-file>
```

The preparation uses only the already hydrated governed facts: it does not recover pending publication or replay the knowledge log. Hydrate the store separately using its normal governed workflow if needed. The preparation requires a new file in an existing directory outside the repository and outside `.atlas/`, `.git/`, and `.orchestra/`. Symlinks cannot route it back into the checkout. The preparation JSON has `publication: HOLD` and cannot be materialized. It reads the same live Own packs and
checks the same committed inventory, territory, source and freshness requirements as final export. Prior coverage comes from the snapshot at HEAD, never an untracked or edited output. The preview is not a certificate for working-tree bytes; materialization revalidates those bytes. Preparation does not
read or create relation decisions. For each unit it reports either a concrete gap or the exact `membersDigest`
and `factsDigest` a reviewer can bind to an independent, committed decision. It never includes fact bodies,
store contents, or credentials. `minimumDependencies`, `minimumConsumers`, and
`minimumReciprocalReviewUnits` identify the inventory-derived lower bound for reciprocal review. The preparation
does not compose every unit of this lower bound or prove that the graph is complete. Review actual facts and
external witnesses via their governed paths. A SHA or digest does not grant authority. If evidence changes,
prepare again; the final export independently recomputes and validates the decision.

After the required decisions are approved and committed, run the separate final export:

```sh
atlas own-export apps/cli apps/desktop --project <id> --out <new-file>
ATLAS_SOURCE_ROOT=. node modules/atlas/scripts/materialize-own-snapshot.mjs <reviewed-file>
```

Use the exact project ID in `TERRITORY-CATALOG.json` at `HEAD`. Unit arguments must be exact members of
`docs/atlas-ownership/inventory.json` at the same commit. The export validates rebuilt and carried units against
current territory authority and checks that binding facts have current, traceable evidence. Advisory-only text
does not meet that requirement. Finer units are bounded by the inventory; an export is not proof of coverage of
the full inventory or a grant of publication authority.

### Atlas module or standalone Atlas

Run from `modules/atlas` in Orchestra or the root of a standalone Atlas checkout. Leave `ATLAS_SOURCE_ROOT`
unset and omit `--project`.

```sh
atlas own-export packages/cli --out <new-file>
npm run own-snapshot-materialize -- <reviewed-file>
```

Each named unit is rebuilt using the briefing served by [`atlas own`](./own.md). The export anchors it to regular
Git files at `HEAD`; symlinks, submodules, Atlas private data and generated Own output cannot be anchors. Run
`npm run typecheck` from the Atlas module or standalone checkout before materialization so the script can load
the compiled snapshot contract. The arguments in angle brackets are placeholders, not literal shell input.

## Review and materialize

Keep the export outside `.atlas/`, at a fresh path outside the tracked checkout. The materializer replaces the
**whole** snapshot and skill set at the selected root. Every unit not rebuilt is carried; do not remove units from
the export to make a check pass. Review the complete set, including stale or disputed facts, each unit's source
revision and the evidence for its ownership. A carried unit with a changed anchor must be rebuilt or resolved,
not silently kept as current.

Run the materializer from the same root and against the same source checkout used for export. It requires an
immutable Git commit reachable from `HEAD`, checks anchored blobs at that revision and in the working tree, and
refuses unsafe source paths. It serializes writers and attempts rollback on replacement failure; the two output
renames are not crash-atomic. After materialization, verify the entire projection with the Own guard in Linux CI.

## Refusals and exit codes

Every fact in the reviewed snapshot must be `FRESH`. A refusal may identify a fact as
`<unit> <fact id> (<freshness>)`, for example `packages/cli cli:exit-codes (DRIFTED)`. Re-verify or re-review the
fact, then export again. Unknown units, missing tracked source, a malformed committed snapshot, or a host export
without verifiable authority or evidence must not be turned into generated coverage by relaxing these checks.

| Code | Meaning |
| --- | --- |
| `0` | The reviewed snapshot or explicitly requested preparation was written to `--out`. Preparation still reports HOLD. |
| `1` | Invalid invocation, missing required flags, an invalid output location, or no composed runtime. |
| `2` | Snapshot export refused, for example because there is no readable HEAD, a fact is stale, or authority cannot be verified. |

## Authority

`atlas own-export` binds `atlas-query`: it reads the store and writes only the named export file. It is not a
`WRITE_PATHS` member. See [`atlas repair`](./repair.md) for the pre-merge and post-merge procedures.
