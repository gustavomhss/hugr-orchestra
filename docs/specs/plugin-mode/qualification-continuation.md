# Plugin Mode — continuation evidence through PR #2001

This file preserves the complete body of [Issue #1979](https://github.com/gustavomhss/hugr-orchestra/issues/1979) as observed after PR #2001 merged on 2026-12-12. It is a historical evidence record. Subsequent receipts and the current remaining scope belong in the issue and execution-plan §11; later findings do not retroactively change the scope of an earlier receipt.

---

## Why

The Common/Core/Claude Plugin Mode foundation was delivered in [PR #1976](https://github.com/gustavomhss/hugr-orchestra/pull/1976), merge `cd2f12e432f30f2e8f7e07ac4e66ece719291259`. Gemini and GLM have private implementations and qualified fixtures, but neither has the live evidence required for product admission. No authorized subscription accounts are available for the current qualification campaign.

This issue tracks the remaining WP06/WP07 delivery. The foundation remains delivered; only Claude is production-registered. Generic browser-login status/cancellation and private GLM account composition already exist and are not new implementation tasks here.

## Current delivery and Gemini profile decision — 2026-12-12

The private Gemini MCP bridge is delivered in [PR #1994](https://github.com/gustavomhss/hugr-orchestra/pull/1994), merged to dev as `83d55dfb50e09af08ec1a9ef2f1978e6b699a4db`. It connects turn-scoped MCP calls to the actual Core runner, preserves governed admission and acknowledgment, and joins cancellation/HTTP cleanup. Its exact-candidate [Linux suite](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48936984573) passed 63 tests with 0 failures; [Common/Gemini package-native typechecks](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48936988222) and landing guards passed. These are private integration receipts, not live provider admission.

A bounded source/documentation review examined a custom primary-agent profile as the next possible native control and instruction channel:

| Question | Documented support and remaining limit |
| --- | --- |
| Select a custom primary agent | The [official ACP reference](https://antigravity.google/docs/ide/extensions/acp/#flags) supports `agy acp --agent <name>`. This selects a discovered agent name; it does not attest which profile bytes were loaded. |
| Close the built-in tool surface | The [plugin frontmatter reference](https://antigravity.google/docs/build-plugins/) describes a built-in tool allowlist but always includes `send_message`. The [subagent table](https://antigravity.google/docs/subagents/) lists a different default. Neither establishes an Orchestra-only MCP surface. |
| Exclude default components | The [CLI v1.2.1 changelog](https://antigravity.google/docs/changelog/) describes `excludeDefaultComponents: true` as excluding default prompt sections and built-in tools. Its precedence over the always-included communication tool is unspecified in the reviewed documentation. Removing native prompt sections also requires resolving the existing prompt-ownership contract. |
| Supply and update canonical instructions | The [custom-agent Markdown body](https://antigravity.google/docs/subagents/) is a documented system-prompt channel. The reviewed ACP options and resume contract do not establish profile refresh, incremental instruction updates, or append-versus-replacement behavior on the same native conversation. |
| Control MCP inheritance | Plugin frontmatter describes workspace MCP/customization inheritance. The reviewed pages do not establish its precedence relative to session-supplied ACP MCP servers. |

Repository review at the merge above found no missing Core context store or runner: canonical inputs and delivery acknowledgment already exist. The current private adapter intentionally sends labeled user-channel qualification text. Writing a startup profile or completing an ordinary prompt would not prove that a resumed native session accepted changed system instructions.

**Decision:** retain the current private, unregistered state under the existing contract. This review does not prove that the vendor capabilities are impossible; it establishes that this profile route is not yet sufficiently specified or qualified for admission. A named-agent selector is feasible private plumbing, but by itself closes neither native-tool control nor canonical context delivery. It is deferred until it can be part of a complete supported behavior; it is not an additional acceptance gate.

**Continuation condition:** resume this branch of implementation when materially new official semantics or authoritative supported observations resolve the tool/profile/context questions above. Account availability alone does not close them. Do not repeat installation, capability-declaration receipts, selector-only fixtures or general CI to restate this decision. No vendor prompt, account operation, product registration or new runtime wrapper was performed for this review. The pinned 1.5.29 executable receipt and all historical results below retain their original scope.

## Private GLM transport delivery — 2026-12-12

[PR #1995](https://github.com/gustavomhss/hugr-orchestra/pull/1995) was merged to `dev` as `32494c66a6de0865a0e23dcdb18f3573b9bd5a08` and delivers the missing private process-to-Core path. It composes the existing durable delivery with a fresh managed `app-server` process, bounded V4 text/tool observations, independent command reconciliation and the shared turn-scoped Core MCP endpoint. Exact resume supplies the fresh MCP descriptor through the pinned legacy `session/resume` method before subscribing to the same V4 conversation. Native observation IDs do not become execution IDs.

The process waits for Core tool settlement while the MCP client is alive; process and HTTP cleanup join before durable acknowledgment and the terminal event. Failed or uncertain outcomes keep the handoff hold. The implementation accepts the canonical local workspace identity only and refuses dynamic mid-turn recovery snapshots. It does not create a second executor, permission engine or history store.

The final [Linux GLM suite](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49007329516) passed **106 tests, 0 failures, 998 assertions**, including all six new actual Core runner cases; the [GLM package-native typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49007333597) exited 0. The unchanged Common/Gemini package checks exited 0 in the initial combined type run, and [Gemini MCP/runner regressions](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49006789715) passed 15 tests. The PR retains the initial two TypeScript errors, their two-line correction, exact snapshot identities and evidence-reuse scope. Final guards passed 78 rules with 0 gates and 0 errors; both dependency advisories were justified. All five temporary CI branches were cleaned up and independently confirmed absent.

These are real Core/SQLite/AppProcess/HTTP integrations against scripted local protocol peers. They are not authenticated ZCode model execution or evidence for native instruction/tool governance. Public exports and product admission remain unchanged. This closes the private GLM transport implementation identified in this continuation; it does not reopen the delivered foundation or turn source-level vendor gaps into more generic fixture work. The remaining A–E decisions below retain their existing requirements.

## Main-session GLM tool registration — 2026-12-12

[PR #1996](https://github.com/gustavomhss/hugr-orchestra/pull/1996) was merged to `dev` as `c9ad352f520fda679c6c678e701c172a71494e04`. The merged tree is exactly the validated candidate tree `42bf3e7dfca05dadeeb68232902fefedaedccf1d`, including the session Core from #1990. The implementation and pinned upstream source references are recorded in the [GLM module README](https://github.com/gustavomhss/hugr-orchestra/blob/c9ad352f520fda679c6c678e701c172a71494e04/modules/engine-adapters/glm/README.md).

The pinned upstream legacy setup supports `toolAllowlist` through runtime configuration, built-in registration, MCP selection and late MCP resolution. This follow-up uses that supported path for `session/create` and cold `session/resume`, while retaining V4 subscription, text command admission and independent command receipts. Every new process receives the current exact Orchestra MCP list; text-only and terminal turns receive `[]`. The bootstrap response must identify the reserved main interactive session and exact local workspace.

The pending marker records the real bootstrap method; the creation UUID is the legacy JSON-RPC request ID, not a fictitious V4 command receipt. Existing finite V4 fixtures keep their original contract. Failed bootstrap still preserves the hold and prevents prompt submission/replay.

The integrated [Linux GLM suite](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49011130689/job/150750423269) passed **110 tests, 0 failures, 1,092 assertions**, including all ten actual Core runner cases; Omni observed 69 spawns and zero delegated processes. The [package-native GLM typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49011134266/job/150750435839) exited 0. [Required guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49011134242/job/150750435935) passed 78 rules with zero gates, warnings or errors, and the [Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49011134198/job/150750436045) passed. Both final test/cleanup workflows succeeded; all six temporary CI branches were independently confirmed absent. The PR preserves the initial assertion-order failure, its one-line correction, the successful pre-integration run and the final integrated receipts. These results demonstrate the private adapter against scripted protocol peers and real Core/SQLite/Omni/HTTP integration; they do not establish installed-vendor enforcement or authenticated inference.

**Remaining qualification:** this integrates a supported main-session registration restriction; it does not establish every effect of native hooks, plugin startup or additional MCP connections, nor canonical per-session instruction delivery. The complete A–E admission decision remains pending and the provider stays private. The earlier observation that V4 creation lacks an allowlist remains true, but that limitation no longer describes the selected private bootstrap route.

**Gemini alternative checked:** the [official Gemini CLI v0.73.0 README](https://github.com/google-gemini/gemini-cli/blob/v0.73.0/README.md) explicitly excludes the free/Google AI Pro/Ultra route and directs it to Antigravity; the remaining `gemini` routes are organizational Code Assist or paid API/Vertex. Its separate tool/prompt controls therefore do not justify replacing the approved personal-subscription route. The current `agy` qualification decision above remains in force.

## Canonical context continuation decision — 2026-12-12

A bounded source review checked the instruction/context entry points at ZCode `82a618d43999f50b22115cfba5d602ec2c6b9e8b` against the existing Orchestra contract. This was source inspection only: no vendor execution, authenticated request, model prompt or new fixture run.

The contract does **not** require `role=system`, a field called `systemPrompt`, mid-turn steering or a separate instruction-only receipt. A supported meta-user/context mechanism can satisfy the existing context-delivery obligation if it preserves native prompt ownership, the Session, updated Orchestra context and the existing input acknowledgment/uncertain-outcome rules.

| Reviewed mechanism | Supported behavior and actual remaining limit |
| --- | --- |
| Native file-backed instructions | The [context source options](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/contracts/src/interfaces/context-source.port.ts) resolve user/workspace instruction files. The [native refresh implementation](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/core/src/runtime/methods/context-refresh.ts) already preserves prior announcements and appends changed/removed-file deltas from its current source snapshot. The runtime's ability to apply deltas is not missing. The reviewed [public create/resume schemas](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/packages/shared/src/zcode-protocol/index.ts) do not expose per-session instruction content or a per-session instruction-source path. |
| `context_refs` | The [V4 sendText schema](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/packages/shared/src/zcode-protocol-v4/command.ts) accepts a reference to the session's already-imported shared context, without a new body. The reviewed public producer is `session/create.importedHistory`; [creation refuses an existing session](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/bootstrap/src/zcode-protocol/server-operations.ts). No public operation to add/update that body in the existing conversation was identified in this review. |
| `source.extension` | The [official input-source design](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/docs/design/v2/conversation-input-source.md) defines extension identity as provenance for display and attribution. It accompanies ordinary text; it does not itself change the native instruction source. |

**Decision:** no complete additional adapter implementation for canonical instruction updates was identified from these public entry points in this pin. The concrete missing integration is a supported per-session source/input for Orchestra instructions that can be updated while resuming the same native conversation without replacing shared user/project instruction files. This is not a claim that every future or unexamined vendor mechanism is impossible. Sending a labeled private qualification envelope remains implemented; neither a label nor an initial-only import proves the remaining semantics.

The Core already supplies canonical context, Context Epoch deltas and durable delivery. Another context store, metadata-only adapter change or repeated foundation/fixture campaign is not needed. Continue this branch when official semantics or authoritative supported observations establish the missing integration. The native-effect and authenticated A–E obligations remain separate and unchanged.

[Documentation reconciliation PR #1997](https://github.com/gustavomhss/hugr-orchestra/pull/1997) was merged as `254ebf1982682d8163f8f7462aa3a69f5ebfc66c` and records the delivered private work and the remaining admission boundary without reattributing historical evidence.

## Private isolated GLM instruction profile — 2026-12-12

[PR #1998](https://github.com/gustavomhss/hugr-orchestra/pull/1998) was merged to `dev` as `c0793a68efb63e661bb34606b6cd59f42f3a2b0a`. The merged tree `75edd0dc2950fdcff00604b0313475b3e53d680a` exactly matches validated candidate `9e2fb6f08dd93b60760ead83dab702a3c763c91d`.

**Continuation of the context decision:** the earlier public-API review remains valid, but a per-session API field is not the only supported input. The native file convention can be composed through an explicitly isolated execution profile. Preserving every global GLM preference is not an obligation in the frozen contract; its legacy environment-preservation requirement is specific to Claude. The new mode declares separate native user configuration instead of silently claiming global settings inheritance. This uses the existing contract, not a new exception or relaxed admission gate.

The private caller explicitly supplies `configuration: "isolated"`, a controlled root and absolute native storage/session/account/provider paths. The adapter keeps the real workspace/cwd and native conversation, derives a stable instruction location from Core/native Session and workspace identity, and uses the pinned official `.zcode/AGENTS.md` convention. It does not discover, read or copy account/provider files. The [module documentation](https://github.com/gustavomhss/hugr-orchestra/blob/c0793a68efb63e661bb34606b6cd59f42f3a2b0a/modules/engine-adapters/glm/README.md#private-isolated-instruction-profile) links the native source and declares configuration ownership.

Core HostedDelivery remains the sole context/cursor authority. The file materializes current seat instructions plus complete baseline/system updates; user input retains history without duplicate instruction fields. UTF-8 and the native 100 KiB per-file limit are checked before exclusive creation. Preparation finishes before the pending handoff. The durable profile fingerprint prevents introducing, removing or changing the mode/paths on an existing conversation. The pending marker includes the instruction digest. Process, MCP and owned-file cleanup join before acknowledgment; failure/uncertainty retains the existing hold. Native profile/config/storage directories remain.

| Exact-candidate Linux evidence | Result |
| --- | --- |
| [GLM 49015985783](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49015985783) | **118 pass, 0 fail, 1,297 assertions**; all 8 new cases passed; Omni 78 spawns, 0 delegated. |
| [Gemini regression 49015990066](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49015990066) | **63 pass, 0 fail, 523 assertions**; default Common serialization preserved; Omni 44 spawns, 0 delegated. |
| [Common/Gemini/GLM typechecks 49015994762](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49015994762) | All three existing package-native commands exit 0; complete-output wrappers and Omni pass. |
| [Guards 49015982771](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49015982771) and [Atlas 49015982826](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49015982826) | 78 rules, 10 changed paths, zero gates/warnings/errors; Atlas passed. |

All three initial workflows and cleanups passed; temporary branches were independently confirmed absent. No correction/rerun was needed. The PR retains snapshot identities, independent reviews and the scope of each receipt. The three-turn Core case verifies a real changed seat, SystemContextRegistry baseline/delta and rehydration of an already-delivered delta. Error cases preserve input/state before handoff; cancel preserves hold and joins cleanup. The concurrency case covers two real instruction-file scopes, not simultaneous official-vendor executions.

**Boundary of the #1998 fixture receipt:** the private GLM instruction source is now implemented. Installed-harness file consumption/refresh, subscription entitlement, actual inference identity and the complete native-effect/lifecycle gates remain unqualified. Gemini's context decision is unchanged. No real account/model request, native provider execution, product registration, additional context store or replacement harness was introduced.

## Native GLM instruction loading and empty-session resume — 2026-12-12

**Local-loading result: the isolated profile now has real native source-build evidence for local instruction loading and reconstruction on an empty-session cold resume.** The [final Linux test](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49022033141/job/150785701094) passed **1 test, 0 failures, 133 assertions**, with **16 Omni spawns and 0 delegated processes**. The [cleanup job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49022033141/job/150786579369) also passed. Documentation and the caller prerequisite are recorded in [PR #2000](https://github.com/gustavomhss/hugr-orchestra/pull/2000).

### Exact scope and provenance

The executed [CI-only snapshot](https://github.com/gustavomhss/hugr-orchestra/blob/c97cca7116596f6addf85ad5854a489bcd1676f3/modules/engine-adapters/glm/test/native-instruction-no-account.ci.test.ts) is `c97cca7116596f6addf85ad5854a489bcd1676f3`, tree `ef33787a676fa583c7e9adc1a971277e289cd5d0`, a direct child of PR #1998 merge `c0793a68efb63e661bb34606b6cd59f42f3a2b0a`. Only the disposable test and `.ci-run.json` were added. Production code, host registration and the frozen contract were not changed.

The proof reuses the existing R2 toolchain/source pins: ZCode `82a618d43999f50b22115cfba5d602ec2c6b9e8b`, Node **24.14.0**, pnpm **10.33.2**, frozen lockfile and lifecycle scripts disabled during install. The official filtered CLI build succeeds with unchanged tracked vendor source and lockfile. This is a build of pinned official source, not a vendor-released Linux executable. Native observation runs with `ZCODE_RUNTIME_ENV=development` solely to obtain the official DEBUG file diagnostic; the fixture verifies that no `.env` entry exists in the cwd ancestry before startup.

| Observed phase | Evidence |
| --- | --- |
| A — native initialization | The delivered `ZCodeInstructionProfile.snap/open` writes A. A real app-server, PID **3231**, uses `session/create` and `skills/referenceCatalog`; the native `context.built` section matches the full **909-byte** expected rendering, including distinct user/workspace sources and Unicode beyond the 100-character preview. |
| Persist empty native Session | The public `session/goal {action:"clear"}` control operation has no existing goal, returns `startedTurn:false`, and persists only local Session/control state. Its snapshot remains empty, with no selected model, turn or active tool calls. This is explicit fixture preparation, not a model prompt. |
| B — fresh-process cold resume | After A's process and owned file scopes close, the helper opens revised text at the same profile path. PID **3245** uses `session/resume` on the same native Session/database/workspace, followed by the Session catalog observation. The full **915-byte** native context matches B and excludes A's marker. |
| Identity and cleanup | Both phases have profile identity `c562f048be67a7c5059f34f2f8bac8ee1a79ff766e3b26220e5e9ca95610ca0b`; both snapshots remain empty and unbound. Both observed PIDs are gone after the managed scope, both owned instruction files are removed, and the workspace `AGENTS.md` digest is unchanged. This is not an audit of every workspace path or the entire process tree. |
| No model/account execution | Client requests contain zero model prompts, model selections or login operations; configured MCP servers are empty. The fixture is not an authorized subscription account, and no inference or native-effect enforcement is inferred. |

The final run recorded these SHA-256 values:

| Item | SHA-256 |
| --- | --- |
| Built CLI, identical before/after observation | `c9c13a6b3f91b133f0143256ac3739a88275efcd79f5a71a85361e32f2d909d5` |
| Vendor lockfile | `8b5308e01bbc9f73a3cac898dbab573592e7042f48968422e51262e7ac4b8977` |
| Caller-owned empty provider baseline | `30b9237c970b59dcc89d535cb5dc12018a346350e372416d2a2d08d903d9a3fc` |
| Instruction file A | `4dc430bf1184fb694302441de55a2ed9766f1eaa7c54da6abddc746ae7744572` |
| Instruction file B | `9f45f1cd958eebdddaa541ea81ac2cc603782f36483634a1578e067dccc94108` |
| Rendered native context A | `bcfde89aad39eb54e6ace7aa46388df72632e4bb5441922ab4635be27a3040d2` |
| Rendered native context B | `c97a30b967e2999700373e9b5768453f2316e446c13d66ca0a7ad2ed7f2a22f2` |

The context hashes include runtime fixture paths; they identify these observations, not portable golden values or a reproducible-build claim.

### Native provider baseline prerequisite

When both provider-path overrides are explicit, the [official CLI preparation path](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/cli/src/provider-runtime-env.ts) returns them without materializing the bundled baseline. The caller must supply a valid existing Built-in Release. A missing baseline stops registry initialization after storage and before RPC service. The [official Release decoder](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/packages/provider-node/src/zcode-builtin-release.ts) and [rule schemas](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/packages/provider/src/config/rule-data-schema.ts) accept the test's `schemaVersion:1`, `revision:0`, and empty provider/model rule arrays. This fixture contains no provider, model, endpoint, account or credential configuration. The personal-provider and account files start absent; no real account files are discovered or copied.

### Preserved failed attempts and corrections

| Snapshot / run | Result and bounded correction |
| --- | --- |
| `a207e413ce1447b6e32d800c6c6caf42a3bb445b` / [49019723669](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49019723669/job/150778183640) | Vendor build and integrity checks passed. Native observation failed before A's receipt; an abort during failed-test cleanup masked the original error as an input-pipe failure. **0 pass, 1 fail, 58 assertions; 14 Omni spawns.** The observed native PID was gone. Diagnostic correction preserves the primary failure and closes normally on ordinary errors, reserving abort for cancellation. |
| `5727c35d11befce7e22a1f87f7053b25a1c0843f` / [49020498496 attempt 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49020498496/job/150780730760) and [attempt 2](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49020498496/job/150781686801) | Both stopped in pnpm before generating the CLI or starting a native process: `ERR_PNPM_ENOENT` renaming a temporary `tsup/node_modules` directory to `esbuild`. Each had **0 pass, 1 fail, 37 assertions; 11 Omni spawns**. The same snapshot was retried once unchanged; these runs add no instruction evidence. |
| `ca253c8afd5b51453b11fa5803ccda41dc801249` / [49021478318](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49021478318/job/150783900346) | Build passed. Preserved diagnostics showed the native CLI ending after **32 storage frames**, before its first capability response, with no reverse request or Session creation. **0 pass, 1 fail, 58 assertions; 14 Omni spawns**; observed PID gone. The explicit builtin path was nonexistent. Source inspection established the missing-baseline prerequisite above; stderr was not retained, so the exact native thrown error was not claimed as observed. |
| `c97cca7116596f6addf85ad5854a489bcd1676f3` / [49022033141](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49022033141/job/150785701094) | Valid empty builtin baseline materialized in the fixture; A and B passed as recorded above. All native content/identity/empty-state assertions were retained. |

The fixture now permits at most one in-place repeat of the exact frozen pnpm install, only for that single observed complete-output `tsup/esbuild` rename error. Its original nonzero receipt is retained, the lockfile must remain unchanged, and a second failure is fatal. No native process/model retry is added. **The final successful run did not use this installer recovery**: installation succeeded on the first attempt. All four temporary branches were independently confirmed absent after successful cleanup jobs; the two attempts of run 49020498496 share one branch. No broad product suite was repeated.

**Boundary of the earlier loading proof:** native local loading/reconstruction for this empty-session sequence is complete. It does not prove instruction announcement/delta delivery to a subsequent model request, authenticated inference or entitlement, a vendor-released Linux distribution, live compaction, active-turn lifecycle, complete native-effect control, or provider admission. Existing A–E obligations and the Gemini decision remain unchanged; only Claude is production-registered.

## Native GLM requests and nonempty conversation resume — 2026-12-12

**Current result: two real native text turns now complete through Core, with current canonical instructions in the native-generated HTTP requests and a cold resume of the same nonempty conversation.** This closes the bounded account-free request-delivery/refresh question. The responses are literal local fixtures; this is not authentic inference, subscription or provider-admission evidence. Product changes and documentation are in [PR #2001](https://github.com/gustavomhss/hugr-orchestra/pull/2001).

### Implementation and native evidence

The unchanged official ZCode source pin remains `82a618d43999f50b22115cfba5d602ec2c6b9e8b` (CLI 0.18.4), built using Node 24.14.0, pnpm 10.33.2 and the frozen lockfile. The actual Core Harness, SessionV2, SystemContextRegistry, private `ZCodeTurn.stream` and native app-server run against an isolated supported personal-provider configuration. Its ephemeral `127.0.0.1` HTTP endpoint returns fixed text, uses an obvious non-secret sentinel and forwards nothing. Native runtime mode is production with an explicit child environment. No account, login, real model or paid endpoint is used.

The first two native runs exposed ordinary text-path compatibility gaps that the scripted peers had omitted:

- Strictly accept the six-field `computer-use/operation-event` variants `turn-started`, `turn-completed` and `turn-failed` for the current submitted Session. These remain passive; V4 evidence plus the independent command query alone establish completion.
- Accept only the empty `activitySummaryDismissed` UI marker, with a safe nonnegative timestamp and empty work/subagent/workflow arrays, in patches or initial snapshots. It is emitted for real-user input without requiring background activity.
- Close stdin normally on ordinary protocol errors, reserving abort for cancellation. This avoids a deliberate writer abort masking the protocol error as an input-pipe failure; genuine cleanup failures still prevent acknowledgment.

The existing positive peer, refused-bootstrap regression and state-projection case cover these changes. No second execution authority, broader activity support or production registration is added.

### Successful final candidate

Product candidate: `6fbc7f0e108546b94ffcfc7a643ac81906460a87`, tree `9e212d2a9127211a1088980a657a6bb7757dd0a0`. Each final CI snapshot directly extends this candidate and adds only its CI request/test helper.

| Validation | Immutable snapshot | Observed result |
| --- | --- | --- |
| [Native requests, run 49031793103](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49031793103/job/150817259471) | `7408cf47459dd6e051e214aa257878e949b76231` | **1 pass, 0 failures, 188 assertions**; 16 Omni spawns, 0 delegated; **2 main requests and 1 native title request**, no fixture HTTP errors. |
| [Whole GLM package, run 49031797947](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49031797947/job/150817274316) | `a858466aa0d2ecfc1ba966eb3f1a1b0df0986d3f` | **118 pass, 0 failures, 1,300 assertions**, 10 files; 78 Omni spawns, 0 delegated. |
| [GLM package-native typecheck, run 49031801788](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49031801788/job/150817287081) | `4cfb1386cb6f27b2d8dcd473cb048f418159af9c` | Typecheck exit 0; CI helper 1 pass, 0 failures, 5 assertions; 1 Omni spawn, 0 delegated. |

A's actual native HTTP body contains the full seat instructions and canonical Core context; its ordinary user envelope excludes duplicate instructions. B changes the seat text and context and uses a distinct native PID against the same Session/database/workspace/profile identity. B retains A's historical instructions, prior user envelope and literal assistant reply, then includes the complete changed-file instruction announcement before the current user envelope. Instruction comparisons trim surrounding whitespace. Each request records the exact requested fixture model; that is not actual GLM model attribution.

The pending delivery and unretired input are observed at HTTP receipt. Independent native command queries match the command/input/turn and report accepted/completed-success. Both exact literal assistant replies are persisted by Core; final cursors advance and pending delivery is removed. The observer at the actual acknowledgment state transition verifies the owned process and instruction file are already gone. Native PIDs 3230 and 3243 are distinct and gone; diagnostics are untruncated with empty stderr. Workspace instructions, tracked native source, lockfile and built executable remain unchanged.

| Identity | SHA-256 or Git object |
| --- | --- |
| Native test blob | `7fd81e0cd2bfc13ee3d66bdb73f05f69fa171eb8` |
| Native snapshot tree | `967e6bdee6e803dc86f72bc3eec8265e97461f70` |
| Native executable, before and after | `1f5ac9fbfb7aa60b0af966480ed323748591ea80d50ff0161685ddb93019c9f2` |
| Frozen lockfile SHA-256 | `8b5308e01bbc9f73a3cac898dbab573592e7042f48968422e51262e7ac4b8977` |
| Captured A request JSON | `af439afbd3632918a4ed250994a1f2a8dd58048877ae5aec331956e87c03e839` |
| Captured B request JSON | `b9d53aa1cd8337e4af41f357a8468eb40e67ddd449be152a450879ecc07d40b3` |

Request digests hash reserialized captured JSON, not raw HTTP packets. Build digests establish within-run identity, not reproducible builds. The final install succeeded on its first attempt; no installer recovery or native retry was used. The existing two-turn acceptance assertions were retained; the final fixture also logs HTTP counters and hashes during cleanup.

### Preserved failed native attempts

| Snapshot and run | Failure and correction |
| --- | --- |
| `6416164dc1b936e60cd69b90d7d3cd78ad08ce5e`, parent `aabcc1fed88b66be26ed772344023ca9c166cd16`; [49030251144](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49030251144/job/150812280799) | Build passed; adapter rejected the ordinary native `turn-started` lifecycle notice. Intentional abort during failure cleanup masked the protocol failure as `ZCode private turn input pipe failed`. **0 pass, 1 failure, 54 assertions**; 14 Omni spawns, 0 delegated. PID 3451 gone; stderr empty. Fixed the strict passive lifecycle subset and ordinary-error cleanup. |
| `be68309480c25a7563bd77a2cc38e731d82f9d6d`, parent `efc2a8fcf3b77d7b07ce586f7634bb4549e15aa5`; [49031052640](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49031052640/job/150814875964) | Lifecycle notice accepted; the initial ordinary user-input V4 frame contained the previously unsupported empty `activitySummaryDismissed` marker. **0 pass, 1 failure, 64 assertions**; 14 Omni spawns, 0 delegated. PID 3219 gone; stderr empty. Added only this empty passive metadata subset. |

These failures occurred before a completed turn receipt. Neither failed snapshot independently recorded the final HTTP request count, so neither establishes a zero-request count. Both retained the built executable unchanged.

All seven temporary CI branches from this continuation are independently confirmed absent. Their cleanup jobs succeeded, including final native [150818148548](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49031793103/job/150818148548), package [150817653153](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49031797947/job/150817653153) and typecheck [150817756033](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49031801788/job/150817756033). The superseded candidate's package/typecheck runs [49031056163](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49031056163) and [49031059038](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49031059038) also passed and were cleaned.

**Landing receipt:** [PR #2001](https://github.com/gustavomhss/hugr-orchestra/pull/2001) merged to `dev` as `2929b8d47df1a6ef0793df263f34b72916854c26`, tree `fc3bb65103d3bb3a6c8a4f7871afa6f1f789245b`. Final head `4da42987cb79c0c17289d780f5d62736241b9db7` adds only the two documentation paths to the tested product candidate. [Guards 49032891110](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49032891110/job/150820826107) passed: 78 rules, 7 changed paths, 0 gate/warn findings and 0 errors. [Atlas guard 49032890994](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49032890994/job/150820825462) passed with no Own-anchored path changed. Frozen execution-plan §§1–10 remain byte-identical. The merge preserves the concurrent release PR #1999; comparison against the reviewed head shows only that release's nine unrelated paths, leaving all seven reviewed Plugin Mode paths unchanged.

**Remaining boundary:** the bounded native request-delivery, refresh and nonempty cold-resume question is complete. Literal replies and synthetic usage counts do not establish model reasoning/obedience, subscription entitlement, authentic model attribution, vendor-released Linux packaging, active-turn interruption, live compaction, complete native-effect governance or network/process-tree isolation. Existing A–E obligations and the unresolved Gemini context/effect decisions remain unchanged. Only Claude is production-registered. No duplicate fixture or new admission gate is required by this result.

## Existing contract

Use the unchanged [live provider admission checklist, gates A–E](https://github.com/gustavomhss/hugr-orchestra/blob/cd2f12e432f30f2e8f7e07ac4e66ece719291259/docs/specs/plugin-mode/execution-plan.md#10-live-provider-admission-checklist-unqualified-until-proven), the [semantic contract](https://github.com/gustavomhss/hugr-orchestra/blob/cd2f12e432f30f2e8f7e07ac4e66ece719291259/docs/specs/plugin-mode/contract.md), and the existing [qualification ledger](https://github.com/gustavomhss/hugr-orchestra/blob/cd2f12e432f30f2e8f7e07ac4e66ece719291259/docs/specs/plugin-mode/qualification-wp08.md). Preserve their evidence scopes and historical failures.

Each provider must independently satisfy:

| Gate | Required evidence | Gemini | GLM |
| --- | --- | --- | --- |
| A — official binary and subscription | Exact standalone executable/version/digest; supported authentication and authoritative entitlement observation on the selected subscription route. | Incomplete: pinned binary observed below; subscription pending | Incomplete: source-built CLI observed below; vendor release and subscription pending |
| B — native tools before prompting | An independently demonstrated closed native tool surface, or authorization before every enabled native effect, including final turns, restored settings and delegated work; negative controls independently observe no denied effects. | Unqualified: strict-mode coverage unresolved; source review below | Unqualified: main-session allowlist implemented through legacy setup; complete native-effect coverage and installed-vendor enforcement remain unproven |
| C — actual text execution | Exact requested provider/model/variant and independent execution attribution; one durable acknowledgment and a completed benign response. | Pending | Pending |
| D — continuity and lifecycle | Exact resume, incremental delivery, interruption, uncertain-outcome hold, joined cancellation and process death; no automatic replay. | Pending | Pending |
| E — supported capabilities and composition | Only proven capabilities, using existing Orchestra authorization/settlement; qualified product registration, account state and selection. | Pending | Pending |

## Execution order and limits

1. Start with Gemini, then qualify GLM independently. Use an authorized isolated Linux fixture and each vendor's official standalone CLI; no vendor IDE or substitution of API-key billing for the selected subscription route.
2. Establish gate B before sending any real model prompt. A client permission refusal, hook acknowledgment, post-effect event, visibility filter or successful login is insufficient by itself.
3. Record exact source, installed binary, commands, sanitized observations, negative controls and CI receipts. Do not read/copy credential files or include secrets/raw account data in evidence.
4. If the official version cannot provide an authoritative observation or effective enforcement, record the specific missing capability and retain the blocked state.
5. Keep scope-appropriate regression checks for implementation changes and the required landing gates. Existing fixture receipts remain fixture evidence; they cannot satisfy the live gates.

## Gate B source review — 2026-12-11

Reviewed Orchestra `3357754bfc943daa6f2ece42b2d0eb37a437e73e`, the pinned ZCode source below, and current official standalone CLI documentation against the already observed `agy` 1.5.29 identity. This is source/documentation evidence, not a new native-effect test. No account, login, model request or credential inspection was used.

### Existing Orchestra authority

The existing [`Turn.authorize`](https://github.com/gustavomhss/hugr-orchestra/blob/3357754bfc943daa6f2ece42b2d0eb37a437e73e/packages/core/src/session/runner/execution-host.ts), [hosted authorization](https://github.com/gustavomhss/hugr-orchestra/blob/3357754bfc943daa6f2ece42b2d0eb37a437e73e/packages/core/src/session/runner/host-authorization.ts) and [hosted call](https://github.com/gustavomhss/hugr-orchestra/blob/3357754bfc943daa6f2ece42b2d0eb37a437e73e/packages/core/src/session/runner/hosted-call.ts) already enforce Session/step scope, terminal-turn refusal, permission decisions and ToolSafety. A vendor must honor refusals before effects, apply returned input/domain restrictions and settle the returned after hook against the real result. Orchestra tools continue through `Turn.execute`.

The [NDJSON bridge](https://github.com/gustavomhss/hugr-orchestra/blob/3357754bfc943daa6f2ece42b2d0eb37a437e73e/modules/engine-adapters/common/src/ndjson-process.ts) owns process transport/lifetime, not per-tool authorization. Existing [sandbox controls](https://github.com/gustavomhss/hugr-orchestra/blob/3357754bfc943daa6f2ece42b2d0eb37a437e73e/packages/core/src/tool-safety-sandbox.ts) constrain a process's filesystem/network access; permissions granted to the harness also remain available to its in-process tools. Neither a blanket wrapper nor rejection of an output event supplies the missing native interception. No new Core permission engine or runtime wrapper is justified by this review.

### Gemini: documented candidate, version-bound coverage unresolved

The [CLI reference](https://antigravity.google/docs/cli/reference/) and [settings page](https://antigravity.google/docs/settings/) describe `toolPermission: "strict"` as requesting approval for all tool actions, including reads and operations matched by an allow rule. The [agent-settings page](https://antigravity.google/docs/agent-settings/) excludes reads. These conflicting descriptions do not establish installed 1.5.29 behavior.

[CLI Deny rules](https://antigravity.google/docs/permissions/#cli-fine-grained-permissions) cover targets within documented file, command, URL and MCP namespaces. They are a candidate for closure, not a complete native-effect inventory; `mcp(*)` also blocks Orchestra calls on that surface. The [plugin hook contract](https://antigravity.google/docs/build-plugins/#lifecycle-hooks) explicitly ignores nonzero command-hook exits. Successful hook denial alone therefore cannot establish independent failure-closed authorization.

Missing evidence: exact-version enforcement and effective policy across ordinary/final turns, restored settings and delegated work. No documented account-free non-model command that exercises this native permission/effect path was identified. Existing initialization and authentication-refusal receipts do not reach it. Plugin validation or direct execution of an Orchestra hook would not test the vendor's enforcement.

### GLM: V4 visibility and conditional broker are insufficient

At [ZCode `82a618d43999f50b22115cfba5d602ec2c6b9e8b`](https://github.com/zai-org/ZCode/tree/82a618d43999f50b22115cfba5d602ec2c6b9e8b), the [V4 schema](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/packages/shared/src/zcode-protocol-v4/command.ts) has no general closed native-tool allowlist for creation. A per-turn disallowlist filters the provider's tool list, while the [call runner](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/core/src/tool/executor/call-runner.ts) resolves registered tools without repeating that visibility check.

The upstream [executor note](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/docs/issues/tool-executor-legacy/02-executor-does-not-enforce-turn-visibility.md) records this as source reading, `needs-triage`, without a reproduced native run. Its blob is `01389852f01059833136a0a08afed3cb5acc1d48`; the reviewed call-runner blob is `806eecc0c26ec97c40837080b1afded758e586b1`. Native permission checks still run, so this is not evidence that every hidden call bypasses all policy.

The [permission flow](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/core/src/tool/executor/permission-flow.ts), blob `495cfe88908ef5b5f7d62edad64db351160512a2`, returns on a native allow or tool-approval `proceed` before requesting the broker. Refusing broker requests is not mandatory authorization of every call by Orchestra. Legacy session creation/resume has a genuine empty-allowlist candidate: [built-in registration](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/core/src/tool/handlers/index.ts) and [MCP selection/late resolution](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/core/src/runtime/methods/mcp.ts) honor it in the main runtime. [V4 cold restoration](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/bootstrap/src/zcode-protocol/v4-bridge.ts) does not pass that list; [delegated runtimes](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/core/src/runtime/methods/subagent.ts) derive different lists. This does not reproduce a reachable escape from an initially empty runtime or qualify complete final/restore/delegation coverage, and it does not justify silently replacing the selected V4 route.

### Admission decision and next useful evidence

Gate B remains **unqualified for both providers**, independently of the account gap. Account access alone would not close it. Resume native qualification when an exact official runtime offers a supported mandatory pre-effect authorization path, or independently enforceable closed native tools, with the complete required lifecycle coverage. Then exercise real attempted effects and independently observe denial, including missing/failed authorization, timeout and settings/restore/delegation/final-turn controls, before any model prompt.

The completed account-free installation/capability/process receipts below remain valid within their original scope. Repeating them or the general sandbox suite would not resolve this question. Both adapters remain private and unregistered; the frozen contract and delivered foundation remain unchanged.

## Account-free qualification receipt — 2026-12-11

### Gemini: native Linux proof passed

The source under qualification is `fb261b4fd238f0a04684a6c28b97be018a07d8d6` (foundation plus documentation hygiene). The disposable [snapshot `1a27efbd751953e027ac6012071295491d801d51`](https://github.com/gustavomhss/hugr-orchestra/commit/1a27efbd751953e027ac6012071295491d801d51) adds only `.ci-run.json` and `modules/engine-adapters/gemini/test/native-no-account.ci.test.ts`. Product source, workflows and the admission contract are unchanged.

[Run 48854352684](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48854352684), attempt 1, push event on that exact snapshot, passed on Ubuntu 24.04 x64 / Azure. [Test job 150227966886](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48854352684/job/150227966886) reports **1 pass, 0 fail, no test skips, 25 assertions**, and **Omni positive control pass: 6 spawns, 0 delegated**. The test took 3,649.79 ms; Bun's complete test run took 4.43 s. Cleanup job 150228615510 passed; the temporary branch was independently confirmed absent after completion. The exact test source was independently reviewed; review is evidence about this narrow probe, not approval of full provider admission.

| Observation | Actual result |
| --- | --- |
| Standalone executable | `agy --version`: `1.5.29`; archive SHA-512 verified before extraction |
| Help command | `agy acp --help`: exit 0; stdout 0 bytes, stderr 2,254 bytes; neither stream truncated |
| ACP initialization | Protocol `1`; agent `Antigravity ACP Server`, version `1.5.29` |
| Advertised authentication methods | `oauth-personal`, `gemini-api-key`, `agent-platform`; advertised IDs alone prove no account, entitlement, or selected route |
| Unauthenticated setup | `session/new` refused with code `-32000`, message `Authentication required` |
| Client calls | 0 prompts, 0 authenticate calls, 0 registered reverse callbacks observed, 0 session updates |
| Setup cleanup | Observed ACP PID `2923` no longer existed after the transport scope ended |
| Idle interruption | Separate ACP PID `2935` observed alive, then gone after fiber interruption; 0 protocol requests and no active model turn |
| Binary stability | Identical executable SHA-256 before and after all commands |

The official installer was inspected, not executed. Only its manifest-pinned executable member was extracted into a disposable fixture; no IDE was installed. Each child received explicit HOME/XDG/TMP directories and environment with inheritance disabled. The proof does **not** claim an offline or hermetic sandbox: vendor networking and telemetry were not disabled. PID checks cover the observed processes, not an independently inventoried descendant tree.

#### Exact public provenance and integrity

- [Official installer](https://antigravity.google/cli/install.sh), SHA-256: `62966c07365423bd4dc209355060744058fb30d60f5323e2d360e39de64e5042`.
- [Captured Linux amd64 manifest](https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/linux_amd64.json), SHA-256: `d8450dece366f2fb64bf6d08da06ed267c3b5088a64e2c6c18ef4cdc4adc8f37`. Its exact captured bytes are embedded in the snapshot test and emitted in the CI discovery receipt; the current endpoint may change.
- [Pinned archive](https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.29-4984632496750592/linux-x64/cli_linux_x64.tar.gz): 117,410,993 bytes; SHA-512 `c1a8daa2fba8a7e03d2281c524bf48ff8f76d83d8f91b8dda24d9638b913eed3c98a83bc7b2d3e46ca285ce908bc363ac0d04332a37b53ffa24bab989f892c26`.
- Executable SHA-256, before and after: `1cb441ddb6f4dd38e8c3a1e1bf1e11b9509da7a2deac5d1e9bba9de27111a608`.
- Test source SHA-256: `38f5eab2126a85e445bfc060481b950a8a55493b0b15e8ec971e2dccf0bdd9b8`; Git blob `2b53557bd2545c4e6411fe528a55f941bd870c4f`.
- Request SHA-256: `7af15cb89c70bc042e19bb593b78a171f214e49368359dda44837db9deb6bc40`; Git blob `ff15135d029a5d79c36e4d372600f06790ad9d09`.
- Snapshot tree: `367c7a9cf26c227a0202b82c6516e45eccf65163`.

#### Original failed attempts retained

| Run and snapshot | Result and actual boundary reached | Focused correction |
| --- | --- | --- |
| [48852523703](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48852523703), `8c855cd364c90a85bcfd640f5ccfd412c40c4df5` | Failed: transfer/write did not finish before the 130-second test timeout; 0 passes, 2 failures including Omni's zero-spawn control. No vendor process was reached. The evidence does not isolate a Bun defect from a transfer problem. | Replaced the transfer with bounded curl through existing AppProcess/Omni; retained the URL, size and SHA-512; total test budget became 180 seconds. |
| [48853526721](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48853526721), `41bcb40bd002161fafb65641b789c0b8e461799d` | Failed: verified archive, native version 1.5.29 and unchanged executable; help exited successfully but stdout was empty. 0 passes, 1 failure; Omni passed with 4 spawns. ACP negotiation was not reached. | Captured both bounded help streams in the probe; the successful run then observed the help on stderr. The production CliObservation implementation was unchanged. |

The successful run is a new reviewed probe revision, not a relabeling or retry of an unchanged failing test. Cleanup jobs succeeded and all three temporary snapshot branches were independently confirmed absent.

#### Admission decision

This closes the account-free executable/unauthenticated-process observation only. Gate A remains incomplete because subscription entitlement and the selected authenticated route are unproven. Gates B–E remain pending. In particular, refusal before session creation proves neither native-tool prevention nor inference identity, and interrupting an idle process does not qualify active-turn cancellation or resume. No real model prompt or login was attempted.

### GLM: initial pinned-source distribution review

At pinned ZCode source `82a618d43999f50b22115cfba5d602ec2c6b9e8b`, the [root package](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/package.json) is version `4.2.0` and the [standalone CLI project](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/package.json) is `0.18.4`. These are distinct version namespaces. At the time of that source review, neither had been observed from an installed CLI; the subsequent source-build receipts below add a CLI observation.

The inspected official [GitHub release v4.0.0](https://github.com/zai-org/ZCode/releases/tag/v4.0.0) contains macOS/Windows assets and checksums, but no Linux standalone CLI asset. The official [Linux downloads](https://zcode.z.ai/en/docs/install) are described as desktop applications. The pinned [README](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/README.en.md) documents `pnpm --filter @zcode/cli... build`, producing `apps/zcode-cli/packages/cli/dist/zcode.cjs`. No vendor-published Linux standalone artifact URL/digest was established in this review; this is not a claim about every release.

The source's [doctor command](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/cli/src/run.ts) can provide installation/runtime observations, not subscription entitlement. The [app-server entrypoint](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/bootstrap/src/zcode-protocol-entrypoint.ts) initializes storage, provider and related runtime state before serving capability requests, so it must not be treated as a read-only command. That initial review performed no GLM build, install, CLI run, login, model prompt or test. The subsequent Linux observations are recorded below. GLM remains private and unregistered.

### GLM: native source build and account-free protocol observations passed

Both disposable snapshots use Orchestra source `33fee1a508159df95682be38c85524517481668c`. Each adds only `.ci-run.json` and `modules/engine-adapters/glm/test/native-source-no-account.ci.test.ts`; the product implementation and frozen admission contract are unchanged.

| Linux receipt | Actual scope and result |
| --- | --- |
| [R1 — run 48874729516](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48874729516), attempt 1 | Pinned source build, version/doctor and actual private installation observer: **1 pass, 0 failures, 57 assertions, no test skips; 16 Omni spawns, 0 delegated**. |
| [R2 — run 48876438611](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48876438611), attempt 1 | Extends R1 with actual exported capability negotiation and observed process lifetime: **1 pass, 0 failures, 63 assertions, no test skips; 18 Omni spawns, 0 delegated**. |

These are two successful focused runs, not retries of a failed test. R2 repeats R1's setup; do not add their assertion counts as distinct coverage. Both ran on Ubuntu 24.04 x64 / Azure, and their nonce-bound Omni positive controls were independently checked. The R1 test took 79,650.85 ms (80.49 s including Bun startup); R2 took 80,336.54 ms (81.17 s including Bun startup).

#### Build and installation result

The upstream source is exactly [ZCode `82a618d43999f50b22115cfba5d602ec2c6b9e8b`](https://github.com/zai-org/ZCode/tree/82a618d43999f50b22115cfba5d602ec2c6b9e8b). The command sequence uses the [documented CLI build](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/README.en.md) with the upstream [toolchain pins](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/mise.toml):

```text
Node 24.14.0 / pnpm 10.33.2 / ZCODE_ENV=production
pnpm --filter @zcode/cli... install --frozen-lockfile --ignore-scripts
pnpm --filter @zcode/cli... build
```

The upstream hoisted configuration materializes the full workspace dependency graph; the CLI filter does not establish a narrow download footprint. Installation lifecycle scripts stayed disabled. The filtered build used the upstream CLI/dependency scripts; it did not run desktop bootstrap or build the desktop application. Optional dependencies were preserved, and no vendor source/configuration patch or manual native rebuild was added. All 13 setup/build commands in each run exited zero without captured-output truncation. Tracked source remained unchanged, as did the exact lockfile.

The unmodified output `apps/zcode-cli/packages/cli/dist/zcode.cjs` retained its official executable shebang. Direct `--version` and `doctor --json` observations identified ZCode CLI `0.18.4`, Node `v24.14.0`, Linux x64 and non-SEA packaging. The actual private `ZCodeAccount.observe` returned:

```json
{"account":{"installation":"installed","authentication":"unknown"},"version":"0.18.4"}
```

That projection includes no filesystem paths or raw doctor payload. After those commands, all eight sampled runtime fixture directories had zero entries. This is a point-in-time directory observation, not proof of zero transient writes or network traffic.

#### Actual capability negotiation and process lifetime

R2 then used a separate empty server fixture with explicit HOME/XDG/TMP, storage, session database, logs and working directory. The existing `ZCodeProbe.observe` launched the native `app-server` through AppProcess/Omni and sent only `runtime/capabilities`. A delegating observer recorded the real spawned PID; it did not replace the subprocess or protocol response.

| Selected vendor declaration | Observed |
| --- | --- |
| `sessionLifecycleWorkspace` | `true` |
| `sessionWorkspaceRouting` | `true` |
| `independentPlanState` | `true` |
| `historyFirst` | `true` |
| `residentRowsRange` | `true` |
| `worktreeCwd` | `true` |
| `extensionInputSource` | `true` |

The capability process, PID `3247`, was absent after its scope completed. A separate idle process, PID `3261`, was observed alive and then absent after interruption of its owning scope; it received zero protocol requests and had no model turn. These PID checks do not independently inventory or prove termination of all descendants.

Native server startup is stateful. The final sampled server fixture contained 1 entry under data, 2 under storage and 1 under logs; the other five sampled directories were empty. Only entry counts were retained, not credential-file contents. The [source-supported `ZCODE_MODEL_TELEMETRY_ENABLED=0` control](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/telemetry/src/bootstrap.ts) was set for the protocol probe. No whole-filesystem audit or network isolation is claimed. Capability negotiation can complete before optional plugin preparation; no plugin-readiness claim follows. No login, model prompt, session-creation command or MCP connection request was submitted.

#### Exact integrity and CI identities

- Node [archive](https://nodejs.org/dist/v24.14.0/node-v24.14.0-linux-x64.tar.xz): 31,039,304 bytes; SHA-256 `41cd79bb7877c81605a9e68ec4c91547774f46a40c67a17e34d7179ef11729df`. The captured [official checksum file](https://nodejs.org/dist/v24.14.0/SHASUMS256.txt) has SHA-256 `e340782342ed6265ce9e14e9caa81e2260a9b4415bbd2c8ad20cea0e59617d65`.
- Actual Node executable SHA-256 in both runs: `e237a2839d0cbdc9a9a2adda1a184afc0f5b20306ffbe923af5686550472d8a8`.
- Pnpm [archive](https://registry.npmjs.org/pnpm/-/pnpm-10.33.2.tgz): 4,538,183 bytes; SHA-512/base64 `qQ+vb+6rca1sblf5Tg/hoS9dzCLNdU20CulZPraj4LaxLjVAIYuzeuCDQEsfLObbKkEh6XmCm0r/lLmfSdoc+A==`. Captured [registry metadata](https://registry.npmjs.org/pnpm/10.33.2) SHA-256: `bd6915d0923d0ef1cb64e4c250d1170ba22231b5e93a76b95c482a1ace0d97a4`.
- Upstream lockfile: 900,985 bytes; Git blob `a3169c3b7bcd0710d7c18a4386976d885380a76b`; SHA-256 `8b5308e01bbc9f73a3cac898dbab573592e7042f48968422e51262e7ac4b8977`, unchanged after each build.
- R1 [snapshot](https://github.com/gustavomhss/hugr-orchestra/commit/dd17848a38efabd05c2212d365583e68797ba873): `dd17848a38efabd05c2212d365583e68797ba873`; tree `34ce8d1daf3d26a36d2689cb7b1ef88d4d9fdafd`; test job `150300299041`; cleanup job `150301715866`.
- R1 probe SHA-256 `ed462280155f450a39d57e73abd77e3686f86f8ffd6a572a324dc9622bb9f574`, Git blob `c5b10f3cdd5899a98ef32f100dfdbdd02d80e00a`; request SHA-256 `288a78c7e94ddb614cf4ca8a3ca09280329767c4a9b04fca90612aa5a23fdf43`, Git blob `c666b084e3ade276a532357a402dbd4a0af50708`.
- R2 [snapshot](https://github.com/gustavomhss/hugr-orchestra/commit/361dc5f956447d7035b41483112760f52279c104): `361dc5f956447d7035b41483112760f52279c104`; tree `51221948e2c950fdecb4d98f84017c991d0ccbe0`; test job `150306279680`; cleanup job `150308011385`.
- R2 probe SHA-256 `ff54818541d586e377f4814e8a34c3073a64cae1b24e8df42eed30103e59655a`, Git blob `206ee0c532f4eef9362a90b887c5a20ca304ec20`; request SHA-256 `1a3f84bc21578da4f50b64a5da55514f5ddf9e48c7b7823788c9ff55c164377a`, Git blob `b4a31d037808ee30f9d9cdd3a87788c1b8a318fa`.
- R1 built bundle SHA-256, before and after its observations: `1ab2981c94bbef793dbdd1246a9f9cfe7bc71e37257799ca1f5c82898a3df785`.
- R2 built bundle SHA-256, before and after its observations: `87638ed8c94a749ea2a38b0ae7e9043fdde9d02d4127da56cbea9cf1b93214ca`.

The two fresh builds have different bundle digests. Each identity is retained separately and remained stable within its own probe. No cause is assigned to the difference and no reproducible-build claim is made. Both completed receipts follow awaited fixture removal; both cleanup jobs passed, and both snapshot branches were independently confirmed absent. Independent source/probe reviews and direct CI receipt reviews passed for their exact revisions.

#### GLM admission decision

The account-free source-build, installation, native capability-declaration and observed direct-process lifetime checks are complete within this scope. Gate A remains incomplete: a source-built Node bundle is not evidence of a vendor-released Linux executable or subscription entitlement. Gates B–E remain pending. Advertised booleans do not prove every advertised operation, pre-effect tool enforcement, authenticated inference, resumed-session continuity or active-turn cancellation. GLM remains private, unregistered and unavailable for product execution.

## Completion

- [ ] WP06 Gemini has a reviewed, version-bound acceptance decision for A–E.
- [ ] WP07 GLM has a separate reviewed, version-bound acceptance decision for A–E.
- [ ] Product exposure reflects only capabilities supported by those decisions.
- [ ] Guides, ownership documentation and the qualification ledger reflect actual results and remaining limitations.

Until each corresponding acceptance decision is complete, that provider stays private, unregistered and unavailable for product execution. This issue does not reopen or requalify the already delivered foundation.
