# Atlas2 navigation: fresh capture review

## Evidence and limits

This review inspected fifteen saved PNGs at **1024 × 900, light theme** from fresh Linux GitHub Actions runs against product source **4f7a4c07d5d1f70f40fd925efd6bda706ee41b29**. Images were opened individually, matched to their recorded routes, and copied without modification into navigation/screenshots. All fifteen image hashes match their manifests. The [evidence register](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/capture-evidence.json) records each original artifact path, reviewed copy, route, SHA-256, manifest and run.

| Collection | Run / snapshot | Recorded outcome | Provenance |
|---|---|---|---|
| Existing capture and regression journeys | 47545637532 / 9e029670213ad4af46ab5c0e8e86b1d0c30c256d | 29 completed checks, no failed/skipped/flaky checks in receipt | [Receipt](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/receipt.json) |
| Supplemental navigation observations | 47546185469 / bf2d6f23b0db238d3b6f44b10a4a4964dab02cf9 | Two completed observation journeys | [Receipt](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/receipt.json) |

The product source was unchanged; snapshot differences supply CI observation material. Both collections use synthetic UI fixtures. Their declarations explicitly exclude native indexing, native Git comparison, verification, host delivery and model inference as the source of fixture responses. The supplemental manifest records cameraAdjustedByCapture=false. This establishes observed UI state in these scenarios; it is not human usability validation or an accessibility-compliance result. Existing captures include interaction-driven scroll positions, so the comparison heading being above the viewport must not be reported as an initial-layout defect.

The complete [supplemental step JSON](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-1024.json) includes observation names, exact URLs, geometry, request bodies and hashes. The [existing journey manifest](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-eff4f-journeys-production-channel-chromium/atlas-v2-synthetic-capture-manifest.json) records capture identities, provenance and journey coverage.

## 1. Named target and retained preparation

### Scripted setup and actions

The supplemental sequence starts at a known Map route with atlas-route.ts as the selected object and context target. It prepares that object, captures pending and ready preview states, closes the panel, inspects atlas.tsx, chooses it as the context target, and reopens the retained preview. These are scripted actions from a controlled starting state, not a measured user task or a claim about discovery.

### Observed result

[Step 10](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-10-new-target-B-existing-draft-A-1024.png) shows the selected atlas.tsx inspector stating that this object is the context target. The persistent header also says **Alvo do contexto: atlas.tsx**, directly beside **Reabrir prévia**. Nothing in that closed-panel header names the retained draft’s subject.

[Step 11](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-11-reopened-original-draft-A-1024.png) keeps the atlas.tsx target in the header while the panel says **Escopo a preparar: atlas-route.ts**. The route keeps target=…/atlas.tsx and prepare=…/atlas-route.ts, together with preparedRead=synthetic-ui-manifest-head. The request log contains the preview request for atlas-route.ts and no execute request. The old draft was preserved; the problem is predicting which work item the unnamed reopen action addresses.

**Recommendation:** name the retained preview in its action and distinguish it from the candidate target. Starting a new preview for the candidate must be deliberate. A second live-draft management surface is not required: the existing explicit discard flow can handle replacement of an unfinished draft while durable operation identities and receipts remain intact.

The existing [Responsibilities view](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-v2-synthetic-ownership-1024-light.png) is a useful precedent. It states **Em leitura: atlas-route.ts · Alvo do contexto: atlas**. Its separate subject and target are readable without treating either as the other.

## 2. Palette commands resolve to the wrong visible destination

### Scripted setup and actions

From the Map, the supplemental script focuses the main workspace, opens the palette with /, and selects **Explorar · lista**. It separately starts from the library and selects **Explorar · mapa**. The palette options are visible in [step 14](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-14-palette-map-and-list-options-1024.png).

### Observed result

| Command | Recorded route state | Visible outcome |
|---|---|---|
| Explore · List from Map | surface=map&view=list; no mapMode=list | [Step 15](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-15-palette-list-destination-1024.png) still has Mapa selected and displays the node canvas |
| Explore · Map from Library | surface=knowledge&view=map | [Step 16](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-16-palette-map-from-library-destination-1024.png) still has Biblioteca selected and displays the Genesis library empty state |

The route and image agree in both cases. This is a reproducible destination error, not merely a terminology concern. The repair should centralize the destinations used by the navigation, palette, shortcuts and legacy-link adapter. The g,k shortcut mismatch is derived from source and was not exercised in these supplemental screenshots.

## 3. Existing object and evidence journeys

[Step 7, List](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-07-same-object-list-click-1024.png) shows atlas-route.ts selected with its object inspector open and the context target still atlas. The inspector explicitly says that inspection keeps the current context target and offers a separate **Usar como alvo do contexto** action. That distinction should survive the proposed common click/Space/Enter inspection behavior across Map and List. The existing pane provides the required object actions; another selected-object strip would duplicate it.

The [Fact capture](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-v2-synthetic-fact-detail-1024-light.png) shows the governing claim, authority/authorship/source freshness/proof distinctions, a code anchor and a Close control over the Map. The [Source/current-file capture](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-v2-synthetic-source-current-file-1024-light.png) shows the recorded reference, current project file and an explicit statement that the current content does not prove the recorded revision. The source header has Close and no named return to the originating fact. Source code and the scripted journey establish that browser Back restores the fact while Close returns to the underlying object; a screenshot alone would not establish that transition.

**Recommendation:** add a named evidence return within the existing reader. Keep Close/Escape as local dismissal and preserve the exact recorded read for each reference. The source reader’s current-versus-recorded distinction is a strength to retain.

The [Responsibilities capture](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-v2-synthetic-ownership-1024-light.png) also shows **Voltar à exploração**, a subject picker, the native responsibilities document and linked source rows. The source-defined return synthesizes an exploration destination from retained context; it is not arbitrary browser history. A future named return should continue to restore the originating exploration state, including Map/List, object, scope and target.

## 4. Queries and revision comparison are separate tasks

The [query composer capture](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-v2-synthetic-query-composer-1024-light.png) is in the default **Encontrar fatos** mode with a scope field, text filter and **Executar leitura**. This image proves the general query composition surface, but it does not show the inspector’s dependents action being invoked.

The [comparison capture](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-v2-synthetic-impact-1024-light.png) instead shows Base, Destino, change origin, **Comparar revisões**, a captured comparison summary, partial coverage and Export JSON. The comparison is a distinct, recorded operation with different input identities. Its focused destination field and scrolled reading position account for the partly cropped introduction.

**Recommendation:** keep these operations distinct and name them before execution. An object action should configure the dependency read for that object; revision comparison should expose its base/head/scope explicitly. The current source guard that permits Map inspection only for objects compatible with the displayed revision must remain. Do not claim that the default query image proves an observed dependents detour; that finding relies on the exact source wiring.

## 5. Recovery and progress states

| State | Visible evidence | Navigation implication |
|---|---|---|
| Scoped search, no matches | [Step 3](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-03-search-no-match-1024.png) says zero objects and explains that the search is within atlas; the clear-filter X remains available | The state is truthful. Make the search boundary equally clear before typing and provide a deliberate wider-scope search when appropriate; do not broaden silently |
| Preview pending | [Step 8](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-08-preview-pending-1024.png) names atlas-route.ts, displays Preparando prévia and disables the preparing action | Progress retains subject identity. Preserve it while improving the distinction between pending, ready and delivered work |
| Library unavailable | [Step 12](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-12-library-unavailable-1024.png) explains that the knowledge index could not be checked and offers Tentar novamente | Failure is explicit and locally recoverable |
| Library empty after successful retry | [Step 13](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-13-library-empty-after-retry-1024.png) says no approved corpus is configured; the failure wording and Retry have gone | Empty and unavailable are correctly distinguished. The primary first-use goal may still need a more useful onward route, evaluated in the first-contact study |

The screenshots do not cover every recovery condition. Missing historical fact payloads, an absent candidate context target beside a valid recovered operation, explicit target persistence across scope entry, and boundary-node location cues remain source-derived findings. They need targeted implementation acceptance cases, not invented visual proof.

## Result for the next implementation

Repair canonical destinations first. Clarify the retained preparation subject next. Then unify primary object inspection in the existing summary pane, retain explicit scope entry, and add an evidence-return action. These changes address concrete interruptions in one maintainer task while preserving the product’s useful identity, read provenance, viewport and execution-recovery contracts.
