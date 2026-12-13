# Plugin Mode production delivery — 2026-12-12

This record describes the source-built GLM delivery in [PR #2003](https://github.com/gustavomhss/hugr-orchestra/pull/2003), merged as `eabad6fcac598a486a496b8f2fec50b8aca18f55`, and the subsequent [Gemini managed-native delivery](#gemini-managed-native-delivery). [Issue #1979](https://github.com/gustavomhss/hugr-orchestra/issues/1979) records the software delivery and the separately disclosed live-service observations.

## Delivery decision and evidence boundaries

The owner explicitly required actual provider availability after the private batch and confirmed that this campaign has no Gemini or GLM accounts. Development qualification therefore uses the supported native source/executable, ordinary controlled integration and the product's per-user native admission checks. It does not require the owner to acquire a provider account for the development campaign.

This prospectively changes the delivery sequencing in the historical execution-plan sections 9–11. It does not relabel a fixture as a real subscription, claim a paid-service request, authorize an API billing fallback, or change the contract's Core ownership and effective native-tool restrictions. The historical live A–E checklist and red/green receipts remain intact as a separate live-service audit, with their original meanings. In particular, credential presence is not a verified current plan or quota.

GLM is registered only with the source-bound standalone composition described below. Each user's actual native credentials and model registry are checked by ZCode at runtime. The service remains authoritative about whether a real request is accepted. Unknown, missing, ambiguous or incompatible observations do not become a completed turn; native request/command evidence and joined cleanup are still required.

The GLM delivery did not register Gemini. Its subsequent registration is based on the separate native managed-profile and MCP evidence below. A scripted-peer suite or GLM's registration alone does not establish that Gemini boundary.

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

PR #2003 landed after exact-head Guards [49048488724](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49048488724/job/150871589352) and Atlas Guard [49048488738](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49048488738/job/150871588780) passed on `c7705bbd94f411dfa11e1d312da6a408fd179355`. Guards reported 78 rules, 45 changed paths, zero gates/errors and one explained first-party workspace-dependency warning. The merge commit's parents and tree were independently checked on `dev`.

## Gemini managed-native delivery

The Gemini product composition registers `GeminiHost` in the same CLI host registry. It uses official standalone Antigravity CLI **1.5.29** over ACP; no vendor IDE is involved. The native executable owns account credentials, provider requests and conversation storage. Orchestra retains its existing Core Session, canonical context, tools, permissions, settlement and recovery. The [user guide](../../guides/gemini-plugin-mode.md) contains the exact Linux x64 archive, digest, native login and configuration steps.

The product captures native HOME without copying credential files, disables native auto-update before version observation, compares executable identity across that observation and rechecks it before every handoff. Native account routing requires no explicit API provider, no ADC opt-in and strict native permissions. A global runtime owner derives the owned workspace for the exact Core Session. Unsupported hooks, indirect plugins/repository discovery and invalid configuration are refused immediately before the managed spawn without editing user settings.

### Current context on an exact native resume

The first dynamic-agent-body attempt [49048806721](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49048806721/job/150872603264), snapshot `b10015ae540d57f9ad542159c9299ae9422cd4e9`, remains failed. Turn A received the correct instructions and completed its owned Core echo. On cold resume, turn B still contained A's system instructions even though the managed agent file contained B. The fixture refused that mismatch; there was no B tool effect or fabricated success.

The released composition uses a static primary agent and one explicit `rules:` entry pointing to a Session-owned rule file. Native default prompt components stay in place; `inheritCustomizations:false`, `inheritMcp:false`, empty tool/skill/plugin lists and `commandExecutionPolicy:"off"` keep the managed composition fixed. Explicit Core MCP configuration is supplied separately through ACP. The [official changelog](https://antigravity.google/docs/changelog/?tab=cli) introduced explicit agent rules in v1.1.15, and [customization discovery](https://antigravity.google/docs/customization-discovery/#when-changes-take-effect) documents rule refresh before each turn.

Managed profile v3 binds the static agent, rule path, executable, native cwd, canonical Core workspace and exact model mapping. Only the rule's current instruction bytes vary per turn. Exclusive file acquisition and inode-aware cleanup cover both files. The earlier private v1 profile identity remains unchanged.

The actual 1.5.29 proof [49049806193](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49049806193/job/150875874550), snapshot `6a179bd2ea2bb8cd26931f3f8aa182f7bcf57f19`, passed **119 assertions**, with **5 Omni spawns, zero delegated**. Two processes resumed the same native conversation. The actual model requests contained A alone during A and B alone during B; the static agent hash stayed identical. Each turn emitted exactly one matching one-time permission before the owned Core MCP echo, included the settled echo response in its next native model request and completed with ordinary text. Both processes and both owned files were gone before each observed completion. The pinned executable digest stayed unchanged throughout.

The native proof uses the real process/profile/permission/MCP implementation and a controlled Core execution port, with literal localhost provider responses. It does not run the full Core runner, authenticate a real account or infer against an external provider. The product-host test separately covers the actual Core Harness, durable pending metadata, execution/settlement and cleanup before Core retirement. These complementary scopes are recorded separately rather than described as one real-service end-to-end test.

### Tools, model selection and account setup

The actual raw native MCP permission contains stable `name` and `args` extensions that ACP SDK 0.21.0 removes during normalization. Common now captures bounded raw envelopes before normalization and correlates them to the same native Session/call, normalized input and option IDs. A missing adapter policy still refuses every permission. The Gemini policy recognizes only the exact current `mcp_orchestra_<Core-tool-name>` during the active prompt and returns at most one `allow_once`. Titles, lazy dispatchers and native builtins do not grant access. The actual MCP request still reaches Core's existing authorization and `turn.execute`; permission observations never fabricate execution or settlement. Terminal turns expose no Core tools.

The initial product policy accepts exact Google catalog/native model ID equality without variants, aliases or custom API options. The observed `gemini-3.8-flash` selector also exists as that exact ID in the canonical catalog. Native ACP must advertise and confirm the chosen model/mode before prompting. The existing hosted catalog path makes these choices available without resolving Google API credentials; explicit provider/model disabling remains effective.

The picker permits an installed, qualified Gemini host to attempt its actual managed setup while the account observation is unknown or signed out. Its displayed account status stays truthful. Only successful setup or a typed native authentication-required refusal updates that observation. Polling does not create extra sessions. This Gemini-specific setup eligibility leaves Claude's and other hosts' existing account gates unchanged.

### Scope and limits

This is a version-bound supported software composition, not an OS sandbox or exhaustive adversarial qualification of every native tool. Native shell/filesystem/delegation features are not advertised. The unchanged historical A–E audit remains unperformed for real subscription services. The product has no API billing fallback.

The current route accepts text and rejects unsupported attachments. Its explicit rule is limited to 24,000 UTF-8 bytes and refuses native `@` expansion syntax before handoff, preserving Core's exact assembled instructions rather than silently truncating or rewriting them. Real service availability, plan/quota entitlement and future native versions remain authoritative external observations.

### Gemini software verification ledger

| Check | Immutable source | Observed result |
| --- | --- | --- |
| Common ACP/raw permission suite | `2e583c1c6ed46db1c51f7e8963c84e9e3389506c` | [49047570536 / 150868575111](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49047570536/job/150868575111): 21 pass, 0 fail, 101 assertions, 13 Omni spawns. Subsequent Common edits change comments only. |
| Complete Gemini package attempt | `de2a50dd227d8bd66af8eb4d583d859657ec4084` | [49049885371 / 150876137953](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49049885371/job/150876137953): 113 pass, 1 fail, 954 assertions, 59 Omni spawns. The sole failure was the new host test's process-counter expectation, described below. |
| Corrected actual product-host/Core test | `0c06779c168eb06fc1b0b6ab77ca2bf7f19679ac` | [49050198315 / 150877185349](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49050198315/job/150877185349): 1 pass, 0 fail, 47 assertions, 2 Omni spawns. All Core/MCP, pending-delivery and joined-cleanup assertions retained. |
| Plugin Mode selection | `b1621bcce9f13a747e511c7d2a851c2637e98497` | [49049889665 / 150876151649](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49049889665/job/150876151649): 19 pass, 0 fail, 96 assertions. Gemini setup eligibility and unchanged Claude/other-host account gates. |
| Native managed context/MCP A/B | `6a179bd2ea2bb8cd26931f3f8aa182f7bcf57f19` | [49049806193 / 150875874550](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49049806193/job/150875874550): 1 pass, 0 fail, 119 assertions, 5 Omni spawns. Scope detailed above. |
| Lock/README generation and Common typing | `e6acb014644b7a90df90d5163aee3ebf4b7eb026` | [49049846799 / 150876007485](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49049846799/job/150876007485): generated artifacts verified byte-for-byte; Common typecheck exits 0. The containing job remains failed for the separate fixture types/bootstrap issue below. |
| Final installed Gemini, CLI and App-shell typechecks | `37f9e317c84cc8a29602b04b1e9de5eeda51c9c9` | [49050477353 / 150878112955](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49050477353/job/150878112955): all three package-native `bun run typecheck` commands exit 0 after the normal frozen install; 3 Omni spawns, zero delegated. |

The complete package attempt is not relabeled green: its 113 passing cases are reused, and the one failed case was corrected and revalidated separately. Its counter wrapped `AppProcess.spawn`, which observes the single ACP process; the version probe uses `AppProcess.run`. The corrected `acpSpawns:1` assertion retains the independent command log requiring exactly the version probe and managed ACP invocation. No extra probe or production behavior was added to satisfy a counter.

The first typecheck job found widened literals/branded IDs in new tests and an un-narrowed UI inventory. Those test types were corrected. Its CLI check also lacked the newly added dependency's workspace link because the bootstrap generated only a lockfile after installation. The final typing snapshot begins with the generated lock and final CLI manifest, allowing the normal frozen install to create that link. No product type or runtime code was weakened to remove these errors.

Bun 1.3.14 generated the sole new 51-byte `@orchestra/engine-gemini` workspace edge. Final lock size is 500,320 bytes, SHA-256 `49d5e3adf856a70b7d372661f765c2a79baaddea5899487134d9eb5458914a5f`; third-party dependency versions are unchanged. The Common/Gemini module contract blocks came from `script/module-readme.ts` in that same CI job and were reproduced locally with exact whole-file hashes before subsequent narrative-only documentation edits.

All recorded process-spawning verification used AppProcess/Omni on Linux and reported zero delegated spawns. The temporary CI helpers and requests are retained only on immutable evidence snapshots; they are excluded from the product change. Required final-head landing checks and the actual Gemini merge identity are recorded in the product PR and issue.
