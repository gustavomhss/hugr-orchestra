# Universal Plugin Mode — execution plan

Status: the Common/Core/Claude foundation and private follow-ups through #2002 are delivered. GLM is merged in [PR #2003](https://github.com/gustavomhss/hugr-orchestra/pull/2003). [Section 13](#13-gemini-managed-native-delivery-2026-12-12) and the [production record](production-delivery.md) describe the subsequent Gemini composition and its actual native context/MCP evidence. Historical sections 1–12 and their receipts retain their original scopes; their Claude-only and private-batch statements describe those earlier checkpoints. No historical live A–E checklist is marked complete. [Issue #1979](https://github.com/gustavomhss/hugr-orchestra/issues/1979) records the software delivery and separately disclosed external-service observations.

## 1. Frozen baseline

This section records the original WP00 baseline; current source and decisions are in [section 9](#9-current-integration-checkpoint-2026-12-11).

- Branch: `plugin-mode`, draft [PR #1976](https://github.com/gustavomhss/hugr-orchestra/pull/1976).
- Baseline: [718c8c971e25d254f6f04ebe783048750b8ff6ba](https://github.com/gustavomhss/hugr-orchestra/commit/718c8c971e25d254f6f04ebe783048750b8ff6ba).
- Base: `dev` at `8a5e61a8f522f65f26165bf310a16da079474ad2` when inspected.
- Existing candidate: 12 commits, 25 changed files. Preserve this history; no force push, no new competing product branch, no reset or removal of the Gemini experiments.
- Claude is the only registered external host. Gemini has an isolated qualification transport; GLM is not implemented. Do not enable either.
- The current user-facing name is Plugin Mode; persistent `orchestra`, `claude-code` and `claudeCode` identifiers remain stable.

| Evidence | Candidate / scope | Result |
| --- | --- | --- |
| [Core Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48240134033) | `f8f7969d`, 5 files | 57 pass, 0 fail |
| [Claude Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48240140038) | `f8f7969d`, 5 files | 47 pass, 0 fail |
| [Gemini Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48341247914) | `4338cdd7`, ACP fixture | 12 pass, 0 fail |
| [Gemini Omni Strict Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48342286428) | `718c8c9`, ACP + process fixtures | 16 pass, 0 fail; 4 declared tests, 4 Omni spawns, 0 delegated |
| [Guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48342264952) | `718c8c9` | success |
| [Atlas Guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48342265104) | `718c8c9` | success |
| [Nix toolchain](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48342265050) | `718c8c9` | success; automatically triggered, not a request to add non-Linux runners |

Counts are separate runs at their recorded revisions, not an additive count of unique tests or proof of full product parity. The full Claude suite, Native Mode regression, UI qualification, package typechecks and actual subscription smoke tests are not established for the baseline by these receipts. No external credentials were inspected.

## 2. Ownership inventory

The baseline source directories contain 14 Claude implementation files, two Gemini implementation files, and 17 V2 runner implementation files. The Claude host alone is 727 lines (44,044 bytes). The following inventory covers the adapter source tree and the directly identified integration seams. Pinned tracked-symbol discovery passed in a temporary Linux CI snapshot, yielding 277 unique candidate paths. See [WP01 inventory](inventory-wp01.md) and [review](review-wp01.md). Textual matches are not a guarantee of absence of computed or external consumers.

### Core services: keep authoritative

| Source | Current responsibility | Decision |
| --- | --- | --- |
| `packages/core/src/session/runner/execution-host.ts` | Turn/Authorization/Interface, registry, engine selection, bounded governed gate, state update | Keep the one runner-facing port; refine its descriptors. Do not create a second Session runner. |
| `packages/core/src/session/runner/llm.ts` | Durable promotion, host admission, stream consumption, context, persistence, execution ports | Keep. Replace the Claude-specific context decision with an explicit capability. |
| `packages/core/src/session/runner/host-authorization.ts` and `hosted-call.ts` | Permissions, scopes, filesystem authority, ToolSafety, hooks | Keep one authority. The adapter must honor its decisions and any required restrictions. |
| `packages/core/src/session/runner/host-memory.ts` | Compaction archive and Orchestra todo recall | Keep; adapters only translate documented native compaction signals. |
| `packages/core/src/model-execution.ts` | Contextual model eligibility and assertHost | Keep. Make descriptor/registry resolution consistent with selection, including unavailable hosts. |
| `packages/core/src/tool/task.ts` | Durable child Session admission and model selection | Keep. Remove remaining adapter assumptions only with regression evidence. |
| `packages/core/src/process.ts` | AppProcess/Omni-managed process lifetime | Keep. Shared transport calls it; never add another process manager. |
| Session store, runner journal, Relay, Atlas, Maestro, continuity, tool registry | Existing product domain ownership | Reuse, not move into common and not duplicate. |

### Claude adapter: all 14 implementation files

Paths in this table are relative to `modules/engine-adapters/claude-code/src`.

| File / symbols | Extraction candidate | Must remain specific or compatible |
| --- | --- | --- |
| `executable.ts` | None until another consumer proves a shared need | SDK pin, packaged resources, target and digest checks |
| `sdk.ts` | Scoped lifetime contract; fixture checks | Claude query API, preset, SDK spawn interface, provider error vocabulary and existing deployment |
| `transcript.ts` | Generic record validation if reused | Preserve behavior through existing exports until migration completes |
| `host/options.ts` | Canonical tool availability, seat/Orchestra capability description | Native prompt preset append, tool names, documented settings and instruction options |
| `v2/account.ts` | Shared account-status vocabulary, no credential store | Official account probe, caching behavior and subscription classification |
| `v2/login.ts` | Scoped process ownership where applicable | Official CLI login flow, URL/code parsing and error handling |
| `v2/catalog.ts` | Host contribution to model availability/default | Anthropic account and catalog identity |
| `v2/delivery.ts` | Sequence cursor, ack/exception semantics, ordered selection | Existing Claude metadata, delivery version and compaction/replay meaning |
| `v2/context.ts` | Canonical message/attachment lowering and MCP result translation where genuinely identical | SDK block format, native context channel and supported media |
| `v2/events.ts` | Conformance event invariants; shared projection only when identical | Native SDK event discriminants and usage interpretation |
| `v2/output.ts` | Canonical result/todo settlement helpers if reused | Claude-specific output and edit/diff interpretation |
| `v2/record.ts` | Normalized display contracts, not another UI | Claude-native tool/checklist mapping |
| `v2/tool-hooks.ts` | Once-only settlement semantics | SDK-specific callback shapes and additional context format |
| `v2/host.ts` | Shared turn policy, MCP registry dispatch, input ack, tool correlation and lifecycle helpers | SDK query setup, native input mapping, permission option translation, hook wiring, background-task frames, Claude session ID and resume behavior |

The main host inventory is anchored at the frozen commit: `make` (line 105), delivery selection (168), tool availability (183), correlation `release/claim` (200–204), decisions (213), prompt hooks (306–329), MCP server selection (356), query lifecycle (400 onward), steers (447), event consumption (471 onward), host contribution (530), native background follow (569), MCP server (586), canonical correlation key (612), native filesystem/tool mapping (667–700), stable native session ID (720). These are investigation anchors, not an instruction to move the whole function.

### Gemini adapter: preserve qualification, then extract

| File | Shared destination candidate | Provider-specific remainder |
| --- | --- | --- |
| `modules/engine-adapters/gemini/src/session.ts` | ACP negotiation, connection lifetime, exact config option selection, explicit resume, cancellation and notification handling | Vendor capability profile and any genuinely vendor-specific behavior |
| `modules/engine-adapters/gemini/src/process.ts` | Scoped, backpressured subprocess transport over AppProcess | Resolved executable, fixed command arguments, official environment requirements |
| `modules/engine-adapters/gemini/test/session.test.ts` and `test/process.test.ts` | ACP transport conformance including existing fixture tests | Real vendor qualification remains separate; do not relabel the fixture as a live test |

### Product composition and compatibility debt

- `apps/cli/src/host.ts` contributes the Claude host. Its contribution replaces the registry with one host. Multiple such replacements cannot be combined by last-wins behavior. Compose a single registry once; reject duplicate IDs and state namespaces.
- `packages/core/src/host.ts` has a Claude-specific reference service; `packages/core/src/host/catalog-availability.ts` has singular availability/default reference functions. WP01 must settle aggregate composition and selection ownership without multiple competing overrides.
- `packages/schema/src/agent.ts` and `packages/core/src/config/agent.ts` contain the closed `orchestra | claude-code` engine enum. An extensible, validated identity must preserve decoding old data, refuse unavailable selections, and not require a core schema change per adapter.
- `packages/core/src/session/runner/llm.ts` selects built-in context through `host?.id === "claude-code"`; `packages/core/src/system-context/builtins.ts` skips its context when hosted. Replace the boolean/name special case only with a tested context-ownership contract.
- `packages/core/src/claude-code-account.ts`, provider account endpoints and client bindings, `packages/app-shell/src/orchestra/claude-mode-entry.ts` and `chapters/claude-mode.tsx` still use Claude-specific identity. Preserve old API/config behavior while designing a data-driven host picker and safe account-status surface. Inventory generated consumers before changing public contracts; regenerate rather than manually editing generated client output.
- Module registry, architecture ledger, workspace manifests, lockfile, package exports, distribution resources and ownership skill references must be reconciled in their owning WPs. No speculative workspace/package proliferation. Do not edit protected paths without the repository's required approval.

## 3. Target architecture and non-goals

```text
Orchestra Core (existing SessionRunner, tools, policies, events)
                  |
        ExecutionHost port (existing)
                  |
      Common hosted execution policy
      /           |                \\
 Claude bridge    ACP transport     Other documented transport
 (SDK)             |                    |
                Gemini              future adapters
```

A universal plugin is one implementation of Orchestra behavior and its integration contract, not a promise that vendors implement one common plugin manifest. The runner remains authoritative. Use a single common module only if ownership and dependency analysis justify it. It may depend on Core's exported port; Core must not depend on a product adapter. The composition root supplies the concrete hosts. Keep protocol types out of the universal policy. No new generic framework, tool executor, persistence store, credentials broker, scheduler, state machine, second registry, or vendor IDE.

## 4. WP01 design requirements (frozen in v1 contract)

The following summarizes the original design requirements; [contract v1](contract.md) is the frozen semantic authority. Implementation signatures and evidence are refined in WP02/WP03 without silently changing that contract.

| Contract surface | Required invariant / qualification |
| --- | --- |
| Identity and registration | Stable host ID and unique state key; exact declared providers/models; one composition root; unavailable explicit host remains unavailable. Preserve old IDs and persisted state. |
| Availability and selection | Distinguish installed, authenticated, supported, qualified and selectable. Admission and runtime revalidate exact provider/model/variant. No silent native/API fallback. |
| Capability descriptor | Separate protocol support from proven, enabled capabilities. Missing or unknown capability is unavailable. No universal claim of parity. |
| Turn and event lifecycle | One `ExecutionHost.stream` per provider turn; stable normalized events, ordered publication, known terminal outcome or explicit failure; no duplicate settlements. |
| Context and delivery | One durable admission and ack identity; context ownership explicit; distinguish handed, acknowledged and completed; preserve existing Claude cursor and compaction identity. Never replay uncertain input or effects. |
| Tool bridge | Shared schema/result and scope semantics; keep registry/permission authority in Core; adapter maps only native IDs and documented enforcement interfaces. Provider tool availability requires proven authorization and terminal-turn behavior. |
| Process lifecycle | Use approved AppProcess/Omni seams for new subprocess paths; scoped acquisition, cancel, completion and cleanup with bounded resources. Preserve existing Claude SDK process contract until equivalence is proven. |
| Authentication and billing | Provider-owned official login and billing, capability-qualified account status, no credential extraction or manipulation. |
| Configuration/UI | Selection data derives from registered qualified hosts; keep Native Mode and old Claude settings working. No new engine visible on fixture evidence alone. |

Explicitly resolve ambiguous ownership of a tool event before running it: the runner settles Orchestra tools; native provider events are recorded as provider-executed and cannot be executed a second time. A vendor unable to enforce a required permission boundary is not eligible for that tool capability. Provider notifications are observations, not permission receipts.

## 5. Execution sequence and evidence gates

| WP | Change scope | Required exit evidence |
| --- | --- | --- |
| 00 | Freeze and inventory | Frozen SHA, actual CI receipts, ownership map and known gaps. This document completes the documentation-only cut. |
| 01 | Contract and responsibility design | Complete call-site inventory; explicit state/capability and routing semantics; review findings resolved; one accepted contract revision. No runtime changes. |
| 02 | Shared conformance suite | Tests exercise the real runner ports through scripted transports; negative controls show failures when obligations are absent. Keep the suite vendor-neutral and separate provider fixtures. |
| 03 | Common implementation and composition | Extract by responsibility, one family at a time; no duplicated policy/store; registry composed once; compatibility entrypoints; dependency and generated-contract checks. |
| 04 | Claude migration | Full existing Claude suite and shared conformance, including context/delivery, permission, account, SDK lifetime and native instructions; existing config/session restore; Native Mode unaffected. |
| 05 | Shared ACP/process bridge | Move existing passing Gemini fixtures to shared transport ownership with no functional regression; verify process cleanup, partial frames, cancellation and resource bounds on Linux. |
| 06 | Gemini adapter | Real standalone harness evidence for official subscription eligibility, model identity, lifecycle and permissions; shared conformance plus vendor-specific evidence; unsupported capabilities stay disabled. |
| 07 | GLM adapter | Choose documented official harness and authentication; independently meet the same gates. No speculative CLI or protocol. |
| 08 | Reference adapter, UX and landing | Fourth fixture adapter through registration and existing contract without common/core edits; full Linux qualification, typechecks, generated clients if required, ownership docs, user guides and review; merge only when green. |

Do not count unit fixtures as live subscription qualification. At every cut record exact candidate SHA, changed paths, test scope and receipts. Use Linux CI, scoped gates between cuts, full suite once for the epic. Do not request additional Windows/macOS lanes. Never merge with missing required evidence. Keep PR #1976 draft until readiness. Other sessions may modify dev; verify lease and review conflicts before updating.

The sequence above retains the full-epic evidence obligations. The [owner-approved foundation delivery](#foundation-delivery-approved-on-2026-12-11) defines the separate landing scope and readiness criteria for PR #1976. Its outstanding live WP06/WP07 follow-up does not keep this foundation in draft or block its merge once those criteria are satisfied.

## 6. Shared conformance matrix to implement before extraction

| ID | Required behavior |
| --- | --- |
| C01 | Registration rejects duplicate ID/state key; unknown explicit engine is unavailable; mixed native/hosted parent-child routing remains correct. |
| C02 | Exact model and variant selection, account unavailable and provider refusal; no fallback or request on failed admission. |
| C03 | One stream per turn; ordered blocks; text/reasoning/tool events; no successful empty result on unsupported content. |
| C04 | Durable input acknowledgment, interrupted/ambiguous outcome hold, compaction ownership, replay exclusion and state-key isolation. |
| C05 | Scope and permission denial, terminal turn with no tools, governed skill gate, canonical tool settlement once. |
| C06 | Cancel during setup/active turn, duplicate cancel, peer exit, bounded cleanup; prove process death where a real process exists. |
| C07 | Tool-result identity and correlation under concurrency; do not assert a native call was authorized from a post-event notification alone. |
| C08 | Two simultaneous sessions and independent hosts do not mix state, prompts, tool events or availability. |
| C09 | Unknown/missing capability remains unavailable; declared capability requires evidence before exposure. |
| C10 | Existing Claude state and config decoding; native route; no IDE or credential migration. |
| C11 | UI and wire model availability, selected variant, explicit unavailable state; generated schema consumers remain synchronized. |
| C12 | Fourth scripted reference adapter passes using registry/composition and adapter code only; common/core remains unchanged. |

## 7. Initial adversarial review

Three simulated review lenses, not independent external reviewers. WP01 must resolve these before freezing the contract.

| Lens | Finding | Required response |
| --- | --- | --- |
| House | Common can become a second god module or hide vendor limitations behind wrappers. | Every extracted responsibility has a source owner, consumer and test. Delete duplicate logic; do not add empty modules. |
| House | Existing Gemini fixtures only refuse requested permissions; a successful ACP connection is not a permission boundary. | No enablement until documented enforcement and negative live evidence establish the claimed capability. |
| Lamport | A transport acknowledgement is not proof of a complete turn; a process exit is not proof of a settled tool. | Explicit delivery and recovery semantics, stable IDs, once-only settlement, no replay of uncertain side effects. |
| Lamport | Multiple registry overrides and context flags can silently produce divergent routing. | Single registry composition and deterministic selection; test mixed ancestry and unknown capabilities. |
| Thiel | A universal transport would force unrelated SDKs into a least-common-denominator API. | One behavior contract; multiple protocol transports, only shared where reuse is proven. |
| Thiel | If adding a fourth harness requires changing business policy or enumerations, the abstraction has failed. | Reference-adapter test plus zero common/core changes for the new adapter, with no fictional product support. |

## 8. Stop conditions and next action

WP00 closes the baseline and responsibility inventory; it is not product qualification. WP01 completed the pinned tracked-symbol inventory, simulated review and semantic contract. WP02 creates the shared conformance suite and negative controls before runtime extraction. See [review](review-wp01.md) for remaining evidence obligations. Do not continue adapter-first Gemini development, change its public availability, or begin GLM until the shared core and Claude migration are qualified.

## 9. Current integration checkpoint (2026-12-11)

The preceding design, inventory and stop-condition sections and this 2026-12-11 checkpoint preserve the foundation's original qualification scope. The frozen contract is unchanged and only Claude is production-registered. The [WP08 qualification report](qualification-wp08.md) retains those receipts; its [continuation addendum](qualification-wp08.md#private-adapter-continuation-2026-12-12) and [section 11](#11-current-continuation-checkpoint-2026-12-12) record the later private deliveries. The [conformance ledger](conformance-wp02.md) retains historical failures and corrections.

Source lineage is explicit: broad predecessor scopes use `e0a9d73d717d227d52c0e5f29c5e5ed6d34c3a78`; the 13-path corrective tree is `0a274046918160ba1d2d167023713ca77cdbb9b7`. The documentation-only successor `9ac5b8018831b0c9f8b324631a27033c5a45de8c` changes three existing Maestro playbooks and the maintenance cache paragraph while preserving runtime/test/Turbo bytes; its guide-coverage receipt passed as recorded below. These tree and snapshot identities do not claim that all earlier suites ran again on a final integrated commit.

The reviewed tree `48426f1bf2dae6af147b85faf89d6fc519ebba59` adds a prose-only playbook follow-up with unchanged frontmatter, coverage headings and stable names, plus the Skills E2E locator correction. The Skills correction retains the original 108 assertions and adds seven; its native 65-case successor is qualified on source tree `227659e865098a79d0cec95823f725447f39f968`, before the prose-only follow-up. Research's locator correction is qualified by 105 native cases on tree `a659a5a92ecadc57e175f933cb6c8990beed913d`. The reviewed file-browser runtime/test repair is consolidated in `a7713a0e422bcb0adc707dc197c2afb73416456a`; its 66-case native browser successor and unchanged-workload production benchmark comparison passed. The subsequent `122c539691241fe0fca2471d5197a70febe56bdf` changes only the existing timeline test helper and passed the original 33-case shard-2 bin, preserving the measured production runtime. Final source tree `813560fb4b5a800fc2f637b2f37d390e3d449fe3` adds eight reviewed E2E test/fixture/helper paths while leaving production bytes identical to `a7713a0e`. Its shard-8 and shard-10 successors, combined App/E2E typing and corrected Godfile request are accepted. This freezes qualification of the 30-path source delta relative to `e0a9d73`; only the qualification report, execution plan and conformance ledger are added in the documentation integration. None of these successors retroactively changes a named predecessor receipt. The exact integrated head and its Guards, Atlas Guard and Nix outcomes are tracked in [PR #1976](https://github.com/gustavomhss/hugr-orchestra/pull/1976), without predicting those outcomes or requiring another documentation commit to record them.

| Gate | Current decision |
| --- | --- |
| WP03–05 common/Claude/ACP | Scoped regressions and 12 native package typechecks passed. Full tracked Core reports 6,934 pass / 63 skip / 0 fail across 835 files through the recorded predecessor/test-only correction lineage. |
| WP06 Gemini | Private ACP and managed peer qualification only. No authorized Gemini subscription account is available in this qualification campaign. Production remains blocked on account availability, official entitlement, exact execution identity and independent pre-effect tool enforcement. |
| WP07 GLM | Private ZCode transport, account/login lifecycle, requested model intent and durable delivery fixtures passed. No authorized GLM subscription account is available in this qualification campaign; actual entitlement, execution attribution and native pre-effect enforcement remain unqualified. |
| WP08 C12 | Fourth scripted adapter reference proof passed using the existing runner/registry. It is not a fourth real provider. |
| Claude admission P1 | Closed for the exact tested host: 235 full-Claude passes and corrected native typecheck; both intentional negative failures and the initial red fixture typecheck remain recorded. Modern unknown observation cannot authorize from cached sign-in metadata. |
| Corrective source delta | Full Server 343 pass / 4 skip across 72 files, scoped Core 133 passes across 7 files, Core/Server native typechecks and corrective Godfile/boundaries/Turbo checks passed with cleanup. |
| Broad consumer evidence | Prior Server/CLI/App/SDK-next/Session UI, 868 App browser passes, HTTP modes, generated-client equality, all 15 remaining libraries, Relay/retained checks, standalone hosted proofs and disclosed Desktop scope have accepted receipts. Counts overlap and are not one unique-test total. |
| Maestro | Accepted predecessor/correction union: 990 pass / 3 skip / 0 fail across 144 files. Guide successor [48813066536](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48813066536) passed 139 repaired-bin tests plus 67 overlapping playbook-gate tests; inventory and cleanup passed. Original 138/1 red remains recorded. |
| Configured App E2E | Accepted 11-bin union: 719 pass / 2 existing skips / 0 fail / 0 flaky across 120 unique selected files. All 168 tracked/planned files reconcile to 120 selected and 48 explicit native-default omissions. Original baseline 706 pass / 11 fail / 2 skip / 1 flaky is preserved; one added accessibility control produces 721 final cases. Exact source lineage, exclusions, cleanup and environment differences are in the qualification report. |
| Production session-tab benchmark | The unchanged workload passed six executions / 90 diagnostic trials per run before and after the file-browser repair, with zero wrong/blank/unknown samples. Scenario medians are a scoped observation of one CI pair, without a causal or general performance claim. Final source production bytes match the measured candidate. |
| Final App typing and Godfile | Native `bun run typecheck` (including E2E typing) exited 0 on source `813560fb`. [48820604299](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48820604299) remains a partial/red 1-pass/1-fail wrapper run because its separate Godfile check lacked source history and scanned zero files. The unchanged-source [Godfile successor 48821140659](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48821140659) restores history/target and passes: 7,180 files, 386 existing warnings, 0 errors; three setup/gate wrapper passes, successful cleanup and confirmed branch deletion. Typing is not repeated and no new Omni receipt is claimed. |
| Foundation landing and full epic | Source qualification remains frozen at `813560fb` (30 changed paths), with its three evidence documents. The owner approved this foundation plus the already-qualified WP08 material and private vendor implementations/fixtures as a separate delivery. PR #1976 records the exact resulting head and required Guards/Atlas Guard/Nix outcomes. Merge follows the criteria below; live WP06/WP07 remains mandatory follow-up, both vendors stay unregistered, and full-epic completion is not asserted. |

The ordinary epic workflow includes Windows unit and Omni jobs; do not trigger it in violation of the owner's Linux-only instruction or modify protected workflows to hide missing evidence. Record actual Linux coverage and differences, including native environment differences, exclusions and skips. A snapshot's successful exit proves only the commands and assertions actually executed.

The [qualification report](qualification-wp08.md) also records the frozen planner's distinction between the Windows-only explicit rollback step, the exact-source Omni binary producer, and conditional standalone Atlas product coverage. These are not extra unexecuted Linux test suites or additional passes.

### Foundation delivery approved on 2026-12-11

On 2026-12-11, the owner explicitly approved merging the current Common/Core/Claude foundation as a separate delivery, including the already-qualified WP08 changes and the private Gemini/GLM implementations and fixtures. This changes delivery sequencing; the frozen semantic contract, recorded qualification scopes and production capability requirements remain unchanged.

Acceptance for this delivery requires:

- Preserve the accepted Linux source and receipt lineage in the [WP08 report](qualification-wp08.md), including shared implementation, Claude compatibility/admission, private adapter fixtures and the qualified WP08 regression, UX, generated-client and documentation work. Fixture evidence remains fixture evidence.
- Keep production registration exclusive to Claude. Gemini and GLM remain private, unregistered and unavailable for product execution; no live entitlement, execution identity or pre-effect authority is claimed.
- Complete review and the required Guards, Atlas Guard and Nix checks on the exact integrated PR head. Record that head and the actual outcomes in [PR #1976](https://github.com/gustavomhss/hugr-orchestra/pull/1976); this decision does not assert a completed merge or results for a future commit.

Once these criteria are satisfied, missing live WP06/WP07 evidence does not block this foundation's readiness or merge. WP06/WP07 remains mandatory follow-up: independently qualify each official subscription route, actual execution identity, pre-effect tool authority, continuity and process lifecycle against the [live checklist](#10-live-provider-admission-checklist-unqualified-until-proven). Both vendors remain blocked from production until their respective gates pass. The full epic remains incomplete while those obligations are outstanding.

## 10. Live provider admission checklist (unqualified until proven)

No authorized subscription account is available for either vendor in this qualification campaign, so live qualification is currently blocked. The following is an acceptance procedure, not a claim that an official harness is installed or authorized in CI. Use an owner-authorized isolated Linux test workspace and an official installed standalone CLI version. Do not read or copy credential files, log account secrets, use a real project as a destructive test fixture, or substitute API-key billing for the selected subscription. No vendor IDE.

| Gate | Required receipt | Refusal condition |
| --- | --- | --- |
| A — binary and subscription | Exact official executable/version and digest, documented command and authentication/entitlement observation through the vendor's supported interface. Record only sanitized status and identity. | Unknown account type, unsupported entitlement, missing stable observation, unknown binary, or API fallback. |
| B — effective tool boundary, before prompting | Version-bound evidence of a closed native tool surface, or independently enforced authorization before every enabled native effect; include shell/filesystem/network/delegation, restored settings and final-turn restrictions. Test failures, missing policy, timeouts and denied effects in an isolated non-sensitive fixture; independently observe no side effects. | An ask-path, hook acknowledgement, output event, plan mode or client refusal alone; any unmediated effective capability. Do not submit live prompts before this gate is satisfied. |
| C — exact text execution identity | On the eligible official subscription route, exact requested provider/model/variant and native execution attribution via documented receipts; a minimal benign prompt, one durable acknowledgement and completed response, without unsupported tools or API fallback. | Ambiguous actual model, foreign identity, hidden retry or missing acknowledgement/settlement. |
| D — continuity and process lifecycle | Exact session resume, incremental delivery, interruption, uncertain outcome hold, joined cancellation and process death. Negative controls for wrong native session, model or account and no automatic replay. | Lost state, duplicate delivery, orphan process or unverifiable completion. |
| E — supported tool capabilities and composition | Exercise only previously qualified tool capabilities, existing Orchestra permission/settlement ports and recorded normalized events. Recheck product selection, registration and account status independently. | Any unsupported capability advertised, second policy or state store, forged qualification or unproven fallback. |

Gemini uses the documented standalone ACP and quota observations already described in the adapter README; do not interpret a structured quota response alone as entitlement. GLM uses the pinned official standalone ZCode protocol and browser login; doctor is installation evidence, and a browser completion is not an independent signed-in or entitlement observation. If the installed vendor version cannot provide an authoritative evidence path, preserve its blocked state and record the specific missing capability rather than inventing an endpoint or weakening the contract.

Do not change Core to accommodate the reference fixture. Keep the same registry and existing authorities. A credential-free simulated negative control is valuable but not sufficient for actual subscription or native enforcement qualification. Only enable an adapter after the complete corresponding acceptance decision and exact evidence are recorded.

## 11. Current continuation checkpoint (2026-12-12)

The foundation and the following private implementation work are delivered to `dev`. The [qualification addendum](qualification-wp08.md#private-adapter-continuation-2026-12-12), [verbatim continuation archive through #2001](qualification-continuation.md) and [current issue #1979](https://github.com/gustavomhss/hugr-orchestra/issues/1979) preserve the scoped receipts and historical failures.

| Delivery | Implemented behavior | Acceptance scope |
| --- | --- | --- |
| [#1994 — Gemini Core/MCP](https://github.com/gustavomhss/hugr-orchestra/pull/1994) | Turn-scoped HTTP MCP uses the actual Core runner; Core settlement precedes joined transport cleanup and durable acknowledgment. | Private integration against scripted ACP peers. |
| [#1995 — GLM process/Core/MCP](https://github.com/gustavomhss/hugr-orchestra/pull/1995) | Fresh managed process per turn, exact legacy cold resume before V4 subscription, independent command reconciliation, joined cleanup and durable uncertain-outcome hold. | Private integration against scripted native-protocol peers. |
| [#1996 — GLM tool registration](https://github.com/gustavomhss/hugr-orchestra/pull/1996) | Supported legacy create/resume receives the current exact Orchestra MCP allowlist; text-only and terminal turns pass `[]`. Bootstrap identity is checked before prompting. | Adapter/configuration behavior plus pinned upstream source review; not installed-vendor enforcement. |
| [#1998 — GLM isolated instructions](https://github.com/gustavomhss/hugr-orchestra/pull/1998) | Explicit per-Session profile projects canonical Core instructions to the native file convention; process/file cleanup precedes acknowledgment. | Real Core/peer integration plus native source-build loading/reconstruction; the subsequent #2001 proof covers native-generated request delivery and refresh with literal local replies. No authentic-inference or provider-admission claim. |
| [#2001 — GLM native text turns](https://github.com/gustavomhss/hugr-orchestra/pull/2001) | Accepts strict passive native lifecycle notices and empty activity UI metadata; ordinary error cleanup avoids masking the protocol failure with an artificial input-pipe error. | Two real native V4 turns through Core, canonical instructions in actual native HTTP requests, nonempty cold resume and joined cleanup, against a local text fixture. GLM suite and typecheck pass. |
| [#2002 — private instruction profiles and lifecycle](https://github.com/gustavomhss/hugr-orchestra/pull/2002) | Gemini projects current Core instructions to a Session-owned auxiliary `AGENTS.md`; GLM owns fixed native configuration and binds it in profile identity v2. Joined cleanup precedes acknowledgment; uncertain delivery remains held. | Complete package suites/typechecks plus actual native GLM A/B/C interruption and no-replay evidence. Gemini remains managed-peer/Core evidence; all live A–E limits remain. |

These deliveries do not reopen the accepted foundation or qualify a live provider. Private account composition, durable delivery, Core execution and the managed process/MCP bridge are implemented. Only Claude is production-registered.

### Final private implementation receipts

[PR #2002](https://github.com/gustavomhss/hugr-orchestra/pull/2002) combines Gemini's private instruction-source composition with the GLM configuration/lifecycle work:

| Check | Result and scope |
| --- | --- |
| [GLM package Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49035730005/job/150830001706) | 121 pass, 0 fail, 1,372 assertions; 80 Omni spawns, 0 delegated. Product candidate `5a6d02f3b43a82b7e46e2785ea50df13ae3ffb94`. |
| [Gemini package Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49036442733/job/150832315992) | 71 pass, 0 fail, 674 assertions; 49 Omni spawns, 0 delegated. Combined candidate `c1e0c5d2390bab377e95631e3f96bdd69c6b78f2`. |
| [GLM/Gemini package-native typechecks](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49036505175/job/150832520589) | Both exit 0 on the combined candidate. |
| [Actual native GLM lifecycle](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49036542610/job/150832644643) | 1 pass, 0 fail, 269 assertions; 17 Omni spawns, 0 delegated. CI-only child `482c93f6abb2d97007941b789bc4d77851e078e5` of the combined candidate. |

Only Gemini files changed between the first and combined product candidates; GLM source, shared Core/Common and dependencies are identical, so the GLM suite is reused without another run. The subsequent documentation changes add no product/test change. Required final landing guards and temporary-branch cleanup are recorded in the PR and issue.

The native lifecycle fixture retains completed A/B turns, full instruction request content and exact cold resume. C waits for literal partial text in the real Core before actual Session interruption; its process and both owned files are gone afterward while the exact uncertain handoff remains. An explicit D continuation fails before another process/request. There are three native processes/main requests, one native title request and only two acknowledgment boundaries. C's direct input ACK is admission evidence, not a completed native outcome. The [initial failed attempt](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49035885753/job/150830508963) is preserved: cleanup and hold were observed, then the fixture reread an input ID after nested asymmetric matching. Capturing and validating that primitive before the assertion corrected the fixture without changing adapter code or weakening receipt requirements.

### Remaining admission work

The existing [A–E checklist](#10-live-provider-admission-checklist-unqualified-until-proven) and [contract](contract.md) remain the acceptance authority; this summary adds no gate.

- **Native effects:** GLM's fixed private configuration disables runtime plugin contributions and default MCP discovery, preserving explicit Core MCP servers. Its main-session allowlist remains in use. Separate workspace-hook admission and official plugin preparation are not disabled by that configuration, so full Gate B remains unqualified. Gemini's exact-version native-effect enforcement also remains unresolved. Account availability alone does not establish these semantics.
- **Canonical context:** the [GLM profile](../../../modules/engine-adapters/glm/README.md#private-isolated-instruction-profile) has native-generated request and refresh evidence, including the v2 configuration in the latest A/B/C run. The [Gemini profile](../../../modules/engine-adapters/gemini/README.md#private-isolated-instruction-profile) now implements the documented auxiliary-workspace rule source and per-turn refresh composition. Its actual Core/peer checks do not yet establish installed-vendor loading or model-request content. The native 20,000-token aggregate rule budget can demote content; the local 24,000-byte cap and conservative `@` reference refusal are explicit limits, not proof that the entire native request includes the source. Neither file is a second context store or an instruction-only acknowledgment.
- **Live identity and lifecycle:** each selected official subscription route still needs its original executable/entitlement, actual model/variant attribution and live text/continuity/interruption receipts. Literal local replies and managed ACP peers cannot supply those. No authorized Gemini or GLM subscription account is available in this campaign.

The contract does not require `role=system` universally, optional mid-turn steering or a separate instruction-only receipt. A supported vendor context channel may use its native role and representation while preserving native prompt ownership and the existing input/uncertain-outcome rules.

The [Gemini CLI v0.73.0 README](https://github.com/google-gemini/gemini-cli/blob/v0.73.0/README.md) directs free individual/Google AI Pro/Ultra access to Antigravity. Its organizational Code Assist and paid API/Vertex routes do not replace the approved personal-subscription route.

### Continuation condition

The authorized private implementation and its scoped regression work in #2002 are complete. Issue #1979 remains the finite tracker for the original external admission requirements. Resume qualification when a supported vendor mechanism or an authorized official environment can supply a specific missing receipt; a repeated continuation request alone is not new evidence.

Do not repeat completed installation/capability probes, general foundation qualification, selector-only fixtures or the native A/B/C proof to restate the same unqualified status. There is no further generic fixture or cleanup campaign queued for this batch. Full provider admission remains open until the corresponding original A–E obligations are met.

## 12. Production delivery checkpoint (2026-12-12)

The owner has explicitly required usable Gemini/GLM delivery after the private implementation batch and confirmed that developer accounts are unavailable. The [prospective production record](production-delivery.md) changes the earlier private-batch delivery decision: supported source-bound software can be released on the recorded native integration evidence and per-user native runtime admission. The historical A–E live-service observations are not marked complete or reinterpreted as fixture results.

[PR #2003](https://github.com/gustavomhss/hugr-orchestra/pull/2003) registers the GLM host in the one existing product registry, supplies the native standalone provider composition, binds owned configuration/context to each Session and requires main-request attribution before completed-input retirement. Native ZCode retains account credentials, provider selection and its inference loop. Core retains Session policy, tools, permissions, settlement and recovery. The [installation guide](../../guides/plugin-mode.md) describes the full supported Linux source runtime; no released vendor binary or authenticated developer account is claimed.

Fresh native credential presence and eligible model observations are prerequisites for a GLM turn, but they do not verify current subscription entitlement, remaining quota or real-service acceptance. The new production record keeps those limits explicit. A real provider refusal does not become a completed input or an API fallback.

Gemini's installed runtime and actual managed-Session account observer now avoid treating quota output as authentication. Its supported native permission/profile composition is being completed separately; the PR and [issue #1979](https://github.com/gustavomhss/hugr-orchestra/issues/1979) carry the current result. GLM registration does not qualify Gemini automatically.

The source and receipt ledger in the production record replaces neither the earlier failed jobs nor the foundation's accepted evidence. Required final-head Guards/Atlas status, any other required check and the actual merge identity are recorded in PR #2003. No general foundation rerun, provider-version search or developer-account request is part of this continuation.

## 13. Gemini managed-native delivery (2026-12-12)

The same prospective delivery decision now applies to the standalone Gemini composition. The CLI registers the host in the existing registry, with one global account/runtime owner and Session-bound owned native workspaces. The product keeps the vendor's native account routing and default prompt components. It does not require an API key, introduce another Core owner or infer sign-in from installation.

Official CLI 1.5.29 completed the managed A/B proof in [49049806193](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49049806193/job/150875874550): 119 assertions, five Omni spawns, zero delegated. The same native conversation resumed in a new process with only the current Core instructions in each actual main request. Each round admitted its exact current Core MCP transport, received the real owned echo response and completed with ordinary text; native process and both owned files were gone before completion. Literal localhost responses do not establish real-service inference or subscription entitlement.

The failed earlier body-carrier experiment remains [49048806721](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49048806721/job/150872603264). Native resume kept the first agent body. Managed v3 fixes that concrete behavior with a static agent and one explicit refreshable rule file, without enabling ambient customization inheritance. Private v1 identity remains compatible. The [production record](production-delivery.md#gemini-managed-native-delivery) records the exact native artifact, source composition, paired actual-Core fixture evidence, generated lock, typechecks and failed attempts.

The supported initial route uses exact Google model IDs without variants or untranslated API options, text input and a complete rule projection within the documented per-file limit. Native configuration, executable identity and account route are rechecked before handoff. Unknown/signed-out Gemini status permits a requested managed setup without changing the displayed observation or Claude's existing account gate. Actual setup still owns the authentication verdict.

The software delivery closes the implementation/registration gap under the owner's prospective release decision. Historical live A–E observations remain explicitly unperformed, with their original scope; no developer-account request or generic fixture campaign is queued to restate that limitation. The final product PR records exact-head required checks and the verified merge identity.


