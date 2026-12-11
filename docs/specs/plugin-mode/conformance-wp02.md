# WP02 — conformance evidence and open obligations

Status: the pre-extraction baseline and subsequent implementation red/green receipts are preserved in this historical ledger. The [WP08 qualification report](qualification-wp08.md) freezes the accepted Linux source lineage at tree `813560fb4b5a800fc2f637b2f37d390e3d449fe3`, including all configured App E2E bins, App/E2E typing and final source Godfile checks. On 2026-12-11, the owner approved the [separate foundation delivery](execution-plan.md#foundation-delivery-approved-on-2026-12-11), including the already-qualified WP08 material and private vendor implementations/fixtures. Live WP06/WP07 remains mandatory follow-up and keeps full-epic acceptance blocked, without blocking foundation merge after its own criteria pass. [PR #1976](https://github.com/gustavomhss/hugr-orchestra/pull/1976) records the final integrated head and required check outcomes. The semantic authority remains [contract v1](contract.md). A historical “pending” note below describes its own source cut, not the current decision.

## Evidence

| Revision / run | Scope | Result |
| --- | --- | --- |
| `f65ba71` / [48364880406](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48364880406) | Existing hosted runner, MCP, routing and seven vendor-neutral cases | 23 pass, 0 fail; Omni positive control passed (3 spawns, 0 delegated). |
| `099ebe7` / [48365349739](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48365349739) | Strict v1 acceptance against existing runtime | 2 pass, 5 fail. The five failures below are contract gaps, not accepted product behavior. |
| `bac7cee` / [48372284047](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48372284047) | Extended vendor-neutral runner suite | 14 pass, 0 fail; Omni control not applicable (no process-spawn declaration). |
| `bac7cee` / [48372294156](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48372294156) | Extended strict v1 and global config tests | 8 pass, 9 fail; strict target gaps confirmed, existing global config controls passed. |
| `bac7cee` / [48372301489](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48372301489) | Protocol configuration contract | 1 pass, 1 fail; new engine identity rejected by current wire schema. |

Snapshots are based on the indicated product revision plus the CI request. An earlier strict-suite run failed to import the internal config schema; imports were corrected before the baseline result above. The initial red evidence is retained, not counted as an assertion result.

## Proven baseline gaps (099ebe7)

- Duplicate external engine ID is accepted rather than rejected.
- Duplicate metadata namespace is accepted rather than rejected.
- The reserved native sentinel can be registered as an external host.
- Agent decoding rejects a valid new engine identity.
- Current/legacy configuration test fails at the current schema on a valid new engine identity; the extended suite separates the two decoders.

The positive controls passed: the current registry resolves four distinct fixture IDs, and malformed IDs are refused by the existing closed config enum. The latter is not yet proof of the target extensible grammar.

## Expanded baseline (bac7cee)

All fourteen vendor-neutral runner cases passed. The strict Core/config lane confirmed nine failing assertions: duplicate engine ID, duplicate state namespace, native sentinel, malformed host ID/unsafe namespace, missing provider declaration, agent schema, current config schema, legacy config schema, and preservation of a prospective engine in global config. The protocol lane confirmed one additional failure in the config patch/read identity round trip; malformed input controls passed. These ten failures are acceptance targets, not runtime regressions caused by a production change. The current head must satisfy them without weakening assertions.

The registry validation cases stop at the first failing assertion in a loop; the red results do not independently establish that every listed invalid value is accepted. Likewise the wire round-trip case stops at the first rejected schema. A full green rerun is required to prove every assertion.

## Final pre-extraction boundary baseline (6051929)

[Linux run 48392272333](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48392272333): 25 tests, 15 pass and 10 fail. The previous 14 runner cases remained green; the known incompatible inheritance control also passed. The four qualification-intersection assertions failed because the new public capability resolver is not yet implemented. Those are interface gaps, not independent proof of policy violations. Six integration assertions failed: mandatory qualification, tool materialization/authorization boundary, inherited missing host through mixed ancestry, empty stream, missing terminal, and duplicate step start. Guardrails and Atlas Guard passed at this revision.

`packages/core/test/plugin-host-boundaries.test.ts` now specifies C09 on the actual runner and `ExecutionHost` public port, and C01/C03 on real persisted sessions/turns. The additive fixture profiles use separate documented and qualified arrays; runtime negotiation can only narrow their intersection. The temporary structural test type must become the actual exported type after implementation. No assertion is skipped or inverted.

Combined with the preceding strict Core/config and Protocol lanes, there are twenty failing target assertions across the pinned baselines (including four for the missing capability resolver). They are required WP03 acceptance work, not waivers or production regressions. The existing provider fixtures, shared transport migration and fourth-adapter end-to-end qualification remain later gates.

## Coverage and exit obligations

New suites: `packages/core/test/plugin-host-conformance.test.ts`, `packages/core/test/plugin-host-v1-acceptance.test.ts`, the added case in `packages/core/test/config/config-global.test.ts`, and `packages/protocol/test/plugin-host-config.test.ts`. The conformance fixture uses real Core runner and persistence; vendor behavior is simulated, never a real subscription entitlement or permission-enforcement claim.

| Contract case | Coverage at this cut | Remaining obligation |
| --- | --- | --- |
| C01 | Existing mixed-provider child routing; missing host; strict identity/namespace/reserved-name/provider declaration assertions. | Implement strict registration, complete shared ancestry/selection cases and validate unknown host inheritance. |
| C02 | Unavailable and missing hosts cannot promote input or fall back; added explicit model mismatch case. Existing Claude model/variant and account tests remain mandatory. | Qualified host availability and exact variant decisions across the shared descriptor and UI. |
| C03 | One stream and persisted response; unmatched result negative control; added ordered reasoning/text case. | Adapter-boundary checks for missing terminal evidence and unsupported content; no success synthesized. |
| C04 | Independent persisted host state; added same-session host switches and missing native receipt recovery hold. Existing runner port tests cover live steer/compaction/notify. | Shared delivery acknowledgment and compaction migration, malformed cursor and interrupted replay qualification. |
| C05 | Native permission denial and single local settlement; added terminal turn and bounded governed-playbook gate. Existing authorization port tests cover roots/scope/hooks. | Common bridge conformance for actually enabled native tools and applicable pre/post enforcement; live provider proof later. |
| C06 | Interruption releases stream while a second host continues. Existing isolated Gemini ACP/Omni tests cover setup, process death, cancel and peer exit. | Qualify reusable process lifecycle and cancellation at the adapter boundary; rerun existing transport fixtures after extraction. |
| C07 | Orphan result fails; added duplicate local call cannot execute twice and missing native receipt hold. | Native call/result correlation under concurrent provider events and ambiguous handoff; no inferred authorization. |
| C08 | Two fixture hosts and concurrent sessions; isolated state and availability; added same-session state namespaces and duplicate namespace assertion. | Composition roots and independent account status plus multi-host catalog behavior. |
| C09 | Runtime admission rejects missing/unavailable hosts; the boundary suite now requires mandatory capability qualification, text-only host tool refusal, and support intersection with runtime negotiation. | At descriptor boundary: documented-but-unqualified is unavailable; negotiated support can only narrow qualified support; absent or unknown capabilities stay unavailable; terminal tools are never exposed. Bind these assertions to the actual public port as it is introduced; do not invent a mock registry that passes by construction. |
| C10 | Strict old/new identity decoding; added global settings read/write preservation; existing Claude/Native regressions retained. | Complete historical state/ID compatibility and generated contracts; no credential or unrelated editor migration. |
| C11 | Added protocol patch/read schema assertions and malformed ID negative controls; global settings case. | Real client/server availability and exact model/variant chooser; generated contract synchronization and UI fixture validation. |
| C12 | Registry positive control resolves four distinct fixture identities; strict new ID decoding. | The final fourth-adapter integration must exercise real composition, config, model selection and execution without vendor-specific Core/common changes. |

No case above is waived. A passing fixture proves only the exercised contract behavior. The pre-extraction test specification and baseline receipts are complete. WP03 may implement the actual port and shared runtime against the strict assertions. All red assertions must be resolved, and the later real-adapter/conformance obligations remain explicit release gates. Do not interpret this ledger as approval to enable Gemini/GLM or merge.

## WP03 — first implementation receipts

| Revision / run | Scope | Result |
| --- | --- | --- |
| `9a54d4e` / [48392950542](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48392950542) | Registry, inherited selection and selected runner regressions | 38 pass, 0 fail; Omni 3 spawns, 0 delegated. Five registry red assertions and the missing inherited host assertion passed. Guards and Atlas Guard passed at this revision. |
| `08ab88c` / [48393838497](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48393838497) | Core strict identity, current and legacy config, global settings and trust regression | 54 pass, 0 fail. All ten strict registry/identity assertions in the file passed. |
| `08ab88c` / [48393847041](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48393847041) | Protocol identity wire round trip | 2 pass, 0 fail. |
| `08ab88c` / [48393856853](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48393856853) | Official deterministic Client generation and generator/client checks | Qualified, artifact 16329926989; 1 outer test pass; 11 Omni spawns, 0 delegated. |
| `08ab88c` / [48393864327](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48393864327) | Official deterministic config schema generation | Qualified, artifact 16330456455; 26 pass, 0 fail; 6 Omni spawns, 0 delegated. |
| `2bb0e21` / [48394413287](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48394413287) | Capability intersection, mandatory admission, tool boundary and selected regressions | 38 pass, 0 fail; all six C09 assertions passed; 3 Omni spawns, 0 delegated. |

Downloaded the official artifacts and verified every produced file against its provenance SHA-256. Only two generated files differed. Integrated their exact Git blobs at `2421464`: Client `packages/client/src/generated/types.ts` = `bd51ec839760071cdb2d54d6b0be110ac5773476`; config `schema/config.json` = `0b72c5aa56e0f505114a375b31fcd0b5f19ec708`. Other generated files unchanged. Generation was performed by the official producers on the identity revision, not hand-authored. The intervening capability commit did not modify protocol/schema/codegen inputs; final-head generated consistency and typecheck remain required.

**Baseline target assertions:** 17 of the 20 previously red assertions now have passing receipts at their implementation revisions. The remaining three concern empty stream, missing terminal, and duplicate step start. This is not a measure of whole-product completion. Tests were scoped; full regression, typechecks, generic account/catalog composition, optional ports, per-runtime negotiation binding, shared delivery/ACP extraction and actual vendor qualification remain outstanding. Legacy Claude capability behavior is preserved as an explicit compatibility profile until its migration and qualification; new hosts require their own declared and qualified profile. The intersection helper is tested, but live negotiation is not yet integrated into a real new adapter.

Current PR remains draft. Do not merge or enable a new provider based on these receipts.

## WP03 — hosted stream boundary

| Revision / run | Scope | Result |
| --- | --- | --- |
| `deea5f6` / [48396113659](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48396113659) | Core hosted stream boundary and native/hosted regression suite (10 files) | 83 pass, 3 fail. All previously red terminal assertions and the expanded malformed-stream cases passed. Three legacy authorization-port fixtures emitted tool receipts before their step start. |
| `deea5f6` / [48396119945](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48396119945) | Selected Claude host, delivery, governed gate, model eligibility and SDK lifecycle regressions | 49 pass, 0 fail. |
| `3c5ea4a` / [48396550876](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48396550876) | Corrected Core authorization-port fixture ordering | 11 pass, 0 fail; Omni 2 spawns, 0 delegated. All three previously failing fixtures now pass. |

The runner-owned validator applies only to the external host stream, not events durably emitted by the existing runner-owned execution ports. It requires one valid start and matching step finish; a provisional finish is released only on clean source completion. It preserves explicit provider errors, rejects malformed or truncated normal streams as typed invalid-provider-output failures, and allows a valid empty step. The native provider stream is unchanged.

The fixture correction moves simulated receipts inside the declared step without changing the calls, permission decisions, after-hook assertions or expected effects. No compatibility exemption was added to the production validator.

All twenty originally red target assertions now have passing receipts on their respective implementation revisions. This is not final combined-head qualification. The focused port rerun passed. The full typecheck, combined-head regression and remaining WP03–WP08 obligations are still release gates.


## WP03 — registry composition and hosted catalog

| Revision / run | Scope | Result |
| --- | --- | --- |
| `9321ef9` / [48398065915](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48398065915) | Core registry, conformance and execution ports | Success. |
| `9321ef9` / [48398071414](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48398071414) | CLI product composition and parity | Success. |
| `29dc7f2` / [48398989728](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48398989728) | Claude catalog and model eligibility, including same-provider distinct engine fixture | Success. |
| `29dc7f2` / [48398995034](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48398995034) | Core hosted catalog and conformance regression | Success. |
| `29dc7f2` / [48399000884](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48399000884) | CLI product composition and parity | Success. |
| `29dc7f2` / [48399007702](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48399007702) | Server model execution HTTP/exerciser regression | Success. |

Both product revisions passed Guards and Atlas Guard. Nix, full typechecks, generic account HTTP/UI bindings and actual subscription qualification are not closed by these receipts. Product composition owns one registry and the common catalog hooks; the legacy Claude embedding entrypoint remains. No new provider is enabled.

The next account cut adds an engine-keyed safe observation to the actual registry, separating registration, installation, sign-in and qualification. It preserves the legacy boolean account route's last known status on transient probe failure; fresh observations report unknown instead. Contextual eligibility remains the responsibility of the existing `describeModel` port. Generic login routing and UI are later gates, not implied by account observation or login-support metadata.


## WP03 — independent account observation and status wire

| Revision / run | Scope | Result |
| --- | --- | --- |
| `e958490` / [48400148683](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48400148683) | Claude account probe, cached legacy status, catalog and eligibility | Success. |
| `e958490` / [48400156600](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48400156600) | Core account observations and hosted conformance | Success. |
| `e958490` / [48400162609](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48400162609) | CLI product graph | Success. |
| `c16e54f` / [48400790607](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48400790607) | Protocol status schemas | Success. |
| `c16e54f` / [48400800340](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48400800340) | Real HTTP status and existing model execution/exerciser regression | Success. |
| `c16e54f` / [48400805640](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48400805640) | Core status and boundary regression | Success. |
| `c16e54f` / [48400814622](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48400814622) | Official deterministic Client generation, Promise/Effect client and generator tests | Success; qualified artifact 16334095628. |

Verified every generated file against its SHA-256 manifest; both generator passes and installed outputs matched. Integrated only the three differing files at `2b5d1e2`, with the exact generated Git blob IDs: Promise client `d433619c6707876c389565dbc549927f9e971f4f`, Effect client `d1c430e0a2eae9e4b94f1d23c8d19b42f5f354cb`, types `f8459a4cac5d850b5e8972314c47392a3a5b6b39`. Guards and Atlas Guard passed on the account and HTTP source cuts. Nix and final-head typecheck remain pending.

UI discovery now consumes the generated client, refuses unqualified/unavailable choices and preserves an explicitly configured missing host without converting it to Native Mode. The legacy Claude sign-in action remains provider-specific and is not proof of generalized login routing or entitlement. The new selector is qualified only after the targeted app and actual Client HTTP regressions pass.


## WP03 — registry-backed selector and concurrent visual campaign reconciliation

| Revision / run | Scope | Result |
| --- | --- | --- |
| `7af012e` / [48402269900](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48402269900) | App unit tests, discovery and engine identity preservation | Success. |
| `7af012e` / [48402281112](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48402281112) | Real HTTP, generated Promise/Effect client and exerciser | Success. |
| `7af012e` / [48402275345](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48402275345) | Production Chromium provider chapter | 4 passed, 2 failed. Both failures reported enabled for DOM options containing the native disabled attribute; correct assertions to the browser's actual HTMLOptionElement.disabled property, retaining all engine-write and sign-in assertions. Retest required. |

The concurrent visual campaign #1977 advanced `dev` from `8a5e61a` to `77b5043`. Compared complete changed directory trees, finding four shared files: provider browser spec, agent profile, Claude mode section and providers list. Merge candidate `d74f17b` contains both parents, exactly the original 80 plugin paths relative to the new dev base, with 76 unchanged plugin blob identities and four deliberately combined files. All other dev paths remain untouched. The original visual search assertions, accessibility refinements and provider layout changes are preserved. The PR was verified mergeable at this merge commit; final combined-head qualification remains pending.


## WP03 — shared delivery and reconciled selector evidence

| Revision / run | Scope | Result |
| --- | --- | --- |
| `b05efcc` / [48403390412](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48403390412) | Production Chromium provider chapter, native option gating and reconciled visual tests | Success. |
| `b05efcc` / [48403396176](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48403396176) | Reconciled app unit regressions | Success. |
| `daa3525` / [48403983787](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48403983787) | Shared durable cursor, actual multi-host runner turns, boundary and port regressions | Success. |
| `daa3525` / [48403988954](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48403988954) | Claude cursor compatibility, context and host delivery | Success. |

Guards and Atlas Guard passed on both product revisions. The original Claude cursor implementation now has a single Core owner, `HostedDelivery.select`; the compatibility wrapper keeps its original diagnostic and serialized state format. The next extraction reuses that owner for per-turn baseline/update reservation, compaction recall, native archive ownership and explicit consumed-input settlement. The adapter still decides when its protocol established acceptance, owns native IDs and maps its native context channel; no second transcript or transport acknowledgement is introduced. The new cut requires its own scoped regression receipts before qualification.


## WP03 — shared context and native settlement extraction

| Revision / run | Scope | Result |
| --- | --- | --- |
| `4adc903` / [48405169178](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48405169178) | Claude cursor, context, delivery and hosted turn regression | Success. |
| `4adc903` / [48405164187](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48405164187) | Core shared context and conformance | Failure: one baseline deduplication assertion failed after an asymmetric hash matcher was used on the state reused by the next call. The digest assertion now checks the exact independently computed SHA-256 and the no-replay assertion is unchanged. Retest required; do not mark Core green. |

`882ab0e` extracts turn-local native decision deduplication and once-only post-execution settlement into `HostedToolSettlement`. Existing Claude policy, actual authorization, native call pairing, hook envelope translation, and runner execution ports remain unchanged. The shared helper requires stable adapter-qualified identities; the Claude-specific fallback correlation is not generalized to new transports. Added standalone negative/concurrent controls and retained the real Claude SDK-seam tests. Both the new settlement and corrected context regression must be qualified before closing this cut.


### Settlement and context regression closure

| Revision / run | Scope | Result |
| --- | --- | --- |
| `882ab0e` / [48405661751](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48405661751) | Common settlement, conformance, boundaries and hosted ports | Success. |
| `882ab0e` / [48405666764](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48405666764) | Claude native callback, gate, host and delivery regression | Success. |
| `8aec288` / [48405854847](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48405854847) | Combined Core delivery, exact context digest, settlement and runner conformance | Success. |

The exact digest and subsequent no-replay assertion passed; Guards and Atlas Guard also passed on `8aec288`. The next capability cut wires the negotiated descriptor intersection into real host admission and guards optional runner ports for questions, native compaction, live steering, notifications and todos. It preserves the legacy Claude capability profile. A runtime descriptor is an observation supplied by an adapter, not a live negotiation implementation; real ACP negotiation, resume, post-hook obligations, metering and complete provider qualification remain separate gates. No new provider is enabled.


## WP03/WP04 — capability boundary and full Claude regression

| Revision / run | Scope | Result |
| --- | --- | --- |
| `906c426` / [48406816596](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48406816596) | Negotiated capability intersection, optional ports, conformance | Success. |
| `906c426` / [48406820784](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48406820784) | Complete existing Claude adapter test directory on Linux, strict Omni | Success. |

Guards and Atlas Guard passed. This is not complete release qualification: combined-head typechecks, Native Mode and product regressions, metering, generic account actions and real provider evidence remain required. WP05 begins with the isolated previously tested ACP transport only, without registering a new provider.

The shared module owns ACP framing, exact session/option negotiation, cancellation and subprocess scope. Gemini retains its original public entrypoints and qualification fixtures. A separate neutral process fixture exercises a different fixed command. The dependency and guard checks must qualify the new module and lockfile. No new permission grant, credential store, or process manager.


## WP05 — ACP shared transport qualification

| Revision / run | Scope | Result |
| --- | --- | --- |
| `2308064` / [48408714305](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48408714305) | Shared ACP process scope using the independent neutral peer | Success. |
| `2308064` / [48408719663](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48408719663) | All existing Gemini ACP session/process fixtures through the new common module | Success. |

Guards and Atlas Guard passed. The next cut projects text/reasoning and terminal responses to existing LLM events; it rejects unsupported updates instead of pretending that native tool notifications constitute authorized execution. Existing Gemini peer fixtures exercise this same projection. No live vendor account, model identity mapping, entitlement, native tool boundary, or ExecutionHost registration is qualified by these tests. Google's current official ACP reference and changelog are recorded in the Gemini module README.


## WP05 — canonical ACP output and fixture-only durable Gemini turn

| Revision / run | Scope | Result |
| --- | --- | --- |
| `670e346` / [48409627378](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48409627378) | ACP canonical output and neutral process fixtures | Success. |
| `670e346` / [48409632934](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48409632934) | Gemini transport, actual peer and normalized output | Success. |

Guards, Atlas Guard and Nix also passed. The next cut connects Gemini's private text qualification seam to Core HostedDelivery, exact native identity, scoped process and canonical ACP output. It deliberately does not equate the ACP user channel with a privileged context channel or enable native compaction. It writes the native handoff marker before prompt dispatch and clears it only after successful terminal evidence and process-scope cleanup. An unresolved marker is preserved, with no automatic resend. This is evidence bookkeeping in the existing host namespace, not a second runner or recovery policy; a real product recovery integration remains unqualified. New managed-peer regressions must pass before claiming the cut is qualified.

## WP06 — credential-free account probe qualification

Official Google references checked 2026-12-10: [ACP integration](https://antigravity.google/docs/ide/extensions/acp/) documents personal/business OAuth and distinct API credential methods; [CLI quota](https://antigravity.google/docs/cli/commands/usage/) documents the noninteractive quota command beginning at 1.5.22. [CLI permissions](https://antigravity.google/docs/cli-permissions/) documents deny/ask/allow precedence and defaults; already-authorized actions may not prompt, so fixture ACP denials alone are not evidence of native tool enforcement.

The new internal account observation uses a bounded, fixed CLI query for version and, where documented, quota JSON. It does not infer authentication or entitlement from executable presence, successful structured quota response or a failure. No real account is queried in CI. Qualification tests execute a local credential-free command fixture; account status projection and product registration remain blocked on live evidence. No global/project settings or credentials are modified.

The managed Gemini delivery regression at `8262a79` passed: [48465825291](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48465825291). The generic account action cut adds registry-owned dispatch for the existing browser-code flow with adapter-owned execution, HTTPS fallback validation, bounded single-code input and sanitized errors. Claude's existing global account service and legacy HTTP routes are preserved. A status-only legacy adapter cannot invoke the new generic action; no Gemini sign-in action is advertised or registered. Protocol changes require official deterministic Client generation and focused Core, Claude, Server and exerciser qualification before the generated clients or UI can be considered ready.

## WP03/WP06 — official sign-in dispatch and generated clients

| Revision / run | Scope | Result |
| --- | --- | --- |
| `6e97d1a` / [48466594739](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48466594739) | Gemini bounded account observation and managed peer delivery | Success. |
| `6e97d1a` / [48466598146](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48466598146) | Core official sign-in registry, negative controls and boundaries | Success. |
| `6e97d1a` / [48466603601](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48466603601) | Claude official account and shared login path regression | Success. |
| `6e97d1a` / [48466608287](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48466608287) | Real HTTP login wire and exerciser, legacy compatibility | Success. |
| `6e97d1a` / [48466610577](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48466610577) | Official deterministic Client generation, Promise/Effect and codegen tests | Success; artifact 16364470649. |

Artifact ZIP SHA-256 `5832c3a0431b94792fb9e27bfdfba9873f9e2f9e1302a27b547a608323c040cd`; 74 file hashes and both generation passes verified; cleanup joined. Only three outputs differed. The integrated commit `b609d04` uses the exact generated Git blobs: Effect client `e098853944939945e3c4e70f32d0226da2ad5513`, Promise client `e8671a22f842510bc881e55dadb49a7e2ec62492`, types `668564aaf75541837423c147df39688bffa91342`.

The UI cut dispatches sign-in by registered engine and captured Location. Only a missing modern Claude start route or explicitly legacy inventory may use the old Claude action; code submission never changes routes after a flow has opened. Scope/action epochs prevent stale login responses from updating a cancelled or changed Location. Additional registered hosts use the same form; authentication does not qualify execution or auto-select another host. The browser and generated-client HTTP regressions remain required for this cut. No new production adapter registered.


## WP05/WP07 preparation — bounded shared subprocess bridge and upstream GLM transport discovery

The UI unit regression and generated-client HTTP integration passed on `dcc1ead`: [48468840767](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48468840767) and [48468849624](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48468849624). The browser regression is separately tracked; no final merge qualification is implied.

The ACP process owner is now protocol-neutral internally. It preserves backpressure and raw fragmented UTF-8 bytes, bounds each incoming/outgoing NDJSON line to 4 MiB before forwarding an over-budget chunk, and races protocol use against the bridge's own failure signal so a blocked client cannot hide a budget failure. Tests must establish managed process death on these failures. The fixed budget is a qualification limit, not a claim about real vendor attachment limits.

The Google [ACP reference](https://antigravity.google/docs/cli/acp/) confirms the standalone CLI subprocess and cached login, and the [permission reference](https://antigravity.google/docs/permissions/) and [ACP integration](https://antigravity.google/docs/acp/) distinguish explicit denial, interactive approval and previously allowed actions. No live authenticated permission boundary is proven. No credential store, account, or global policy is changed.

Preliminary GLM discovery: official [Z.ai ZCode](https://github.com/zai-org/ZCode/tree/82a618d43999f50b22115cfba5d602ec2c6b9e8b) source snapshot, dated 2026-12-07, contains the standalone terminal CLI/runtime independent of Electron. Its [CLI reference](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/docs/usage/02-cli-reference.md) identifies `app-server` as a protocol entrypoint, distinct from ordinary prompt mode. Its [session guide](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/docs/usage/06-sessions.md) requires exact persisted identity and stable working/data directories; the [permission guide](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/docs/usage/05-permissions.md) makes clear that plan mode is not an OS sandbox and normal noninteractive prompt mode defaults to permissive behavior. The pinned [login implementation](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/apps/zcode-cli/packages/cli/src/login-command.ts) owns its browser authorization. Do not assume ACP compatibility, use undocumented flags, switch to a different subscription/API route, or register GLM before its protocol and real permission/account qualification. This is source-backed preparation, not WP07 completion or an enabled adapter.


## WP07 — ZCode standalone capability qualification

The browser login regression on `dcc1ead` passed [48468844959](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48468844959). The bounded shared transport regression on `f4e39d8` passed [Common 48469475317](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48469475317) and [Gemini 48469479418](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48469479418); Guards and Atlas Guard passed.

The new GLM module uses the existing shared NDJSON lifetime and the pinned upstream ZCode `app-server` envelope, which is not ACP and has no JSON-RPC version field. It exercises exactly one `runtime/capabilities` request with empty params; startup observations are validated, unknown reverse requests are refused by terminating the scope, and only known boolean capability fields are projected. The source revision, method schema and handler are documented in the module README. Scripted peer tests must qualify exact request, fragmented UTF-8, mismatch/refusal/invalid response, premature exit, interruption and process cleanup. No user account, prompt, credentials, tool execution or native session was accessed. Not a complete GLM adapter, no product registration. The V4 conversation protocol requires a distinct next qualification cut rather than a fabricated ACP mapping.


### WP07 — exact command reconciliation
The standalone capability probe at `b080262` passed [48470202869](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48470202869), Guards and Atlas Guard. The next cut adds the official `v4/commands/query` read-only method after the existing capability negotiation. The upstream [V4 command schema](https://github.com/zai-org/ZCode/blob/82a618d43999f50b22115cfba5d602ec2c6b9e8b/packages/shared/src/zcode-protocol-v4/command.ts) distinguishes command ACK, optional input receipt and independent turn projection; `fault.command.queryUnavailable` is explicitly not an execution failure. The decoder requires all requested identities exactly once, rejects mismatched ACKs and malformed receipts, and preserves unknown outcomes. The fixture uses reversed result order and exercises negative controls; no command submission, tool execution, account access, retry or product registration. Scoped Linux tests must pass before qualifying this cut.


### WP07 — internal command and text projection qualification

Reconciliation at `778cbff` passed [48470904359](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48470904359), Guards and Atlas Guard. The next cut qualifies the pinned V4 draft/text wire envelopes and receipt correlation, plus a deliberately limited complete-frame text/reasoning projection to existing LLM events. It keeps initial historical content silent and refuses gaps, mismatches, tool rows, unsupported state deltas and content rewrites. A matching terminal native command ledger observation and completed turn header are both required for success. The cut is fixture-only; no live submission or subscription, native tool authorization, model selection, complete frame reassembly or production registration is claimed. A real product integration requires the remaining upstream protocol variants and independently qualified enforcement before dispatch.


### WP07 — bounded physical frame assembly and conservative completed-snapshot recovery

The command/text projection fixture suite at `6cfd775` passed [48472098545](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48472098545), Guards and Atlas Guard. The next cut adds a single-owned-topic incremental assembler using the pinned upstream wire limits, exact fragment metadata, byte count, CRC32, canonical base64 and fatal UTF-8 decoding. A partial or invalid frame cannot publish logical output or settle the turn. It also qualifies the narrow full-history, same-epoch completed-snapshot recovery case: all historical row digests and the user row must match, existing text must remain append-only, and the separate command ledger must confirm the same successful native turn. Tests cover out-of-order and duplicate fragments, conflicts, time/size/identity bounds, partial-frame terminal holds, recovery suffixes and refusal of changed or incomplete history. This does not qualify the full vendor replay/recovery protocol, real command dispatch or native tool enforcement. All evidence is synthetic; no production host registered.

### WP07 — shared durable text delivery fixture

The bounded GLM wire assembly and conservative snapshot recovery at `5f1f67c` passed [48473214543](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48473214543), Guards, Atlas Guard and Nix. The next cut extracts the existing Gemini text-only lowering into engine-common, then connects the GLM receipt/stream fixture to Core HostedDelivery and the existing Turn.state port. Exact command, conversation, workspace, user-text and input receipt identities must agree. A pending marker precedes the exchange, only a validated successful terminal receipt retires the cursor, and uncertain outcomes cannot be replayed. Qualification tests exercise incremental context, exact resume, rejected evidence, interruption and namespace continuity. This is deliberately a finite synthetic transcript seam: no live ZCode dispatch, authenticated account, native policy bridge or product registration is claimed. Re-run Gemini and GLM because the lowering is now shared.

### Shared ACP lifetime and account probe hardening

Shared text delivery at `e412a73` passed [GLM 48632601742](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48632601742), [Gemini 48632608032](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48632608032), Guards and Atlas Guard. [Nix 48632557462](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48632557462) was not green: both Linux targets passed, but aarch64-darwin was cancelled and the independent completion gate correctly failed. No criteria were changed and no new non-Linux test was manually requested.

The next cut rejects active ACP prompts immediately after foreign/invalid notifications or projection refusal, and bounds the wait for a cancellation receipt to two seconds. Neither protocol invalidation nor timeout asserts successful stop; scope cleanup and ambiguous delivery holds remain mandatory. Tests use deliberately stalled credential-free peers and verify process death, no terminal success, and no replay. The shared bounded CLI observation helper now serves Gemini's existing version/quota queries and ZCode's documented doctor query. Doctor is installation evidence only; ZCode's official browser authorization is not the Claude code-paste flow. No account state is fabricated and no production registration is added. Qualify Common, Gemini and GLM on Linux.

### WP07 — official ZCode browser authorization fixture

The shared observation/lifetime cut at `6143a03` passed [Common 48639095617](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48639095617), [Gemini 48639101123](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48639101123), [GLM 48639108703](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48639108703), Guards and Atlas Guard. The type-only follow-up `9817a65` passed Guards and Atlas Guard; its Nix run remains tracked separately. The new GLM login seam runs only the official browser/polling CLI invocation in the existing AppProcess scope, without code submission, direct OAuth, auto-opening browser, credential inspection or raw account/diagnostic projection. It requires a bounded HTTPS URL on a conservative documented origin set and a zero-exit Z.AI ready receipt; interruption joins cleanup. Fixture tests cover positive authorization receipt and refusal/invalid URL/identity/output, duplicate marker, bounds and cancellation. Completion is not cached authentication or product qualification. No real account was accessed; the browser-only registry/API/UI action and live entitlement/permission qualification remain pending.

The additive universal login contract distinguishes `browser-code` from `browser-only` in the existing start response. Both resolve the same registered adapter; only `browser-code` implements the code operation. The new fixture proves the wire result and refusal of pasted codes without evaluating model readiness or claiming signed-in status. Existing Claude operations remain unchanged. Generated clients must be regenerated from the official producer before UI adoption; browser-only cancellation/completion ownership and the real GLM account adapter are still unqualified. No new production provider or login flow is enabled.

### WP07 — generated login union and generic browser-only presentation

The exact 7855c598 candidate passed [Server HTTP 48643464506](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48643464506), [GLM 48643478890](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48643478890) and [official Client generation 48643444795](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48643444795). The qualified artifact contained 74 generated files; both generation passes, installed files, and the artifact hashes matched. Only generated/types.ts changed; its installed Git blob must match 55e84ec9de5ee1b53f754886433dff4a9232802b. The UI now preserves the returned login kind, opens only on an explicit gesture, refuses code submission locally for browser-only, and waits for a separate account observation. The browser-only fixture deliberately offers no purported cancellation control until native attempt lifetime/cancellation ownership exists. It does not enable a real provider or prove completion, entitlement, or live cancellation. Unit and browser regression qualification are pending for this cut.

### WP07 — owned browser authorization lifecycle

At `bf411212`, [UI unit 48645103158](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48645103158), Guards and Atlas Guard passed. Browser regression and Nix remain separately tracked. The next private common lifetime helper keeps one ephemeral attempt per account-service Scope, never per Session or selected project, rejects overlap, issues an opaque ID with the official URL, refuses stale identities, joins native cancellation and expiration, and distinguishes completed/failed/cancelled/expired from actual account observation. The scoped worker survives a successful URL response but dies with the owner. GLM fixtures exercise the real process seam through this helper; no credentials, live provider registration, new HTTP surface or browser-only cancellation UI is enabled in this cut. A 310-second owner budget bounds the native 315-second fallback. Linux qualification is pending for this cut.

### WP07 — exact attempt lifecycle on the existing API

The shared lifetime cut at `118650a9` passed [GLM 48646058815](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48646058815), Guards and Atlas Guard; [Common 48646064779](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48646064779) test job passed, with workflow cleanup tracked separately. The next cut extends only the existing ExecutionHost account port and Location-scoped provider routes. Browser-only starts provide an opaque UUIDv4 attempt identity and exact status/cancel dispatch; absent or superseded identities return null, terminal status is not account evidence, and legacy code-based routes retain their shape. HTTP and Core fixture tests exercise overlap refusal, stale identity, exact cancellation, unsupported legacy operations and unknown account status. The new endpoints do not register GLM or access a real account. Regenerate clients using the official CI producer before UI adopts the new routes. The existing browser-only presentation does not yet expose cancel or attempt status.

### WP07 — concurrent login startup controls

The prior shared process qualification did not explicitly race two start calls or interrupt the URL request before publication. This follow-up adds real synthetic child-process tests that record every spawn, assert exactly one admitted process under concurrent starts, require joined and idempotent cancellation, and prove that an interrupted pre-URL request releases its slot only after its child exits. No producer, schema, public contract, provider registration or account status is changed; the SDK-generation input remains identical to `83a290ce`. Linux qualification of the new controls is pending.

The Core gate [48646801509](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48646801509) passed. The first HTTP gate [48646807231](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48646807231) reported 26 pass, one failure: Bun's nested asymmetric matcher replaced the received attempt ID with an ExpectAny object before subsequent path construction. The test now retains the actual ID, validates the exact canonical UUID schema, and uses concrete equality. No acceptance condition or production contract was removed. Re-run the HTTP suite on the corrected test; SDK producer inputs remain unchanged.

### WP07 — official lifecycle SDK and UI adoption

The official Linux producer [48646812549](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48646812549) qualified artifact 16455622743 (ZIP SHA-256 `1fefd7ff9c5763ad92fd889bd4a3cb4457ec6f983f63eeb781a42ff4de7802bd`); all 74 output files matched both generation passes and the installed artifact. Three changed Git blob identities are `3d4c2287c1dd2f22a55c7827b7f7b201c8c42a7c` (Effect client), `7d0ba0b742c536bcd762d310ddbf742730745aa4` (Promise client), and `efa1d77ac6da1001007ca437db150ed903036b0b` (types). Install only those verified producer bytes. UI adopts exact browser-only lifecycle operations, preserves the client and Location that opened the attempt, discards stale async results, and performs best-effort exact cleanup if its owning screen changes or closes. Poll and cancel failures do not assert native cancellation; a terminal receipt is distinct from independent account status and never enables an unqualified engine. Older browser-only responses without an attempt identity retain observation-only behavior. Unit and browser gates for this cut are pending; no live provider is registered.

### WP07 — GLM account port composition

The lifecycle UI cut at `3a4eaa00` passed [unit 48648129722](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48648129722), [Playwright 48648134562](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48648134562), Guards and Atlas Guard. The new private GLM account factory composes the real existing doctor and official browser login seams into the canonical AccountPort, with an immutable trusted options snapshot and one owner Scope shared by independently constructed Location hosts. No producer/client schema changes. The private GLM host requires an explicit provider mapping and remains unqualified: no model admission, no dispatch and no invented authentication observation. The pinned upstream CLI dispatch has no independent account-status command; do not inspect credential storage, use inference as a probe, or infer sign-in from login completion. Tests use real synthetic subprocesses through AppProcess/Omni to prove cross-registry identity, cancellation, denied overlap, installation refusal, no readiness promotion and closed owner refusal. Production composition and live subscription/permission qualification remain intentionally pending. Linux gate pending.

### WP07 — exact GLM model intent qualification

The account-composition cut at `638fd91c` passed [GLM 48654450739](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48654450739), Guards, Atlas Guard and Nix. The next cut derives the explicit model/variant contract from the pinned upstream ModelSelection, model options and V4 user-input row. The private fixture selection resolver refuses unknown, duplicate, disabled or changed provider/model/variant, validates advertised reasoning levels, and never guesses a default. The text command carries the exact selection, the existing pending delivery stores that intent, and the native user row must echo it before cursor retirement. Fixture failures before handoff do not write pending state or invoke exchange; mismatched/missing model receipts preserve uncertainty. These are requested-intent controls, not proof of actual model attribution or live entitlement. The upstream permission broker is an ask-path, not sufficient evidence that every tool is subject to Orchestra authorization. No live execution/registration, native tool enablement, or real account access. Linux qualification pending.

### WP07 — native governance source gate and actual Core admission regression

The exact model-intent cut `0a71df27` passed [GLM Linux 48659594341](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48659594341), Guards and Atlas Guard. A pinned upstream source review identified that the V4 create schema does not expose a general closed tool allowlist, that legacy create/resume restrictions need separate coverage proof, and that turn visibility and an ask-path permission broker are not equivalent to an authoritative pre-effect boundary. The evidence and explicit qualification conditions are recorded in the GLM module guide. Do not activate native tools or dispatch prompts. The real Location/Core/HTTP regression asserts that a registered login-capable unqualified host remains unavailable in both prospective and saved-session selection, even with a usable native API; authoritative assertHost refuses before model execution, tool materialization or durable input promotion. Tighten the typed reasoning-default guard without accepting new values. No runtime permission implementation, fallback, provider registration or generated boundary change. Scoped Linux verification pending.

### WP07 — enforce qualified native observations at the common runner boundary

The admission/source-audit cut `498795a4` passed [HTTP 48662386749](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48662386749), [GLM 48662392043](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48662392043), Guards and Atlas Guard. Core already refuses unqualified native authorization and Orchestra execution ports. This follow-up closes the separate stream-publication gap: when native-tools is not qualified and negotiated, the existing hosted-stream validator rejects all six tool observation event variants before publication. Runner-owned Orchestra tool settlement remains separate and may succeed under its own qualified port. Tests exercise the real runner, durable failed/ended events, absence of tool records, and a positive local-only control. This is defensive output validation, not a native vendor pre-effect gate or evidence that an external side effect was prevented. Gemini and GLM remain unregistered and unqualified. No second permission system, tool executor or generated-client changes. Scoped Linux gates pending.

### WP08 — fourth scripted reference adapter (C12)

The hosted stream boundary at `7c1e89d9` passed [Core runner 48663828178](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48663828178), Guards and Atlas Guard. The next cut introduces an independent test-only fourth adapter and composes it with three distinct scripted registrations using the already existing ExecutionHost port. It reuses HostedDelivery for durable context/cursor retirement, requires an exact explicit model, refuses foreign or missing receipt identity, and leaves a pending marker on interrupted or mismatched handoff. Real runner tests check four registry identities, switching across all four, namespace isolation, two incremental receipts, wrong model refusal before promotion, no replay and joined cancellation. No common, production Core, protocol, UI or product registry changes. The fixture is not a fourth vendor or live qualification. Linux qualification is pending. WP08 final landing still depends on full release and live vendor gates; the execution plan now distinguishes the historical baseline from the current checkpoint.

### WP08 — complete adapter regression and first typecheck cut

Frozen candidate `b079a743`: [C12/core 48664958781](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48664958781) 67/67, [Claude 48665264789](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48665264789) 225/225, [Common 48665270437](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48665270437) 14/14, [Gemini 48665277002](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48665277002) 27/27, [GLM 48665284945](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48665284945) 72/72, Guards, Atlas Guard and Nix success. The scoped package-native typecheck campaign (temporary Linux snapshots, no workflow changes) found actual compile failures: server list union inference, stream typing, optional user attachment fields, branded/literal fixture expectations, and fixture event/effect type inference. The three new adapter tsconfigs also applied a different indexed-access policy to directly imported transitive source, generating hundreds of diagnostics outside the changed files; align only those new configs with the existing Core/Claude package convention, retain strict null checking and explicit boundary guards. No suppression directive, assertion removal or existing compiler-policy change. The app lane also reported three Atlas fixture signature errors in unchanged files; their baseline status must be verified independently, not assumed. Typecheck reruns and targeted runtime regression pending. Do not count the initial red typecheck as qualified.

### WP08 — corrected typechecks and scoped regression acceptance

At product candidate `7b0096276d2e3b7811aba223f890367f0aafa066`, the initial reruns of package-native commands each returned exit 0 but their temporary wrapper incorrectly expected an optional combined-output truncation flag to be literal false. The corrected proof asserts mandatory stdout/stderr flags separately, normalizes only the optional flag, retains complete-output requirements and records a post-assertion completion marker. All 12 commands and the Omni Strict positive controls passed: [adapters (4)](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48674019873), [Core/schema/protocol (3)](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48674025705), [client/plugin/server/CLI (4)](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48674029425), [App (1)](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48674033260). The independent App baseline command also returned exit 0, but its original wrapper was red; do not retroactively mark that job green or attribute the earlier diagnostics to unrelated work without evidence.

The [Core conformance (67)](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48671716072), [Common (14)](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48671721373), [GLM scoped (58)](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48671726333) and [Server HTTP (28)](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48671733263) checks passed. The subsequent nine regression snapshots passed: [Claude 225](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48675137535), [Gemini 27](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48675142933), [GLM 72](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48675205312), [Protocol 34](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48675209586), [Client 108](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48675214481), [Schema 157](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48675219548), [Plugin 3](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48675257541), [UI 16](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48675261130) and [production-bundle Playwright 9](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48675264896). Those nine runs report 651 passes. Scoped counts overlap; do not sum campaigns as unique coverage. A scripted harness is not a live vendor qualification.

### WP08 — complete tracked Core regression and cold Task contract repair

The pinned inventory contained 835 tracked Core `.test.ts` files. Reconstructed the existing Linux balance from the actual tree, measured weights, estimates, reserves, floors, overhead and margin. Used 17 bins and the two existing Linux isolated-file exceptions. Re-read the 19 immutable snapshot requests and verified exact coverage with 835 distinct files and no omissions or duplicates. The ordinary epic workflow unconditionally includes Windows jobs, so this is a Linux-only snapshot qualification, not a claim that the official full epic workflow ran.

Original campaign: 6,925 pass, 63 skip, 3 fail. All three failures were in [original shard 09](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48679330624), one unchanged cold Task test file. [Independent dev baseline `77b50433`](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48681034864) passed 9/9. The old fixture counted a created child but provided neither a registered host nor a compatible hosted model nor a successful hosted reply. The new fixture proves actual cold delegated execution, exact matching model, persisted reply and parent settlement; separate negative controls refuse absent hosts and foreign providers for native, legacy and Markdown configs without native fallback. Existing native and missing-global controls remain. [Focused regression 16/16](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48681615704) and [Core native typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48681707651) passed. Only that exact test blob `b1787f4ca4996c23ae6d21623941de8faef022cf` was incorporated at `d497f5a2151e36be438fc74fac04315bd26371b4`. No production source, contract, guard or workflow changed.

| Linux bin | Files | Pass | Skip | Accepted run |
| --- | ---: | ---: | ---: | --- |
| 1 | 1 | 3 | 0 | [48676950059](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48676950059) |
| 2 | 1 | 2 | 0 | [48676953354](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48676953354) |
| 3 | 45 | 416 | 1 | [48676956880](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48676956880) |
| 4 | 54 | 402 | 2 | [48676963116](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48676963116) |
| 5 | 55 | 519 | 9 | [48677024302](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48677024302) |
| 6 | 56 | 393 | 5 | [48677027808](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48677027808) |
| 7 | 56 | 386 | 15 | [48677032767](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48677032767) |
| 8 | 56 | 493 | 1 | [48677037204](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48677037204) |
| 9 | 56 | 510 | 0 | [48681937409](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48681937409) |
| 10 | 56 | 430 | 1 | [48679336713](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48679336713) |
| 11 | 56 | 456 | 2 | [48679349390](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48679349390) |
| 12 | 57 | 459 | 3 | [48679344538](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48679344538) |
| 13 | 56 | 402 | 2 | [48679406127](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48679406127) |
| 14 | 57 | 471 | 16 | [48679410086](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48679410086) |
| 15 | 57 | 527 | 1 | [48679415184](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48679415184) |
| 16 | 57 | 542 | 4 | [48679419790](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48679419790) |
| 17 | 57 | 509 | 1 | [48679476848](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48679476848) |
| codemode-deadline | 1 | 12 | 0 | [48679480091](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48679480091) |
| omni-default-mode | 1 | 2 | 0 | [48679483993](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48679483993) |
| **Total** | **835** | **6,934** | **63** | **19/19 successful accepted runs; 0 fail** |

The repaired bin uses the exact original 56-file request and exact integrated fixture bytes. Other 18 accepted bins ran against the predecessor; their selected files and product code are unchanged. These receipts are an explicit lineage composition, not 19 fresh runs on `d497f5a`. The new HEAD passed [Guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48682071179), [Atlas Guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48682071173) and [Nix including completion](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48682071175). No additional non-Linux tests were requested; the existing automatic Nix matrix ran its configured platforms. Skips remain skips, not passes.

### WP08 — expanded consumer regression wave

Seven Linux-only disposable snapshots of `d497f5a` were dispatched. The original requests and red results remain below, with their accepted successors. Native test budgets and CLI's documented exclusions were retained. These use the existing snapshot workflow, not a changed official epic workflow; snapshot commands are not represented as identical to every package-native orchestration step. Exact source lineage, cleanup, skips and later corrective receipts are in the [current qualification report](qualification-wp08.md#consumer-qualification).

| Scope | Original run | Recorded outcome and accepted successor |
| --- | --- | --- |
| Full Server Bun | [48691402242](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691402242) | Red: 339 pass / 4 skip / 4 fail from missing HTTP exerciser scenarios. Repaired [48692394508](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48692394508): 343 pass / 4 skip / 0 fail. Later 72-file corrective split receipt is recorded separately. |
| CLI Linux Bun, existing native-lane exclusions | [48691405552](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691405552) | Accepted: 431 pass / 3 skip / 0 fail across 59 files. |
| App unit | [48691410016](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691410016) | Accepted: 2,660 pass / 0 fail across 305 files. |
| SDK-next | [48691412644](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691412644) | Accepted: 33 pass / 1 skip / 0 fail across 8 files; nested subprocess passes are not additive. |
| App browser | [48691459263](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691459263) | Whole-directory run red at 867 pass / 1 fail. Baseline-confirmed Lean alignment repair accepted through three complete-inventory shards: 868 pass / 0 fail across 127 distinct files; [receipts and visual proof](qualification-wp08.md#complete-app-browser-regression-and-lean-repair). |
| App benchmark transport tests | [48691462594](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691462594) | Accepted: 7 pass / 0 fail across 2 performance unit-test files; not a performance campaign. |
| Session UI unit/browser | [48691466195](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691466195) | Accepted: 122 unit passes across 18 files plus a separate 2-pass browser invocation. |

### WP08 — corrective admission and structural acceptance

The [qualification report](qualification-wp08.md#claude-account-admission-repair-p1) retains the independent P1 finding, the two intentionally failing original-host controls, the red first fixture typecheck and the accepted 235-pass full Claude/native typecheck lineage. Modern Claude admission consumes installed-and-signed-in observation; a refreshed unknown result cannot borrow legacy cached sign-in metadata, and a durable pending prompt stays pending until an explicit retry can run it.

The predecessor [repository-gate run 48809299733](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809299733) was red: 7 wrapper checks passed, Godfile and R16 boundaries failed. The 13-path corrective tree `0a274046918160ba1d2d167023713ca77cdbb9b7` reduces duplicate error formatting, preserves the HTTP assertions through a file split and gives the three new packages their effective native Turbo test tasks. [Corrective gates 48812023077](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812023077), [full Server 48811892316](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48811892316), [scoped Core 48812028882](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812028882) and [Core/Server types 48812037580](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812037580) passed including cleanup. No guard, workflow, timeout, assertion or waiver was weakened. The report identifies exact snapshots and overlapping scope.

### WP08 — remaining Linux scope and documentation successor

The [15-library wave](qualification-wp08.md#remaining-test-bearing-libraries) accepted 2,202 pass / 33 skip / 0 fail across 214 files at `e0a9d73`. [Relay, retained and hosted proofs](qualification-wp08.md#relay-retained-checks-and-standalone-hosted-proofs) and the [Desktop scope](qualification-wp08.md#desktop-package-scope) also have accepted receipts with native environment differences, exclusions and skips disclosed. Desktop's original wrapper-environment failure is retained alongside its request-only correction.

The complete 144-file Maestro predecessor campaign reported 989 pass / 3 skip / 1 fail: the one failure is missing guide coverage for the three new adapter modules. The documentation-only successor `9ac5b8018831b0c9f8b324631a27033c5a45de8c` adds the missing module coverage to three existing playbooks and corrects the shared account-cache description; runtime/test/Turbo bytes are unchanged. [Guide successor 48813066536](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48813066536), snapshot `66b42d8c5c70c99f15d2c5fbed789a838b86c08a`, passed 206 tests across 31 files with 12,654 assertions, Omni Strict 3,396 spawns / 0 delegated, and successful cleanup. Per-file parsing separates the unchanged 25-file bin (139 pass / 0 fail) from six required playbook-gate files (67 pass / 0 fail). Skill inventory is current at 396 files / 16 source groups. The accepted six-bin Maestro union is **990 pass / 3 skip / 0 fail across 144 files** through this explicit predecessor/correction lineage; the 67 supplemental passes overlap earlier bins and are excluded from that total. The complete baseline App E2E campaign has receipts for all 11 shards: 168 planned unique files reconcile to 120 selected and 48 native-default exclusions. Shards 1/5/7/9/11 passed their disclosed scopes. Original [shard 3 48812272532](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812272532), 64 pass / 1 fail, and [shard 6 48812574854](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812574854), 102 pass / 3 fail, remain historical red receipts. Their test-only corrections passed [65 cases on 48814040811](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48814040811) and [105 cases on 48815608394](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48815608394), each with cleanup. Original shard 4 failed its held-search visibility control at 65 pass / 1 fail. Its [66-pass successor 48817300903](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48817300903) qualified the minimal runtime/test repair on `a7713a0e`, preserving every original assertion and adding 13; cleanup passed. The unchanged production [benchmark pair](qualification-wp08.md#production-session-tab-benchmark) passed six executions and collected all 90 trials per run, with zero wrong/blank/unknown samples and lower observed scenario medians; no causal or general gain is asserted. Original shard 2 failed 1 of 33 cases because the wheel helper targeted a nested Bash scroller. Its test-only gutter/scroll-owner correction passed [33 cases on 48818917924](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48818917924), source `122c5396`, with original assertions, input and budgets preserved and successful cleanup. Shards 8/10 have accepted test/fixture/helper-only successors on final source `813560fb`: [48820818579](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48820818579) passed 54 cases and [48820825377](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48820825377) passed 85, both with zero skips, failures or flaky cases, successful cleanup and confirmed branch deletion. The accepted 11-bin union is **719 pass / 2 existing skips / 0 fail / 0 flaky across 120 unique selected files**. The original 706 pass / 11 fail / 2 skip / 1 flaky baseline remains recorded; one additional accessibility control yields 721 final cases. The [current receipt table](qualification-wp08.md#maestro-and-configured-app-e2e) retains every baseline failure, exact successor source, native exclusions, existing skips and artifact/environment limits.

The guide/maintenance and ledger changes are a documentation-only successor to the corrective source. The reviewed tree `48426f1bf2dae6af147b85faf89d6fc519ebba59` adds a prose-only playbook follow-up with unchanged frontmatter, coverage headings and stable names, plus the Skills E2E locator correction. The Skills correction retains the original 108 assertions and adds seven; its native 65-case successor is qualified on source tree `227659e865098a79d0cec95823f725447f39f968`, before the prose-only follow-up. Research's locator correction is qualified by 105 native cases on tree `a659a5a92ecadc57e175f933cb6c8990beed913d`. The reviewed file-browser runtime/test repair is consolidated in `a7713a0e422bcb0adc707dc197c2afb73416456a`; its 66-case native browser successor and unchanged-workload production benchmark comparison passed. The subsequent `122c539691241fe0fca2471d5197a70febe56bdf` changes only the existing timeline test helper and passed the original 33-case shard-2 bin, preserving the measured production runtime. Final source tree `813560fb4b5a800fc2f637b2f37d390e3d449fe3` adds eight reviewed E2E test/fixture/helper paths while leaving production bytes identical to `a7713a0e`. Its shard-8 and shard-10 successors, combined App/E2E typing and corrected Godfile request are accepted. This freezes qualification of the 30-path source delta relative to `e0a9d73`; only the qualification report, execution plan and conformance ledger are added in the documentation integration. None of these successors retroactively changes a named predecessor receipt. The exact integrated head and its Guards, Atlas Guard and Nix outcomes are tracked in [PR #1976](https://github.com/gustavomhss/hugr-orchestra/pull/1976), without predicting those outcomes or requiring another documentation commit to record them. No authorized subscription account is available for either vendor in this qualification campaign. Live qualification remains blocked in addition to the still-required entitlement, identity and pre-effect-authority evidence. No live vendor, release or full-epic acceptance is asserted; see the [current integration checkpoint](execution-plan.md#9-current-integration-checkpoint-2026-12-11) and [live provider gates](execution-plan.md#10-live-provider-admission-checklist-unqualified-until-proven).

Final-source [App closure 48820604299](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48820604299), snapshot `578c9b9f097b99a0ded02dceddc772d52ea3637d` on `813560fb`, is retained as 1 wrapper pass / 1 wrapper fail with successful cleanup. The native App command (`typecheck:e2e && tsgo -b`) completed with exit 0 and complete output. The independent Godfile wrapper failed closed before scanning because the shallow request lacked its merge-base target/history; zero files is not qualification. The [Godfile-only successor 48821140659](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48821140659), snapshot `f209aa129095764faa381c29f8fc71ef6c074051`, changes only its disposable request/proof setup on the unchanged source. Both fetches and the native gate exit 0 with complete output: 7,180 files, 386 existing warnings, 0 errors and three setup/gate wrapper passes. Its test/cleanup jobs succeed and branch deletion is independently confirmed; there is no new Omni receipt. App typing is not rerun and the original workflow is not called green.

### Owner-approved foundation delivery (2026-12-11)

On 2026-12-11, the owner explicitly approved merging the current Common/Core/Claude foundation, already-qualified WP08 material and private Gemini/GLM implementations/fixtures as a separate delivery. The [foundation acceptance criteria](execution-plan.md#foundation-delivery-approved-on-2026-12-11) require the preserved source/receipt lineage, Claude-only production registration, review and required checks on the exact integrated PR head. This records a scope decision, not a completed merge or future check results; the semantic contract and every historical red/green receipt above remain unchanged.

Live WP06/WP07 is mandatory follow-up and no longer holds this foundation in draft or blocks its merge after those criteria pass. Gemini and GLM remain private, unregistered and unqualified for production until their official subscription, execution-identity, pre-effect-authority, continuity and lifecycle gates pass. Full-epic completion remains blocked on that follow-up.
