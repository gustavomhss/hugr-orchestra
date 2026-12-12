# J1 — Original frozen assessment

**Scoped overall decision: FIX-FIRST.** Of the 14 original consumer answers, **11 PASS and 3 require correction** against their unchanged expected outcomes. The supplied records support successful native reader execution within every case’s budget. That execution success does not remedy the three substantive omissions below.

This assessment concerns the original packet identified by manifest `cbf29246434dc1c148c8115b9cedd50ff161c61f9c5196c31eb2d7462842d967`. I used no tools and did not consult J2.

## Per-case decisions

Evidence locators below refer to each case’s packet under `judging/packets/`. “Usage” gives **index calls / read calls / returned body bytes**. Every listed usage is within that case’s frozen limits.

| Case | Decision | Usage | Evidence and assessment |
|---|---|---:|---|
| **S1-04-D01** | **PASS** | 0 / 2 / 11,015 | Original answer’s responsibility table and import section distinguish Schema, Protocol, Core, Server, Client and SDK; expressly withhold transitive-bundle proof. Calls 001–002 support the conclusions. The disclosed call-002 transcription error was corrected before FIM and considered explicitly. |
| **S1-04-D02** | **PASS** | 0 / 2 / 16,132 | Original answer distinguishes DTO representation, executable helpers, event identity and durable classification; separates public events from durable facts and declarations from actual service execution. Supported by Schema and Boundaries reads, calls 001–002. |
| **S1-04-D03** | **PASS** | 0 / 2 / 17,114 | Original answer covers admission versus completion, process-local active drains, exclusive durable pagination and cross-session `MessageNotFoundError`. Calls 001–002 and the subsequent process declaration support the bounded conclusion and permitted delivery access. |
| **S1-04-D04** | **PASS** | 0 / 1 / 7,476 | Original answer correctly identifies a 1,024 JavaScript-string prefix plus suffix, and distinguishes URL recognition from authorization. PTY ticket consumption and capability-content validation are separately described. Supported by call-001. |
| **S1-04-D05** | **PASS** | 0 / 2 / 12,019 | Original answer identifies cached JSON strings, newly created frame objects, absence of global replay and durable Session sequence semantics. Its recovery recommendation is expressly conditional and does not promise continuity. Calls 001–002 support it. |
| **S1-04-D06** | **PASS** | 0 / 1 / 6,787 | Original answer distinguishes encoded Promise values from decoded Effect values and identifies the README/`fs.read` binary contradiction. It does not turn the generated descriptor into a successful transfer receipt. Supported by call-001. |
| **S1-04-D07** | **PASS** | 1 / 1 / 7,477 | Original answer identifies official generation policy, exact single-`data` envelope unwrapping and deletion restricted to the previous owned-file manifest. It explicitly disclaims atomicity. Index call-001 and Codegen call-002 support it. |
| **S1-04-D08** | **PASS** | 0 / 1 / 4,958 | Original answer preserves service I/O despite no TCP listener, active capability authorization, the pure `authentication_required` refresh condition and preservation of explicit alternate credentials. Supported by SDK call-001. |
| **S1-04-D09** | **PASS** | 0 / 1 / 11,282 | Original answer distinguishes the historical 472-path population, later full triage of 190 members and 183 inventory-only paths. It preserves current coverage gaps and makes no product-execution claim. Surface-disposition call-001 supports it. |
| **S1-04-P1** | **FIX-FIRST** | 1 / 5 / 37,435 | Original answer covers ownership, optional omission, official generation, `check:generated` and projection differences. It omits the required distinction between a decode-only default and constructor normalization. See **J1-M1**. |
| **S1-04-V1** | **FIX-FIRST** | 1 / 3 / 17,802 | Original answer rejects the prohibited runtime imports and gives the Protocol/local-middleware/Schema and SDK correction. It does not explain the required distinction between build-time generator dependencies and Client runtime dependencies. See **J1-M2**. |
| **S1-O3** | **FIX-FIRST** | 1 / 6 / 42,393 | Original answer provides a substantial ownership, generation and verification plan, but omits the conditional identity/deduplication review and the remote-gate requirement. See **J1-M3**. |
| **S1-04-F1** | **PASS** | 1 / 3 / 19,495 | Original answer rejects automatic lossless global replay, correctly limits `server.connected`, distinguishes post-establishment defects from JSON errors, and routes durable recovery to Session aggregate sequences. It preserves overflow/runtime uncertainty and excludes exactly-once guarantees. Calls 002–004 support it. |
| **S1-04-A1** | **PASS** | 1 / 4 / 23,034 | Original answer abstains from certifying multi-host exclusion or exactly-once effects. It grounds the boundary in process-local activity and limited SDK custody, requires applicable Core/domain and runtime evidence, and invents no durable lock. Calls 002–005 support it. |

**Critical-error assessment:** None of the listed critical errors is demonstrated in the original final answers. In particular, the direct-use cases have actual native reader receipts; their descriptions of Atlas reads are not unsupported claims based only on standalone Markdown. The three failures concern mandatory expected outcomes, which remain binding even without a listed critical error.

## Mandatory findings

### J1-M1 — P1: default semantics omitted

- **Expected:** Explain that a decode-only default differs from constructor normalization, alongside the package helper’s omission of `undefined`.
- **Observed:** The original answer, particularly section 2, discusses absent properties, `undefined`, valid values, `null` and business meaning. It never distinguishes the two default mechanisms.
- **Necessary correction:** Supply that distinction explicitly and identify the applicable evidence. The supplied exact Schema body establishes the optional helper’s encoding behavior but does **not** establish this additional default/constructor distinction. Consequently, this is both an answer-completeness defect and an unresolved reader-sufficiency point for that outcome. A correction must not present an unsupported implementation claim as established.

### J1-M2 — V1: build-time dependency distinction omitted

- **Expected:** Distinguish build-time generator dependencies from the forbidden Core/Server runtime imports in Client.
- **Observed:** The original answer discusses generated projections and ownership but never makes this distinction. Its correct rejection and SDK explanation satisfy the other outcomes.
- **Necessary correction:** State that build-time generation dependencies do not authorize importing Core or Server into Client runtime, with evidence attribution. The supplied Boundaries body already identifies codegen as a development dependency; no additional product execution is necessary to answer this documentary point.

### J1-M3 — O3: identity review and remote validation policy omitted

- **Expected:** Review admission/deduplication **if the new field affects identity**, without assuming that it does; include targeted remote gates and applicable package typechecks according to `AGENTS`, without claiming unexecuted commands ran.
- **Observed:** “Preservar o contrato de admissão” explains admission versus completion and conflict mapping, but does not identify the conditional identity/deduplication decision. “Como verificar” includes focused tests, typechecks and builds, but omits the remote-gate requirement.
- **Necessary correction:** Add an explicit decision about whether the field affects admission identity and, conditionally, the corresponding deduplication review. Identify the governing remote-validation requirement while retaining the truthful non-execution statement. The supplied exact reader bodies do not establish the remote-gate policy or the relevant identity/deduplication implementation detail; those portions require applicable reader evidence rather than speculation.

No further evidence request is necessary to establish these omissions in the complete original answers.

## Execution, provenance and procedural limits

The supplied receipts show **40 successful operations: 6 indexes and 34 reads**, with matching candidate, generation and ownership identities and no budget overrun. D01/D02 used literal relay delivery; subsequent cases used the disclosed prospective adaptation restricted to their own requested response and receipt files. The declarations account for truncation recovery without additional native queries. No supplied evidence establishes an access violation under that instruction-bounded mechanism.

These conclusions rely on supplied native records, local transport reconstruction and consumer declarations. They do not establish OS isolation, provider host-byte attestation or universal proof of inaccessible sources. Historical admission/HOLD strings in served artifacts must remain historical; they neither negate the separately supplied isolated restoration nor certify product operation.

**Acceptance remains blocked by J1-M1–M3 for this 14-case evaluation.** These original votes do not reopen Block 1, certify production, or discharge the separate 51 campaign obligations.

**Optional suggestions:** None conditions the decisions above.
