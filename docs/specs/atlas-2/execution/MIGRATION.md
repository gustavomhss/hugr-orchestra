# Atlas 2.0 — migration and preservation

Contract: **AT2-R1**, commit `5feb6851cada9e1a763cb6cb4c71c99bd8339391`.
Baseline: `63a39556ca5d54dc5a0f881853eb26b4d54dbc9f` (accepted BASE).

This is an implementation inventory. A listed destination does not itself constitute runtime acceptance. The continuation evidence registry records the exact tested source and environment. Human finding tasks remain governed by AT2-UX-FIND.

## Routes

Normal chapter navigation now enters Atlas 2.0. `migrateAtlasHref` adapts old internal links and the command palette while preserving the investigation's scope, selection, reading, preparation target and operation. Explicit `experience=1` remains a temporary compatibility path for the migration proof; it does not receive new product functionality.

| Existing route | Atlas 2.0 destination | Identity retained |
| --- | --- | --- |
| `overview` | Purpose search, four investigation entries, learning paths and saved investigations | Current scope and reading |
| `explore` | Map/list, screens, flows, changes and proposals | Scope, canonical object, relation, filters and viewport cache |
| `unit/<path>` | Exploration scoped to the encoded path | Path as scope; an already prepared target is not changed |
| `fact/<key>` | Full fact detail | Native key, evidence and recorded version |
| `review` | Candidate, stale, held and governance review | Native fact/proposal IDs and item outcomes |
| `activity` | Host receipts and native history | Operation, Session, native event and change identities |
| `genesis` | Operations: health/maintenance and discovery | Review questions, producer configuration and native outcomes |
| `architecture` | Explanatory paths through the actual implementation | Source paths and manifest; no execution claim |
| `ownership` | Scope document, responsibility, policy and publication preparation | Explicit ownership scope and original work target |
| `how` | The fact-to-context explanatory path | Step, source and reading |
| `memory/<member>/...` | Agent/project/task memory and checkpoint-specific resume | Native member, task, event, prior Session and attempt |

`facts` and `queries` are additive destinations. Selecting an object never implicitly rewrites the query scope or preparation target. Source inspection preserves the originating manifest; opening a current file is a separate action.

## Action surfaces

| Existing surface | Destination / public execution port |
| --- | --- |
| `add-fact` | Knowledge library or object context → authored fact form → existing governed emit |
| `edit` | Current fact detail → revision form → existing edit command |
| `classify` | Current fact detail → classification form → existing classify command |
| `link` | Fact relations → link form → existing relation command |
| `ratify` | Review → native proposal decision with reason and actor/token → existing decide |
| `rule` | Memory proposal → review rule and scope → existing memory decision |
| `promote-all` | Review → scoped, frozen batch preview → native promote |
| `promote-result` | Per-item promotion outcome, with refused and accepted items distinguished |
| `verify` | Queries → explicit native verification kind, scope, target and quantifiers |
| `reconcile` | Operations → health/maintenance → native merge check |
| `mine` | Operations → discovery → configured native mining, progress and results |
| `producers` | Operations → discovery → producer configuration |
| `iv-delegate` | Operations → discovery → selected native interview questions and model |
| `hotset` | Operations → health/maintenance → native context-size inspection |
| `territory` | Ownership → explicit declaration with exact path/glob preview |
| `republish` | Ownership → immutable native Own preview → explicit local materialization and receipt |
| `respawn` | Memory → select exact checkpoint or explicit current-memory mode → preview → host delivery |
| `retire` | Current fact → explicit retirement, native refusal for protected authority and retained history |

Reusable authored forms remain on their existing authoritative commands. The shared modal guard protects edited fields, a submitted command and focus return. Their UI reuse does not introduce a second writer.

Root verification (`scope="."`) is explicitly refused because the qualified native verification scope does not represent the repository root. The query requires a directory or file and does not silently substitute an empty scope. Local Own materialization is not a Git commit, push or pull request. A delivered Session receipt establishes durable message admission; `started` records the request to start, not model completion.

## Persistent formats

| Format or port | Change | Compatibility requirement and proof surface |
| --- | --- | --- |
| Native Atlas events, CAS facts and governance | None | Existing native readers/writers remain authoritative. Representative governed decisions and projection reads qualify the port. |
| Native Own publication files | None | Existing native producer/verifier, before-byte preconditions, partial-write retry and native readback. |
| Existing Session database and message admission | No format migration | Host uses public Session APIs; deterministic IDs and durable receipts reconcile an uncertain retry. Reopening must not duplicate Session/message rows. |
| `projects/<project-digest>/atlas-ui/v1/objects` | New immutable artifact envelope | Content hash, project/access binding, domain validation and unknown-version refusal. Earlier UI does not consume this namespace and must leave it intact. |
| `atlas-ui/v1/index.json` | New revisioned collection/labels | Atomic expected-revision writes; changing a title does not change stored result bytes. |
| `atlas-ui/v1` host preparation/operation records | New additive records | Immutable previews and fixed intents; recovery reads the persisted operation rather than recomputing from current sources. Unknown or malformed records are not replaced. |
| Investigation payload v1/v2 | v2 adds the previous execution reference | Current reader accepts v1; v2 retains previous execution, artifact, manifest and operation digest. Export preserves the payload version. |
| Flow, proposal and screen-map payload v1 | New documents | Schema plus domain checks, stable source references, separate human declaration status. Captured screen source is rehashed and reextracted. |
| URL/context state | Additive query keys | Pure navigation regressions and browser back/forward/source-inspection journeys; explicit versioned links stay authoritative. |

No migration deletes or rewrites canonical Atlas events. Reverting the interface does not reverse decisions already recorded by authoritative native writers. Unsupported documents remain preserved. Clearing the presentation or editing a label never reexecutes an operation.

## Verification boundaries

Core migration tests cover real filesystem/SQLite preservation, native reading and retry identity. Browser fixtures cover presentation, navigation, modal behavior and uncertain-operation recovery. Synthetic fixtures are identified as such; they do not prove native authority or human finding success.

The exact CI runs, final visual observations and remaining external gates belong in `evidence/continuation-qualification.json` once collected. This document intentionally does not claim PASS before those results exist.
