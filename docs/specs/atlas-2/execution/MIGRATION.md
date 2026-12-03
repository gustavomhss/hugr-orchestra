# Atlas 2.0 — migration and preservation

Contract: **AT2-R1**, commit `5feb6851cada9e1a763cb6cb4c71c99bd8339391`.
Baseline: `63a39556ca5d54dc5a0f881853eb26b4d54dbc9f` (accepted BASE).

This is an implementation inventory. A listed destination does not itself constitute runtime acceptance. The continuation evidence registry records the exact tested source and environment. Human finding tasks remain governed by AT2-UX-FIND.

## Routes

Normal chapter navigation enters Atlas 2.0. `migrateAtlasHref` adapts old internal links and the command palette while preserving the investigation's scope, selection, reading, preparation target and operation. In the R1 source below, explicit `experience=1` still rendered the previous interface and was exercised by the migration proof. R2 removed that temporary render path and qualified old-link redirection on source `4cf4064d36f5d99e40e0bc3fed5b68d6c358a4e9`. The R1 previous-renderer proof and R2 URL-compatibility proof remain distinct below.

| Existing route        | Atlas 2.0 destination                                                               | Identity retained                                             |
| --------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `overview`            | Purpose search, four investigation entries, learning paths and saved investigations | Current scope and reading                                     |
| `explore`             | Map/list, screens, flows, changes and proposals                                     | Scope, canonical object, relation, filters and viewport cache |
| `unit/<path>`         | Exploration scoped to the encoded path                                              | Path as scope; an already prepared target is not changed      |
| `fact/<key>`          | Full fact detail                                                                    | Native key, evidence and recorded version                     |
| `review`              | Candidate, stale, held and governance review                                        | Native fact/proposal IDs and item outcomes                    |
| `activity`            | Host receipts and native history                                                    | Operation, Session, native event and change identities        |
| `genesis`             | Operations: health/maintenance and discovery                                        | Review questions, producer configuration and native outcomes  |
| `architecture`        | Explanatory paths through the actual implementation                                 | Source paths and manifest; no execution claim                 |
| `ownership`           | Scope document, responsibility, policy and publication preparation                  | Explicit ownership scope and original work target             |
| `how`                 | The fact-to-context explanatory path                                                | Step, source and reading                                      |
| `memory/<member>/...` | Agent/project/task memory and checkpoint-specific resume                            | Native member, task, event, prior Session and attempt         |

`facts` and `queries` are additive destinations. Selecting an object never implicitly rewrites the query scope or preparation target. Source inspection preserves the originating manifest; opening a current file is a separate action.

## Action surfaces

| Existing surface | Destination / public execution port                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| `add-fact`       | Knowledge library or object context → authored fact form → existing governed emit               |
| `edit`           | Current fact detail → revision form → existing edit command                                     |
| `classify`       | Current fact detail → classification form → existing classify command                           |
| `link`           | Fact relations → link form → existing relation command                                          |
| `ratify`         | Review → native proposal decision with reason and actor/token → existing decide                 |
| `rule`           | Memory proposal → review rule and scope → existing memory decision                              |
| `promote-all`    | Review → scoped, frozen batch preview → native promote                                          |
| `promote-result` | Per-item promotion outcome, with refused and accepted items distinguished                       |
| `verify`         | Queries → explicit native verification kind, scope, target and quantifiers                      |
| `reconcile`      | Operations → health/maintenance → native merge check                                            |
| `mine`           | Operations → discovery → configured native mining, progress and results                         |
| `producers`      | Operations → discovery → producer configuration                                                 |
| `iv-delegate`    | Operations → discovery → selected native interview questions and model                          |
| `hotset`         | Operations → health/maintenance → native context-size inspection                                |
| `territory`      | Ownership → explicit declaration with exact path/glob preview                                   |
| `republish`      | Ownership → immutable native Own preview → explicit local materialization and receipt           |
| `respawn`        | Memory → select exact checkpoint or explicit current-memory mode → preview → host delivery      |
| `retire`         | Current fact → explicit retirement, native refusal for protected authority and retained history |

Reusable authored forms remain on their existing authoritative commands. The shared modal guard protects edited fields, a submitted command and focus return. Their UI reuse does not introduce a second writer.

Root verification (`scope="."`) is explicitly refused because the qualified native verification scope does not represent the repository root. The query requires a directory or file and does not silently substitute an empty scope. Local Own materialization is not a Git commit, push or pull request. A delivered Session receipt establishes durable message admission; `started` records the request to start, not model completion.

## Persistent formats

| Format or port                                   | Change                                   | Compatibility requirement and proof surface                                                                                                                                     |
| ------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native Atlas events, CAS facts and governance    | None                                     | Existing native readers/writers remain authoritative. Representative governed decisions and projection reads qualify the port.                                                  |
| Native Own publication files                     | None                                     | Existing native producer/verifier, before-byte preconditions, partial-write retry and native readback.                                                                          |
| Existing Session database and message admission  | No format migration                      | Host uses public Session APIs; deterministic IDs and durable receipts reconcile an uncertain retry. Reopening must not duplicate Session/message rows.                          |
| `projects/<project-digest>/atlas-ui/v1/objects`  | New immutable artifact envelope          | Content hash, project/access binding, domain validation and unknown-version refusal. Earlier UI does not consume this namespace and must leave it intact.                       |
| `atlas-ui/v1/index.json`                         | New revisioned collection/labels         | Atomic expected-revision writes; changing a title does not change stored result bytes.                                                                                          |
| `atlas-ui/v1` host preparation/operation records | New additive records                     | Immutable previews and fixed intents; recovery reads the persisted operation rather than recomputing from current sources. Unknown or malformed records are not replaced.       |
| Investigation payload v1/v2                      | v2 adds the previous execution reference | Current reader accepts v1; v2 retains previous execution, artifact, manifest and operation digest. Export preserves the payload version.                                        |
| Flow, proposal and screen-map payload v1         | New documents                            | Schema plus domain checks, stable source references, separate human declaration status. Captured screen source is rehashed and reextracted.                                     |
| URL/context state                                | Additive query keys                      | Preserve route identity and explicit query context. At closeout, old `experience=1` URLs redirect to the corresponding V2 destination; they no longer select a second renderer. |

No migration deletes or rewrites canonical Atlas events. Reverting the interface does not reverse decisions already recorded by authoritative native writers. Unsupported documents remain preserved. Clearing the presentation or editing a label never reexecutes an operation.

## Verification boundaries

Core migration tests cover real filesystem/SQLite preservation, native reading and retry identity. Browser fixtures cover presentation, navigation, modal behavior and uncertain-operation recovery. Synthetic fixtures are identified as such; they do not prove native authority or human finding success.

## R1: authentic previous-interface read after a native write

[Run 46584007061](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46584007061) passed its one production-bundle browser test with no skip, retry or flaky result. The product source is [`bb1be13df59258a5c0d3ab73aa5ed70549365eb9`](https://github.com/gustavomhss/hugr-orchestra/commit/bb1be13df59258a5c0d3ab73aa5ed70549365eb9), product tree `cd1c9ad815bc94f43ed86f51f26278a4eeaf0ccf`; the CI snapshot is [`e90861fb63a257b2607520479982f6fb054d9a0a`](https://github.com/gustavomhss/hugr-orchestra/commit/e90861fb63a257b2607520479982f6fb054d9a0a), job `142425316978`.

The test used eleven copied real source files, the generated adapter and the native `draft`/`emit` ports in an isolated corpus. It submitted one fact from the V2 authored form, loaded the actual previous renderer through `experience=1`, inspected its native key and content hash, and returned to V2. It did not merely relabel a V2 page as the previous interface.

| Read phase                | Facts | Projection generation | CAS objects |
| ------------------------- | ----: | --------------------: | ----------: |
| Before the authored write |     3 |                     6 |           3 |
| After the authored write  |     4 |                     8 |           4 |
| Previous interface        |     4 |                     8 |           4 |
| Returned to V2            |     4 |                     8 |           4 |

The complete fact collection remained identical after the write across both later reads. The new fact retained key `d9f6695d34d6a7cc2511612da757b93a366ab252c4521696502e646ad15c9b9f` and content hash `97a302424746d9dfdf21a9df1a5b1a5a8ee53e584eee081ec028d29966ecfee6`. Exactly one `POST /api/atlas/draft` and one `POST /api/atlas/emit` occurred; both returned 200. No page error, duplicate write or extra CAS growth occurred on previous-interface navigation or return.

The preserved artifact is [`15456421930`](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46584007061/artifacts/15456421930), ZIP SHA-256 `0287d5774cc698b63d115a6c3607b3426009f6b57461a475b91f288f2d1a9ded`; it contains `atlas-v2-migration-receipt.json` and the runtime/request records. This is the representative native fact-port proof for AT2-MIG-WRITE. It does not independently qualify every persisted format, host authentication, Session admission or Own publication. R1's separate positive Own publication case failed before writing. R2 then exposed a persisted preview digest mismatch; C21 qualifies the corrected positive publication on its own later source, as recorded below. Neither failure is retroactively relabeled PASS.

## Closeout decision and recurrence delta

PLAN §17 permits reuse of a representative proof by format and requires removal of the covered old path at closeout. The native fact format and writer are unchanged. Preserve the R1 receipt at its tested source as the real previous-interface proof; removing a duplicate renderer does not erase that evidence or require retaining it as a second production product.

The implemented closeout delta, qualified by R2, is:

1. In `v2/navigation-transition.ts`, remove the two legacy escape bypasses and explicitly normalize the outgoing experience to `2`. Preserve the target's query for an explicit versioned link; unversioned internal links retain the existing investigation-context inheritance. Merely removing the bypasses is insufficient because a target query containing `experience=1` would overwrite the default in `investigationHref`.
2. In `atlas.tsx`, canonicalize direct entry and browser-history locations with replacement and an equality guard, as well as links passing through `go`. Keep the existing route aliases and encoded parameters: `unit` supplies its scope without changing a prepared target; `fact` and `memory` retain native IDs; health and explanatory routes retain their declared V2 destinations.
3. Remove the production branches selecting `AtlasRail`, `atlasViews`, `atlasInspector` and the duplicate empty state. Keep one V2 frame/workspace and remove the `experience=1` escape in `v2/workspace.tsx` when the catalog is missing, using the existing retry or explicit unavailable state.
4. Preserve shared authorities and readers. `AtlasSheetHost`, authored forms and `sheets/write` remain the single governed write path. V2 still uses `views/setup`, `activity-data`, `memory-data`, `genesis-data` and shared view types; deleting `views` wholesale would remove active dependencies.

The recurring browser case keeps the real authored write and the existing facts/generation/CAS/no-duplicate assertions. Only the removed-renderer stage changes to old-URL redirection, the same fact identity/content and return to V2. Its test, receipt phase and limits say **legacy URL compatibility**. It does not execute the previous renderer again. The corresponding navigation regression covers explicit old-version URLs, aliases, retained context and idempotence. R1 remains the historical previous-interface evidence; R2 qualifies this routing delta on its identified source.

The legacy renderer removal and recurring old-URL compatibility are technically qualified. Later product/layout changes retain this evidence only where their relevant implementation is unchanged; their affected browser and performance gates are recorded by source. Human AT2-UX-FIND remains a separate existing external requirement: exactly the five formative sessions in the fixed protocol. It does not invalidate the code and migration evidence already obtained.

The aggregate candidate state, final visual observations and remaining external work are recorded separately in `evidence/continuation-qualification.json`; this document neither marks the campaign complete nor changes the authoritative acceptance contract.

## R2: legacy URL compatibility after renderer removal

[Run 46587165797](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46587165797), job `142435749233`, passed 1/1 in 57.528 seconds with no skip, retry or flaky result. Product source [`4cf4064d36f5d99e40e0bc3fed5b68d6c358a4e9`](https://github.com/gustavomhss/hugr-orchestra/commit/4cf4064d36f5d99e40e0bc3fed5b68d6c358a4e9), tree `59dff6156ab633887161e63185286a87330131b7`, was exercised through snapshot `e2b4e5c8d484ce0592fce584b4a1d7123751c5d3`. The snapshot differs only by its CI request file.

The new receipt is `atlas-v2-legacy-url-compatibility-receipt.json`, SHA-256 `8f9a46aa74acd0aae556e94a70a867be4242fd38dabb60dcc532eff5cdeb588e`. Artifact [`15457363066`](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46587165797/artifacts/15457363066) has ZIP SHA-256 `c9c7c56bb4ed58220865f702afd9be5b21977e9f81a40dd11026e3cf740cdc7f`.

The real native write again changes facts/generation/CAS from **3/6/3 to 4/8/4**. Old `experience=1` navigation resolves to V2 while preserving the fact key, content hash and claim above, plus scope and filters. Browser back/forward and return retain **4/8/4**, with exactly one successful draft and one successful emit and no page errors or duplicate effects. This is recurrence of URL and identity compatibility, not a second old-interface execution. [Route run 46587055416](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46587055416), snapshot `df2839335a49a8d81adc9ca1010b20f1bdef80dc`, separately passed 19/19 route/state cases and 77 assertions.

## C21: positive native Own publication and recovery

[Run 46587764063](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46587764063) qualified source [`c2dd4067ced88149ef344109ecf0d5c0af297f99`](https://github.com/gustavomhss/hugr-orchestra/commit/c2dd4067ced88149ef344109ecf0d5c0af297f99), snapshot `464f125d1184fdd93456737b7e8e566301687874`: **14/14 tests, 147 assertions**, including the named real native Own publication case. It prepares advisory content and the full drill closure, survives the public preview schema round trip unchanged, publishes exactly the reviewed bytes, reopens durable intent/preview/receipt, and reconciles a historical retry without overwriting a later edit. The supported effect is local native Own materialization; it does not imply Git publication or model completion.

The R1 boundary-invalid failure and R2 preview-digest failure remain historical failed results. The C21 source projects exactly the four public wire fields while capturing files, removing the extra native receipt field that the schema omitted during reread. The final f6 source has the same Core production/test bytes and reuses this explicit source-bound proof. These records close the previously identified Own-port gap; they do not replace the separate performance result, the incomplete whole-checkout experiment or human AT2-UX-FIND sessions.
