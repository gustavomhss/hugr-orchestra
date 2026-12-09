# WP02 — conformance evidence and open obligations

Status: WP02 pre-extraction test specification complete; baseline captured. Runtime implementation and all target acceptance gates remain pending. The semantic authority is [contract v1](contract.md). This ledger records test scope and outcomes without treating negative baseline evidence as implementation success.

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
