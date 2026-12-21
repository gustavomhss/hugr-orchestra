# WP01 — contract design review and consumer inventory

Status: design findings addressed in the frozen [v1 semantic contract](contract.md); pinned tracked-symbol inventory received and assigned to review owners. Runtime verification remains pending. This is a simulated adversarial review performed against code at the frozen baseline, not sign-off by actual external reviewers or independent agents.

## Sources and method

Pinned baseline: `718c8c971e25d254f6f04ebe783048750b8ff6ba`. Read GitHub tree and directly inspected implementation files. The recursive tree returned 25,582 entries and was not truncated; filename filtering identified 128 candidate paths. Those counts are tree entries and candidate paths, not counts of verified consumers. GitHub code search returned no hits even for known symbols, so it cannot prove absence.

A temporary CI snapshot (not the product branch) runs a tracked-file symbol inventory using the existing Linux test-ci workflow and Omni. It outputs matching file paths, not credentials or arbitrary source text. Snapshot: `db113378b5072df1df1371c10c8003cdb46c16d2`; [run 48362038939](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48362038939). Result: 1 pass, 0 fail; Omni positive control passed with five spawns, zero delegated. The five symbol families produced 277 unique candidate paths. The [full path ledger](inventory-wp01.md) records exact matching groups and ownership queues. Textual matching is an inventory aid, not proof of absence of dynamic or generated consumers.

## Confirmed integration seams

| Owner / file | Observed fact at baseline | Contract consequence |
| --- | --- | --- |
| `packages/core/src/session/runner/execution-host.ts` | Existing host interface, registry `of(hosts)`, provider descriptor and ancestry walk. Legacy Claude provider fallback. | Evolve this port; one composed registry, identity validation, shared routing. |
| `packages/core/src/session/runner/llm.ts` | Lines 191–195 resolve hosted eligibility before promotion; line 195 chooses context with a Claude-specific ID check; lines 358–424 own steers, notify and state. | Preserve admission ordering, replace name check with explicit context ownership, reuse ports. |
| `packages/core/src/model-execution.ts` | Lines 147–174 contextual assessment; 201–239 actual hosted assertion. | Same exact eligibility rules in picker and runtime; unavailable stays unavailable. |
| `packages/core/src/tool/task.ts` | Lines 102–105 derive target engine, 144–152 revalidate after authorization, 383–410 add hosted candidates and filter explicit hosts. | Use common route decision; preserve child Session/policy invariants. |
| `packages/schema/src/agent.ts`, `packages/core/src/config/agent.ts`, `packages/core/src/config/upgrade/agent.ts` | Three hard-coded agent engine literal schemas; further config and wire validators found in the tracked inventory. | Single validated identity schema, backward-compatible. |
| `packages/core/src/config/plugin/agent.ts` | Engine assignments are conditional on trusted config. | Do not weaken trust when extending ID schema. |
| `packages/schema/src/model-execution.ts` | Execution assessment already serializes engine as a string. | Prefer existing response shape; avoid gratuitous public schema changes. |
| `packages/core/src/host.ts` and `apps/cli/src/host.ts` | Composition flattens replacements and merges reference layers; Claude currently replaces registry and account node. | One composition-owned registry; no competing last-wins host or catalog references. |
| `packages/core/src/host/catalog-availability.ts`, Claude `src/v2/catalog.ts` | Singular availability/default functions; Claude availability scoped to primary engine. | Compose once; distinguish native connection and hosted subscription. |
| `packages/core/src/system-context/registry.ts`, `builtins.ts` | Current hosted flag suppresses environment/date context. | Explicit capability; native and Claude context regression fixtures. |
| `packages/protocol/src/groups/provider.ts`, `packages/server/src/handlers/provider.ts` | Existing three Claude-specific account/login/code endpoints; provider listing calls additional availability reference. | Preserve old endpoints; one generic safe host status surface later. |
| `packages/app-shell/src/orchestra/chapters/claude-mode.tsx`, `claude-mode-account.ts`, `claude-mode-entry.ts`, `use-claude-mode.ts` | UI selection and login are Claude-specific. | Data-driven qualified host chooser; do not break existing login. |
| Claude `src/v2/host.ts`, `delivery.ts`, `tool-hooks.ts`, `context.ts` | Turn policy, acknowledgment, native serialization and SDK integration coexist. | Extract shared policy by responsibility; keep native translation and state compatibility. |
| Gemini `src/session.ts`, `process.ts` | Qualified fixture transport and subprocess bridge; no registered ExecutionHost. | Move reusable transport after Claude migration; no production enablement. |

## Review 1 — House lens: simplicity, duplicated policy, false claims

| ID | Finding | Resolution in v1 contract | Evidence still required |
| --- | --- | --- | --- |
| H1 | Another broad plugin framework would duplicate the existing runner. | One port, optional small common package, no parallel runner/store or second event bus. | WP03 dependency audit and no duplicate policy implementation. |
| H2 | One "universal" transport would force unrelated vendor SDKs into false parity. | Universal behavioral contract; separate transport when protocol differs. | WP04 Claude regression; WP05 ACP conformance. |
| H3 | Passing mocked ACP tests is not proof of real permission enforcement. | Distinguish declared, negotiated, qualified and permitted capabilities; keep host disabled where evidence absent. | WP06 documented official interface plus live positive/negative qualification. |
| H4 | Provider availability is currently tied to Claude's primary settings; global exposure would make subscription look like an API connection. | Compose one contextual catalog view; distinguish host and provider identities. | Existing UI/server model execution tests and mixed-host integration. |
| H5 | Generic abstractions for every small helper would add code without reuse. | Extraction needs an owner, concrete consumer and regression evidence; no placeholder packages. | WP03 file-by-file review. |

## Review 2 — Lamport lens: identity, causality and recovery

| ID | Finding | Resolution in v1 contract | Evidence still required |
| --- | --- | --- | --- |
| L1 | A successful transport write is not a completed provider turn. | Distinct admission, handoff, acknowledgement and completion boundaries. Existing recovery owns ambiguity. | C03/C04 negative controls, no automatic replay. |
| L2 | Multiple last-wins registry/reference replacements can lose a host silently. | Compose once; reject duplicate host ID or metadata namespace; no independent mutable registry. | C01/C08 registration and concurrent-host tests. |
| L3 | Model mismatch could be confused with provider unavailability and route to a paid API. | Explicit route truth table; unknown/unavailable never silently falls back. Cross-provider inherited native branch is intentional. | C01/C02 mixed ancestry, missing hosts and admission parity. |
| L4 | Correlation by tool names/arguments can be ambiguous under concurrency; post-event evidence is not permission proof. | Stable native identity where available, preserve ambiguity, existing runner settlement authority; keep tested Claude mapping as compatibility. | C05/C07 concurrency, tool failure, denial and recovery fixtures. |
| L5 | Cancellation notification and process death are different facts. | Owning scope settles lifecycle; cleanup uncertainty is explicit. | C06 actual subprocess cleanup and cancellation tests. |
| L6 | Compaction, state migration and live steering may acknowledge or replay the wrong data. | Preserve Context Epoch/host archive split, existing cursor semantics and durable Session IDs. | C04/C10 legacy and interrupted delivery scenarios. |

## Review 3 — Thiel lens: extension cost and product architecture

| ID | Finding | Resolution in v1 contract | Evidence still required |
| --- | --- | --- | --- |
| T1 | Closed enum and Claude-specific UI/account flows make every integration a cross-repo rewrite. | One identity schema, data-driven host selection, existing Claude compatibility routes. | C11 and C12 fourth-adapter proof. |
| T2 | One hard-coded provider per host blocks future extensibility, but an arbitrary model router would be unnecessary. | Declarative nonempty provider identity set; exact host-specific model decision; preserve current single-provider compatibility. | C01/C02 routing and provider/model distinction. |
| T3 | A separate standalone product/plugin manifesto would conflict with the user's unified Orchestra experience. | One Orchestra app and orchestrator, official harness process, no external IDE; no new native plugin format assumed. | Vendor qualification and UX journeys. |
| T4 | Claiming universal feature parity before supported capabilities are proven is a product defect. | Explicit capability/evidence states; do not advertise blocked capabilities or a fake host. | C09/C12 and real provider qualification. |

## Inventory-driven refinements

| ID | Directly inspected source | Observation and resolution |
| --- | --- | --- |
| I01 | `packages/core/src/config.ts`, `packages/protocol/src/groups/config.ts`, `packages/plugin/src/wire.ts`, `packages/app-shell/src/v2-wire/config.ts`, `context/global-sync/utils.ts` | Additional literal engine types/validators and UI filtering would discard new IDs. Reuse the validated ID schema/projection across config, protocol, generated clients and compatibility types. Preserve trusted config gate. |
| I02 | `packages/app-shell/src/hooks/model-execution.ts`, `orchestra/chapters/agents-profile.tsx`, `components/session/session-context-metrics.ts` | Current model list, profile label and metrics read Claude-specific values. Generic selection/metadata projection derives from the same canonical host/turn data; old Claude state remains readable. |
| I03 | `packages/core/src/board/execution.ts`, `board/spend.ts` | Historical cost and subscription classification includes the literal `claude-code`. Preserve historical compatibility; new turns record engine attribution, provider/model and billing evidence distinctly. No catalog-based subscription cost fabrication. |
| I04 | `packages/schema/src/upstream-attribution.ts`, `packages/core/src/util/task-tool.ts`, `modules/maestro/coordination/src/v2/workflow/upstream-provenance.ts` | Legacy Claude Agent/Task provenance exists, while V2 rejects proposals lacking that evidence. Keep legacy decoding and the V2 refusal; new hosted delegation uses real Orchestra child Sessions. |
| I05 | `packages/sdk-next/src/orchestra.ts`, `packages/server/src/routes.ts`, `apps/cli/src/commands/handlers/serve-runtime.ts`, `packages/server/src/handlers/model.ts` | Multiple composition consumers and default/availability reference hooks. Qualify embedded SDK as well as CLI/server; avoid replacing each host/reference independently. |
| I06 | `packages/tui/src/context/editor.ts` | Existing editor authorization header is unrelated to Plugin Mode. No new provider IDE integration and no modification to the unrelated editor path. |

## Decision and release of the next WP

All above findings have a design response; none is claimed as runtime-proven by this review. The v1 candidate retains the existing port and old state IDs. It adds only semantic requirements that have identified consumers and conformance tests. The tracked consumer inventory is now received, its candidate paths assigned to review owners and the contract refined against the newly identified integration seams. Freeze the v1 semantic contract at this checkpoint. WP02 builds the conformance suite and negative controls before runtime extraction. The exact implementation signatures, compilation, runtime conformance, full regression and vendor qualification remain later evidence gates. Any semantic contract change must be explicit and reviewed, not an adapter-specific exception.
