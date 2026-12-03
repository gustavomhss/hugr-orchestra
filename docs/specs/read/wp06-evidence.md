# Read WP06: shared evidence and inspection UI

Date: 2026-12-03. Status: **component implemented and qualified**. The combined epic qualification, actual-model evaluation and integration/release outcome are recorded separately; the scoped results here do not certify those outcomes.

This increment implements T06.1–T06.5 from [the work packages](work-packages.md). It adds explicit Task evidence handoffs and reachable inspection of settled read receipts. It adds no model-facing input field, public Protocol operation or automatic content elision. Detailed evidence remains in structured metadata and the UI.

## Source provenance

| Commit | Role |
|---|---|
| [b2437db1424a31351863ceda6c2920119cd4ab83](https://github.com/gustavomhss/hugr-orchestra/commit/b2437db1424a31351863ceda6c2920119cd4ab83) | Starting dev base, including the prior read increments. |
| [a05dcb84963254a0c60d1995c0b29521b2162c7f](https://github.com/gustavomhss/hugr-orchestra/commit/a05dcb84963254a0c60d1995c0b29521b2162c7f) | Benchmark test only; production read renderer still unchanged. |
| [55a08a7cd803157629de3874d1a8f239c96e534e](https://github.com/gustavomhss/hugr-orchestra/commit/55a08a7cd803157629de3874d1a8f239c96e534e) | Initial reachable inspection UI and tests. |
| [8f4d127ea67b998833fcffd893000dd0354a819b](https://github.com/gustavomhss/hugr-orchestra/commit/8f4d127ea67b998833fcffd893000dd0354a819b) | Explicit Task sharing, recipient-bound artifact use, rendering coordinates and lazy closed rows. Parents: UI 55a08a7 and WP04 7e17c2dddb89fa53d0ae4f563d2fccc378201edc. |
| [5e4db142997aa286a99e0068f034cae3234c2e37](https://github.com/gustavomhss/hugr-orchestra/commit/5e4db142997aa286a99e0068f034cae3234c2e37) | Typed rendering guard and test import/denial-message corrections. |
| [daf43bb7c5c32207b8cb185176f63fc5bede0f42](https://github.com/gustavomhss/hugr-orchestra/commit/daf43bb7c5c32207b8cb185176f63fc5bede0f42) | Suppress inaccessible nested baselines on retained replay; verify the actual emitted JSON fragment. |
| [5d4f84256e1e5f35545ebf7cfca5bbfb75b9205f](https://github.com/gustavomhss/hugr-orchestra/commit/5d4f84256e1e5f35545ebf7cfca5bbfb75b9205f) | Bounded anchor preview with explicit omission count; qualified core and decoder source. |
| [9afbf65f6136cde74fa786673a8d2c23408096cf](https://github.com/gustavomhss/hugr-orchestra/commit/9afbf65f6136cde74fa786673a8d2c23408096cf) | Final qualified UI: stale emitted text is hidden during loading and terminal failure states. |

The qualified core/decoder tree is `183f7480d111429a5bb545fde5cf85d8430f8e90` at `5d4f84256e1e5f35545ebf7cfca5bbfb75b9205f`. The final UI tree is `6f1ca951d7335c7c7815368cdd08817f3015c65c` at `9afbf65f6136cde74fa786673a8d2c23408096cf`. The latter changes only the card's stale-output guard and its DOM assertions relative to the qualified core/decoder source. This evidence document is a documentation-only addition after those gates.

The component's `read-references.ts` started from WP04 commit `966fc3a389dbc4294f05475ab2c765b2c33f787c`, identical in that path to `7e17c2dddb89fa53d0ae4f563d2fccc378201edc`. The final component branch carries that WP04 parent. Integration preserves the later WP04 corrections and WP05 `FormatOperation` additions. The small `read.ts` nested-baseline change is integrated as a hunk into the combined reader, rather than replacing its newer format implementation.

Integrated source `1fa189fce0ab4ec6604c343113d54a3c2cdf0a0a` was also inspected for the nested-navigation behavior described below. That source inspection is distinct from the component CI qualification in this document.

## Explicit Task handoff policy

The boundary is `ReadSharing.transfer` called by the existing Task executor. No separate sharing tool or endpoint is exposed.

1. The sender must mention the actual opaque `readref_` or `readbase_` token in the prompt that Task durably admits, or in the completed child reply after governance settlement. The executor uses those actual texts, rather than an earlier unchecked input.
2. The host loads both Session records and requires a direct parent/child relationship, equal project IDs, and non-archived sessions.
3. Both Session Locations must match the captured directory and `workspaceID`. A sibling session, another worktree/directory or another workspace does not acquire access merely by knowing the token.
4. The source session must already have access to that active reference. Sharing preserves its original expiry and immutable operation. It grants only the exact mentioned reference, with at most 32 references per handoff and at most 32 additional recipients per reference. Recipient IDs remain charged to the bounded metadata store.
5. The recipient must resolve the granted reference in its current canonical invocation before using the retained artifact. Knowing an artifact handle, or resolving metadata outside that invocation, is insufficient.
6. The receiving `read` still resolves and authorizes the original source before loading retained bytes or executing the prepared operation. A grant does not add a permission allow rule or bypass source, external-directory or Git-child authorization.

The original reference and artifact retention limits remain in force, including the 15-minute reference TTL, bounded index and retained-byte budgets. Repeating the same handoff does not refresh expiry. Failed/inactive candidates, expired references and missing references are unavailable; typed reference failures do not make an otherwise valid Task delegation fail.

Prompt transfer also applies when an admitted Task starts in the background. A completed reply transfers its explicitly mentioned references when it is actually returned through this Task path. Team membership, broad session ancestry and independent background notifications do not automatically share references. Cross-Location transfers are refused; a recipient can make its own authorized path read.

### Transfer is separate from model context

The transfer result says `contextPresence: "unverified"`. It neither injects retained content into the prompt nor claims that the recipient's model has seen, retained or understood those bytes.

Task integration tests use the real durable prompt/reply flow and Session storage. They prove that explicitly mentioned identifiers become resolvable and withheld identifiers do not. They also inspect the scripted provider requests and confirm that retained artifact content was not injected as a side effect. They are not external-model capability tests.

### Nested capabilities keep their own boundary

A shared outer replay does not grant every reference appearing inside its metadata or text.

- **Baselines:** restored acquisition metadata retains its optional comparison baseline only when `resolveBaseline(id, currentSession)` succeeds. Only typed `ReadTool.ReferenceError` failures are suppressed. The exact retained content and `changes` provenance remain intact. The qualified child-replay regression shares only the outer replay, confirms that the original baseline remains unavailable, and confirms that emitted receipts do not advertise it.
- **Retained navigation text:** retained bytes remain exact. Embedded IDs are not silently rewritten and do not receive a blanket grant. Integrated source `1fa189f` adds an explicit shared-replay notice that embedded IDs keep their access/expiry and that unavailable ones require a source-path read.
- **New format navigation:** integrated source `1fa189f` creates ready actions when they first become visible. A known action is reused only if the current session can resolve it; otherwise the normal format-reading path prepares a new action owned by the current recipient. Following it still performs the normal source and Git-child permissions. This avoids returning unusable sender-owned actions after a shared format continuation, while preserving exact retained replay.

The last two integration behaviors belong to the combined WP05/WP06 source. Their full qualification must be taken from the integrated gates, not inferred from the earlier component's 65-test result.

A baseline artifact's private identity also includes its comparison scope. Preparing the same artifact under a different baseline scope is rejected. Source-continuation and ordinary retained-operation identity remain compatible.

## Reachable inspection UI

The feature is wired into all relevant existing paths:

| Path | Behavior |
|---|---|
| `message-part/tools-browse.tsx` registered `read` renderer | Existing BasicTool disclosure shows the inspection card; current `path` input and retained `ref` are recognized alongside legacy `filePath`. |
| `message-part/assistant.tsx` / `ContextToolGroup` | Ordinary grouped context reads have an explicit nested inspection disclosure. Opening/closing notifies the existing size callback. This path otherwise bypasses the registered tool renderer. |
| `message-part/part-maps.tsx` error path | Read errors retain their existing error card and expose the inspection failure state. |
| `read-inspection.ts` | Defensive, bounded decoding of settled metadata; malformed coordinates or attestations do not become verified evidence. |
| `read-inspection-card.tsx` | Source/revision/scope/coverage, comparison, extraction and recovery inspection using existing Solid, i18n and button infrastructure. |

The card distinguishes the coordinate systems instead of presenting one apparent continuous span:

| Receipt field | Meaning shown in the UI |
|---|---|
| `requested` and `scope` | Requested operation and optional full selected source span; selected spans use zero-based, half-open UTF-16 positions. |
| `acquired` | Acquired source coverage, with its original bytes/entries unit. |
| `delivered` | Source ranges attested in the settled tool result. Disjoint head/tail ranges remain disjoint; omissions are not filled. |
| `fragment` | Rendered page span in UTF-16; this alone does not prove source-byte delivery. |
| `rendering` | Acquired normalized adapter-rendering extent and total, in absolute UTF-16 coordinates. |
| `visibleRendering` | Absolute ranges of that rendering visible after final bounding. These remain separate from source-byte coverage. |
| `anchors` | Acquired rendering anchors, not a claim that all those rows/cells/pages were emitted. The first 64 are shown and further anchors have an explicit omitted count. |
| `delivered.complete` / `more` | Completeness of the rendered acquisition page and whether the requested scope has further content. A complete page can still require continuation. |

Transformed CSV, spreadsheet and PDF content never acquires literal source-byte claims merely because it has rendering anchors. A comparison displays its retained scope, missing/changed/unchanged status, before/after digests and lengths without relabeling a selected-scope comparison as whole-file equality.

Loading, failed, expired and conflict states supersede a cached successful receipt. The final state guard also hides old emitted text in those states. A completed legacy result without a receipt can still expose its literal output under the unavailable-receipt state. Output is rendered as escaped text in `pre/code`, not interpreted markup.

Recovery/continuation controls copy supplied calls. They do not execute a new read or widen permission. The card explicitly states that emitted ranges do not establish presence in a later model request.

### Rendering, accessibility and localization

Closed grouped disclosures mount no card. The registered read renderer supplies known content presence to BasicTool so drawing its arrow does not eagerly evaluate the receipt. A real DOM test observes zero receipt accesses and no inspection mount while closed, then verifies mounting when opened.

The implementation uses existing theme tokens for both layouts, native `details/summary`, labelled regions and buttons, focus-visible styling, literal output, and the existing clipboard helper with an inline failure state. The new feature-owned English copy follows the existing i18n fallback pattern; all visible copy is reached through typed i18n APIs. No unreviewed locale translations were manufactured.

These are implementation and Happy DOM assertions. This work did not conduct a screen-reader audit, visual screenshot review, Playwright browser run or native-app performance study.

## Final successful component gates

Every gate below ran on GitHub Actions/Linux through the existing `test-ci` workflow. The product SHA and the CI snapshot SHA are deliberately separate. Qualification snapshots add only the request and a package typecheck step to the CI workflow; those harness changes are not product changes.

| Gate | Product | Snapshot | Run | Test job / cleanup job | Result |
|---|---|---|---|---|---|
| Core sharing and Task/reference regressions | `5d4f842` | `65e2746d09ca0d7361b3d6118206daf82ea4ba40` | [47139352670](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47139352670) | `144370245640` / `144371445455` | PASS: 65 tests, 0 failures, 432 assertions; core typecheck passed. |
| Session UI decoder | `5d4f842` | `61365f8693f647d3a52332c367b550528d6f7d98` | [47139323585](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47139323585) | `144370141773` / `144371626867` | PASS: 9 tests, 0 failures, 45 assertions; package typecheck passed. |
| Final app DOM and renderer benchmark | `9afbf65` | `4841117bc0838944af4c955e18df82e75b08c3f1` | [47141653395](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47141653395) | `144378497230` / `144379897366` | PASS: 7 tests, 0 failures, 85 assertions; app typecheck:e2e and tsgo -b passed. |

All listed cleanup jobs succeeded. Core typechecking used `tsgo --noEmit`; session-ui used its package `typecheck`; app ran `bun run typecheck:e2e && tsgo -b`. No tests ran locally.

The final core gate covered:

- `test/tool-read-sharing.test.ts`: recipient permission denial before artifact loading; exact replay of old retained text after live-source mutation; emitted JSON decoding and concatenation; precise baseline transfer; naked-handle and scope-rebinding rejection; unrelated/cross-Location/workspace/archived-session denial; recipient cap and unchanged expiry.
- `test/tool-task-read-evidence.test.ts`: actual durable Task prompt and completed-reply transfers, withheld-reference isolation and absence of implicit artifact-content injection.
- Existing `test/tool-read-reference-store.test.ts` and `test/tool-task.test.ts` regressions.

The final UI gate covered the production registered renderer, grouped disclosure mounting, reactive loading/expiry/conflict/failure, transformed rendering coordinates, zero closed-row receipt work, and the 10,000-anchor omission case. The seventh app test is the renderer timing benchmark, rather than another behavior case.

Core Omni control: nonce `cf3db9e1ae44c3891949a330289883e4`; **PASS**, 62 spawns and zero delegated spawns. The app's isolated browser-test processes reported **not applicable** with nonce `d469829e24655b5191583c1e047210dc`; they performed no Omni work. No Omni execution claim is made for UI/decoder tests.

## Earlier gates, failures and their disposition

The following attempts remain part of the evidence. A test pass with a failed package typecheck is not reported as an overall pass.

| Gate | Product | Snapshot | Run | Test job / cleanup job | Result |
|---|---|---|---|---|---|
| Session UI | `55a08a7` | `03429464cd640b3cd4339b71d4066ea69e4e6b5a` | [47135718154](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47135718154) | `144357137803` / `144358671590` | PASS: 8/0; typecheck passed. |
| App | `55a08a7` | `223fc2ba77846ddadb531f710f402fbb2948892f` | [47135727721](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47135727721) | `144357172936` / `144358462176` | PASS: 4/0; typecheck passed. Benchmark exposed eager receipt construction while closed. |
| Session UI | `8f4d127` | `63bc638729b407c50acbc831437a643b814b0389` | [47136868861](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47136868861) | `144361233694` / `144361999673` | FAIL: tests 8/0; typecheck rejected rendering.total as unknown. |
| App | `8f4d127` | `56b64557a3c3f77353677c5d57f3dfe390661bd4` | [47136879347](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47136879347) | `144361275614` / `144362328000` | FAIL: tests 6/0; same rendering.total typecheck error. |
| Core | `8f4d127` | `6480feb6d2da6e4ec7f824f6a32d4edb12c30c26` | [47136888146](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47136888146) | `144361302315` / `144363020493` | FAIL: 21 pass, 3 fail, 2 between-test module errors. Private test imports were not exported; one assertion expected denied instead of canonical deny. Typecheck also rejected those imports. |
| Session UI | `5e4db14` | `2a324679bba96d674d77cb831ce0008ffa1806d8` | [47137576358](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47137576358) | `144363800074` / `144364877172` | PASS: 8/0; typecheck passed. |
| App | `5e4db14` | `ba9543ef6aa27f035e585c837eddac14442ea283` | [47137588421](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47137588421) | `144363838017` / `144365218029` | PASS: 6/0; app typechecks passed. |
| Core | `5e4db14` | `1c66cd8c320334197a75053a6a92beb2dc52eb6c` | [47137600911](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47137600911) | `144363876689` / `144365379129` | FAIL: 64/1; core typecheck passed. The new replay test incorrectly JSON-decoded already decoded structured page.content. |
| App | `5d4f842` | `41cb4a7bb28939673807558b50e9f02b3614ed43` | [47139339043](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47139339043) | `144370198738` / `144371582628` | PASS: 7/0; app typechecks passed. Includes the 10,000-anchor regression; precedes the final stale-output guard. |

Every cleanup job in this history succeeded.

The `8f4d127` failures were corrected in `5e4db14`: a typed rendering guard narrows `total`, private test modules use relative imports, and the assertion matches the established permission message. No production permission behavior was relaxed.

The remaining `5e4db14` core failure was a test's double decoding. `daf43bb` compares the structured page's decoded text against the JSON fragment actually emitted in the model-facing result, then concatenates those pages and checks exact retained text. The final 65/0 gate includes this corrected assertion and the nested-baseline regression.

## Production renderer timing

The same benchmark file measures the registered production read renderer under **CI Happy DOM**, using 20 samples after one warm-up render for each state. It deliberately has no wall-clock pass threshold.

The baseline uses the unchanged renderer source:

| Product | Snapshot | Run | Test job / cleanup job | Result |
|---|---|---|---|---|
| `a05dcb84963254a0c60d1995c0b29521b2162c7f` | `0e5c2759f7a1a93a7dfbad6e8d66ec61eda1b508` | [47131414938](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47131414938) | `144341820528` / `144344027627` | PASS: 1 test, 0 failures; cleanup passed. |

| State | Baseline median (ms) | Baseline p95 (ms) | Final median (ms) | Final p95 (ms) |
|---|---:|---:|---:|---:|
| Closed | 1.6013955 | 2.616924 | 1.0869455 | 1.529186 |
| Open | 0.942276 | 1.065708 | 2.6169465 | 3.369518 |

The final measurements are from product `9afbf65` and run [47141653395](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47141653395) above. The baseline open renderer had no new inspection body; the final open renderer includes it.

The first UI implementation measured 2.981356/4.836277 ms median/p95 closed and 3.804840/5.056820 ms open in run [47135727721](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47135727721). That prompted investigation of BasicTool's eager child-presence check and the subsequent lazy-content fix.

These are descriptive samples from separate CI jobs/runners. They do not establish a statistically significant speedup, full-browser latency, whole-session performance or model-task latency. The deterministic closed-row test establishes that the new receipt/card work is absent while closed; the timing table records the measured cost when opened.

## Independent review and remaining evidence boundaries

The format-integration reviewer inspected the actual helper, card and production wiring at `5d4f842`. The review accepted coordinate separation, preservation of disjoint coverage, scoped completeness wording, the later-context disclaimer and bounded anchor omissions. It found that a reused card could still display old emitted text while showing a loading/failure state. `9afbf65` closes that finding; the reviewer rechecked the final guard and its reactive DOM assertion and reported no remaining UI findings.

Root integration review identified the 10,000-anchor decoder mismatch and the nested-capability boundary. The anchor regression and nested-baseline behavior are covered by the qualified component gates. The integrated format-navigation fixes have separate source and qualification provenance as stated above.

The evidence here does not establish external-model usability, reduced provider tokens, comprehension, memory or performance gains on realistic model tasks. The Task fixture uses a scripted provider. Actual-model evaluation, the full epic suite, architecture/generated-client guard decisions and PR integration are WP07 work and must be reported with their own outcomes.

A separate evaluation-fixture contribution is `6b01e4eb398dfecb1e3da4020e983d5e23553cf4`, adding only `packages/core/test/fixture/read-evaluation-adapters.ts`. It supplies five natural tasks for worksheet/formula-cache inspection, PDF page selection, quoted multiline CSV, controlled log rotation and immutable Git content. The harness freezes generated bytes once, including the Git object store, and keeps expected answers on the scoring side. The fixture contribution is not itself a model-evaluation result.

## Changed implementation surfaces

Core behavior lives in `read-references.ts`, new `read-sharing.ts`, Task's existing prompt/reply executor and the small retained-replay hunk in `read.ts`. Its tests are the two new sharing/Task files and the existing Task fixture export.

The UI adds `read-inspection.ts`, `read-inspection-card.tsx`, `read-inspection.css` and the decoder/DOM/benchmark tests; it wires the card into the registered, grouped and error paths described above. BasicTool gains optional known content presence for lazy children. The stylesheet, shared UI i18n context/package export and app language fallback include the feature-owned copy.

No public Protocol operation or additional model-facing tool parameter is introduced by WP06. No production deployment or final integration merge is claimed by this component evidence.

## Public-export and Windows closure

The full repository boundary check found two private imports in the new DOM test. It now loads the same actual components through the existing message-part export and one explicit read-inspection-card export. The real registered/grouped renderer, transitions, provenance, zero closed receipt access and bounded-anchor assertions remain unchanged.

[Linux run 47153439016](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153439016), job `144420873069`, and [Windows run 47154070652](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47154070652), job `144423163041`, each passed **six DOM tests and 42 assertions**. Both cleanups passed. The whole-workspace typecheck passed 31/31 tasks in [47153315141](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153315141). The independent full boundary scan still finds three unchanged CLI test imports; actual baseline/current parity is recorded in [integration-audit.md](integration-audit.md), without an exemption or a claim that the full boundary gate is green.
