# Universal Plugin Mode — execution plan

Status: WP00 and WP01 complete at the documentation/design gate; universal v1 semantic contract frozen. WP02 pre-extraction conformance specification and baseline are complete; WP03 starts against strict red/green acceptance evidence. See the [evidence ledger](conformance-wp02.md). Product/runtime qualification remains pending. Approved direction: one universal plugin implementation, thin provider adapters, no provider IDE. This plan supersedes the earlier adapter-first sequence, not the existing runtime invariants.

## 1. Frozen baseline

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

## 9. Current integration checkpoint (2026-12-10)

The preceding design and inventory sections are historical. Only Claude is production-registered. The authoritative integration evidence is the [conformance ledger](conformance-wp02.md); its current runtime candidate is `7b009627` with the exact test-only correction `d497f5a`. The frozen contract is unchanged.

| Gate | Current decision |
| --- | --- |
| WP03–05 common/Claude/ACP | Scoped regressions passed, 12 native package typechecks passed; Core broad regression 6,934 pass / 63 skip / 0 fail across 835 files using explicitly recorded predecessor and test-only successor lineage. |
| WP06 Gemini | Private ACP and managed peer qualification only. Production blocked pending official installed-harness subscription, exact execution identity and independent pre-effect tool enforcement. |
| WP07 GLM | Private ZCode protocol, login lifecycle, requested model intent and durable delivery fixtures passed. Actual official account status/entitlement, execution attribution and native pre-effect enforcement remain unqualified. |
| WP08 C12 | Passed the fourth scripted adapter reference proof using existing runner/registry and no production Core/common changes in that cut. Not a fourth real provider. |
| Consumer regression | Full Server/CLI/App/SDK-next/Session UI snapshot wave dispatched; results pending. Scoped production Playwright provider UI already passed. |
| Full release | Draft PR; remaining Linux epic scope, generated-client reproducibility as applicable, ownership/user documentation and final review remain required. No new vendor enabled, no merge until the required evidence is complete. |

The ordinary epic workflow includes Windows unit and Omni jobs; do not trigger it in violation of the owner's Linux-only instruction or modify protected workflows to hide missing evidence. Record actual Linux coverage and differences, including native-lane exclusions and skips. Do not count a snapshot's successful exit as proof of an unexecuted gate.

## 10. Live provider admission checklist (unqualified until proven)

The following is an acceptance procedure, not a claim that an official harness is installed or authorized in CI. Use an owner-authorized isolated Linux test workspace and an official installed standalone CLI version. Do not read or copy credential files, log account secrets, use a real project as a destructive test fixture, or substitute API-key billing for the selected subscription. No vendor IDE.

| Gate | Required receipt | Refusal condition |
| --- | --- | --- |
| A — binary and subscription | Exact official executable/version and digest, documented command and authentication/entitlement observation through the vendor's supported interface. Record only sanitized status and identity. | Unknown account type, unsupported entitlement, missing stable observation, unknown binary, or API fallback. |
| B — effective tool boundary, before prompting | Version-bound evidence of a closed native tool surface, or independently enforced authorization before every enabled native effect; include shell/filesystem/network/delegation, restored settings and final-turn restrictions. Test failures, missing policy, timeouts and denied effects in an isolated non-sensitive fixture; independently observe no side effects. | An ask-path, hook acknowledgement, output event, plan mode or client refusal alone; any unmediated effective capability. Do not submit live prompts before this gate is satisfied. |
| C — exact text execution identity | On the eligible official subscription route, exact requested provider/model/variant and native execution attribution via documented receipts; a minimal benign prompt, one durable acknowledgement and completed response, without unsupported tools or API fallback. | Ambiguous actual model, foreign identity, hidden retry or missing acknowledgement/settlement. |
| D — continuity and process lifecycle | Exact session resume, incremental delivery, interruption, uncertain outcome hold, joined cancellation and process death. Negative controls for wrong native session, model or account and no automatic replay. | Lost state, duplicate delivery, orphan process or unverifiable completion. |
| E — supported tool capabilities and composition | Exercise only previously qualified tool capabilities, existing Orchestra permission/settlement ports and recorded normalized events. Recheck product selection, registration and account status independently. | Any unsupported capability advertised, second policy or state store, forged qualification or unproven fallback. |

Gemini uses the documented standalone ACP and quota observations already described in the adapter README; do not interpret a structured quota response alone as entitlement. GLM uses the pinned official standalone ZCode protocol and browser login; doctor is installation evidence, and a browser completion is not an independent signed-in or entitlement observation. If the installed vendor version cannot provide an authoritative evidence path, preserve its blocked state and record the specific missing capability rather than inventing an endpoint or weakening the contract.

Do not change Core to accommodate the reference fixture. Keep the same registry and existing authorities. A credential-free simulated negative control is valuable but not sufficient for actual subscription or native enforcement qualification. Only enable an adapter after the complete corresponding acceptance decision and exact evidence are recorded.
