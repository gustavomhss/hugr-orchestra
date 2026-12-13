# Plugin Mode production delivery — 2026-12-12

This record describes the source-built GLM delivery in [PR #2003](https://github.com/gustavomhss/hugr-orchestra/pull/2003), based on `dev` commit `3d5ef87cfc293f94957010c5efa807ffb3aea8a2`. The PR records the exact final head and landing checks. [Issue #1979](https://github.com/gustavomhss/hugr-orchestra/issues/1979) remains the finite tracker for Gemini and the disclosed live-service observations.

## Delivery decision and evidence boundaries

The owner explicitly required actual provider availability after the private batch and confirmed that this campaign has no Gemini or GLM accounts. Development qualification therefore uses the supported native source/executable, ordinary controlled integration and the product's per-user native admission checks. It does not require the owner to acquire a provider account for the development campaign.

This prospectively changes the delivery sequencing in the historical execution-plan sections 9–11. It does not relabel a fixture as a real subscription, claim a paid-service request, authorize an API billing fallback, or change the contract's Core ownership and effective native-tool restrictions. The historical live A–E checklist and red/green receipts remain intact as a separate live-service audit, with their original meanings. In particular, credential presence is not a verified current plan or quota.

GLM is registered only with the source-bound standalone composition described below. Each user's actual native credentials and model registry are checked by ZCode at runtime. The service remains authoritative about whether a real request is accepted. Unknown, missing, ambiguous or incompatible observations do not become a completed turn; native request/command evidence and joined cleanup are still required.

Gemini's installation and managed-Session account observation are implemented, but its host remains unregistered in this delivery until its native MCP composition can be qualified. A passing scripted-peer suite does not establish that boundary. Current Gemini observations and any successor are recorded in the PR and issue; its status must not be inferred from GLM's registration.

## GLM source-bound production path

The supported native source is [ZCode 0.18.4 at `82a618d43999f50b22115cfba5d602ec2c6b9e8b`](https://github.com/zai-org/ZCode/tree/82a618d43999f50b22115cfba5d602ec2c6b9e8b). Orchestra builds a thin entry point using the unchanged native protocol server, NDJSON connection, app factory and standalone provider registry. These are original source modules, not public package subpaths or a vendor-issued Linux binary. The [native build guide](../../../modules/engine-adapters/glm/native/README.md) records the complete-runtime requirements and license attribution.

The source checker binds the detached commit, lockfile, imported entry modules and builtin provider baseline. The source-build CI verifies that tracked native source and lock bytes remain unchanged. Only native `zhipu-account` / `individual-coding-plan` providers for Z.AI or BigModel are exposed to the composed app. Native provider validation, runtime headers and credential storage remain native responsibilities; there is no API provider or credential proxy.

### Core authority and native effects

The one existing product registry now composes Claude and GLM. The GLM adapter reuses the current Core Session, model resolution, tool materialization, permission path, tool execution/settlement and durable delivery metadata. It does not add a runner, conversation store or credential broker.

The following version-bound source composition is required together, including on resume:

| Boundary | Implemented restriction |
| --- | --- |
| Native working directory | A separate owned empty workspace is bound to the Core Session and canonical project directory. The real project's filesystem remains behind Core tools. |
| Native tool registry | Every create/resume receives the exact current Core MCP allowlist. The factory requires explicit `mcp__orchestra__<name>` entries; terminal/no-tool turns keep an explicit empty array. |
| Native permission configuration | The pinned native `createConfigCliOverrides` maps that exact allowlist to `permission.allowedTools` before the permission service is constructed. This admits only the corresponding Core MCP transport calls; actual Core tool authorization and execution remain in `turn.execute`. |
| Workspace hooks | The wrapper applies `workspaceHookTrustEnabled:false` and the native managed-deny policy after the native dispatcher builds its options. |
| Other native discovery | The owned configuration disables native plugin contributions, hooks and default MCP discovery, while retaining the explicit current Core MCP server. Native browser control is not supplied. |
| Identity and continuity | The standalone profile binds the executable, account data base, owned storage/configuration and canonical Core workspace. An incompatible prior binding or unresolved handoff refuses continuation. |

The source chain is visible in the pinned native [app configuration](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/bootstrap/src/app/app-config-options.ts), the new [factory policy](../../../modules/engine-adapters/glm/native/policy.mjs), [entry point](../../../modules/engine-adapters/glm/native/entry.mjs), [host](../../../modules/engine-adapters/glm/src/host.ts) and [instruction profile](../../../modules/engine-adapters/glm/src/instruction-profile.ts). This is the supported closed native surface. Arbitrary vendor versions, custom native tool additions, project hook behavior and native background/delegation capabilities are not advertised.

### Native account, model and completion observations

The `observe` report copies a bounded non-secret view from the native registry. Its `accountBasis` is explicitly `native-credential-presence`. Installation, authentication observation and contextual model readiness remain separate. Z.AI browser login uses the stock native CLI; BigModel's existing native credentials can be used, but the Z.AI-specific integrated browser action is not advertised for BigModel.

The host checks the chosen native account family and unique eligible model before every turn. It translates only the documented canonical/native model IDs or an exact reported native ID, requires text/tool support and a reported reasoning choice, and refuses unsupported generation/provider options. Static catalog entries do not establish user entitlement.

Completed delivery additionally requires native `main_turn` request facts identifying the selected provider/model and current command. Their `sourceCommandId` must equal the input ID returned by an independent native command query. Runtime request turn IDs are kept distinct from product V4 message IDs. A successful transport write or input admission does not substitute for the completed native request and settled turn.

The real native A/B/C/D integration uses literal local responses: two completed text turns, a partial third turn interrupted through Core and a fourth continuation refused before another native process or request. The exact pending handoff remains after interruption. Cleanup joins native processes and removes owned instruction/configuration files before completed-input retirement. No automatic replay, graceful native stop or reconciled cancelled outcome is inferred.

## Accepted Linux evidence

These receipts are scoped to the immutable snapshots below. The native fixtures are retained on their CI snapshots, not added to ordinary package test discovery. Documentation-only successors do not imply that an earlier suite ran again on the final PR head.

| Check | Source snapshot | Result |
| --- | --- | --- |
| Common package | `9cdd644e2aa29cc2a95204b31c81d424a95b96eb` | [49043417809 / 150854942552](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49043417809/job/150854942552): 19 pass, 0 fail, 95 assertions, 13 Omni spawns. |
| GLM package | `edcd389939cfc48cd26e1354844b598780da79b1` | [49045145968 / 150860606653](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49045145968/job/150860606653): 143 pass, 0 fail, 1,701 assertions, 106 Omni spawns. Includes actual product-host/Core/MCP composition against controlled protocol peers. |
| Gemini package | `3fe28f637ab5cd82ff8bfb05dcd03b2759571b13` | [49045474643 / 150861707702](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49045474643/job/150861707702): 77 pass, 0 fail, 743 assertions, 51 Omni spawns. Managed-peer/runtime evidence only. |
| GLM, Gemini and CLI native typechecks | `a64646e012ccc56326825cb5c7ae52bc5538fd14` | [49045154682 / 150860634298](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49045154682/job/150860634298): all package `bun run typecheck` commands exit 0. Also generates the canonical GLM module README block. |
| Common native typecheck | `1ab5dad51037743bab22dd97753170aa5a2866d1` | [49044200619 / 150857498882](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49044200619/job/150857498882): Common exits 0; the containing job remains failed because its subsequent GLM test types were not yet corrected. |
| Built native composition | `04b3be63605653d7fd68c36989e32bf07616d6c9` | [49043295403 / 150854555437](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49043295403/job/150854555437): 3 pass, 0 fail, 166 assertions, 17 Omni spawns; real anonymous native accounts, 39 native control frames and joined process death, with zero model inputs. |
| Native request attribution and A/B/C/D lifecycle | `db6db83a0b9351ac4eca97e401cb9642d38ce75b` | [49045306762 / 150861141709](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49045306762/job/150861141709): 1 pass, 0 fail, 317 assertions, 17 Omni spawns; literal local responses, no real inference or subscription claim. |

All recorded Omni counts have zero delegated spawns. The snapshot lineages reuse unchanged Common/GLM production bytes; the final Gemini test correction changes only canonical fixture Session/message prefixes. The source-built wrapper receipt records SHA-256 `c7f15203bb89025168f19b1b7cf3509d40ed3aec93563013937bdb6e4f44c450`; this is a build artifact identity, not a published release download.

The CLI dependency is the existing first-party `@orchestra/engine-glm` workspace package. Bun 1.3.14 generated the sole 48-byte lockfile dependency edge in CI. The resulting lock blob is `b4d3472a07b4a7b3442801ead1b9b3171ed10f14`, SHA-256 `8e8c0f288323a8de556b5d54776bbbddacf281a3bcc5a13d6b04b5602618f3ef`. Third-party versions remain unchanged.

### Preserved failures and their corrections

- Native composition [49042167818](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49042167818) built successfully, then exposed an iterator/array mismatch in the observation serializer and a required native hook-policy reason. Both were corrected before the successful native composition above.
- Typecheck preparation [49043063872](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49043063872) incorrectly expected the CI harness's `GITHUB_ACTIONS` value. Its successor [49043412918](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49043412918) generated the correct lockfile but failed an overly narrow CI-only changed-path assertion. Those jobs remain failed; neither is a product-typecheck pass.
- [49044200619](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49044200619) passed Common typing but found widened literal types in new GLM tests. The test literals were corrected before the final GLM/Gemini/CLI typecheck.
- GLM package [49044196087](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49044196087) passed 142 tests and failed the new login fixture because it put the native marker and URL on one line. The fixture now matches the stock CLI's two-line output; the production parser was not weakened.
- Gemini package [49045150422](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49045150422) and [49045433522](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49045433522) found missing canonical Session/message prefixes in the new runtime test. Only fixture IDs changed; the final 77-case package run passed.
- Gemini native report attempts [49040966042](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49040966042) and [49042157700](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49042157700) remain failed. The pinned 1.5.29 CLI does not supply the proposed model/agent JSON report commands, and anonymous headless actions require authentication. No account or capability evidence was inferred from those failures.

## Product use and outstanding evidence

The [GLM user guide](../../guides/plugin-mode.md) gives the complete Linux source installation, native account base, login and model configuration. A wrapper file alone is not an installation. No vendor IDE, developer-owned provider account or hidden API billing route is required.

A user running real GLM work must have the supported native runtime and their own appropriate account. This delivery does not certify current subscription entitlement, remaining quota, external provider availability or the provider's internal model implementation. Those are live observations, not properties proved by a local fixture.

Final merge is recorded in PR #2003 after the required exact-head checks. This document does not predict a merge SHA or close the complete Gemini/GLM campaign.

