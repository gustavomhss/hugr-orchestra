# Atlas2 navigation and investigation architecture

## Scope and evidence boundary

This is a maintainer-oriented study of how Atlas helps someone understand a change, inspect its evidence and responsibilities, examine impact, and hand a bounded context to an agent. It combines exact-commit source analysis with independent review of fresh Linux Actions captures. It is not a human usability study.

The authorized review method for this study is the combined assessment of five agents. Human sessions are an optional later source of evidence, not a condition for completing this study or proceeding with the scoped implementation. Guided agent reviews do not establish a 240-second human task result.

Product source is fixed at **4f7a4c07d5d1f70f40fd925efd6bda706ee41b29**, tree **adfb16f4bd88f493bb5deb36465499c52214b8dc**. Every source file in navigation/source was fetched through the GitHub connector at that exact commit. navigation/source-manifest.json records blob hashes and canonical URLs. No product runtime, tests, typechecking, server restart, deployment, or product edits were performed by this subagent. The parent collected Linux Actions run **47545637532** (29 scripted checks completed) and supplemental observation run **47546185469** (two observation journeys completed). Both used the unchanged product source above with explicitly synthetic UI data. Fifteen saved images at 1024 × 900, light theme, were independently inspected for this navigation report and their hashes matched to their capture manifests. The supplemental captures did not adjust the camera to improve composition. [Capture review](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/capture-review.md) [Evidence register](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/capture-evidence.json)

The most important architectural conclusion is that Atlas already has careful identity and recovery contracts. Its navigation exposes those contracts less coherently than the underlying code preserves them. The next change should make the investigation and preparation targets explicit, and unify routes to existing actions, without replacing the graph, adding another dashboard, or treating every click as permission to retarget a preparation.

## 1. Current route hierarchy

All routes are under /orchestra/atlas. The route parser accepts an enumerated view and an optional encoded parameter. It defaults unknown views to overview. Query keys are open strings, while investigationHref carries an explicit allow-list of investigation context between destinations. [atlas-route.ts:9–45](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/atlas-route.ts#L9-L45) [state.ts:4–69](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L4-L69)

| Visible entry | Current destination | What owns the content |
|---|---|---|
| Overview | /overview | Retained home workspace |
| Knowledge / Biblioteca | /explore?surface=knowledge&corpus=genesis | Independent reading library |
| Memory | /memory, optional seat/task parameter | Memory workspace |
| Facts | /facts | Fact library filtered by browsing scope, not inspected object |
| Responsibilities | /ownership, optionally own=object | Native ownership document for own, falling back to browsing scope |
| Map | /explore?surface=map | Explorer with Map/List presentation |
| Tools → Screens / Flows / Impact / Proposals | /explore?surface=screens / flows / changes / proposals | Separate retained workspaces |
| Tools → Queries / Review / Activity | /queries / review / activity | Query, review and execution/activity surfaces |
| Tools → Operations | /genesis | Operations workspace |
| Tools → Understand Atlas → How it works / Architecture | /how or /architecture, adapted to flows | Compatibility route into flow workspace |
| Object/fact deep links | /unit/:path, /fact/:key | Unit adapted to scope; fact has a dedicated detail page |

The six primary links and the Tools grouping are explicit in navigation.tsx. The destination adapters preserve scope, selected object, read fields, context target and preparation. The parser also keeps compatibility routes; they are not separate product experiences. Entering the bare chapter root is specially adapted to Knowledge. [navigation.tsx:18–41](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/navigation.tsx#L18-L41) [navigation.tsx:70–83](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/navigation.tsx#L70-L83) [navigation.tsx:168–197](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/navigation.tsx#L168-L197) [navigation-transition.ts:4–22](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/navigation-transition.ts#L4-L22) [workspace-content.tsx:135–211](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L135-L211)

**Implication for a change investigation:** the product offers destinations organized partly by content type (Facts, Knowledge), partly by representation (Map), partly by work (Queries, Impact), and partly by execution history (Memory, Activity). The user must currently assemble a change-understanding journey across these concepts. That is an information-architecture hypothesis, not a measured findability result.

## 2. The distinct identities that must remain distinct

There are more meaningful identities than “the selected thing.” Collapsing them would simplify the screen by breaking important safety and reproducibility properties.

| Identity | Current owner | What it means | Important invariant |
|---|---|---|---|
| Browsing scope | URL scope; unit path fallback; root “.” | The container being explored | Inspecting another object does not change this |
| Canvas highlight | Explorer local activeNode, cached per view | Object whose connections are highlighted | A highlight can exist without an open inspector |
| Inspected object | URL object | The object whose detail is open | It is not automatically the context target or query scope |
| Selected relation | URL relation | A projected relationship, with original links | A relation is not a node or a native index record |
| Responsibilities subject | URL own, falling back to scope | Object whose ownership document is read | It can differ from scope, inspected object and context target |
| Candidate context target | URL target, falling back to scope | Proposed subject for a new context preparation | Inspection alone never changes it; scope-following and explicit selection need a predictable policy |
| Retained preparation target | URL prepare | Subject captured when preparation began | Later exploration and target changes must not silently rewrite it |
| Retained preparation read | URL preparedRead | Expected manifest for that preparation | A source refresh must not silently substitute a newer read |
| Execution/receipt identity | URL hostOperation and host draft/execution state | A concrete admitted or recovered host operation | Reopening must retain its validated input, destination and receipt |
| Current catalogue read | Workspace model manifest | Source of the currently displayed structural model | It is not automatically identical to a historical reference |
| Fact/source reference read | factRead or sourceRead plus sourceRevision/path/id | Exact identity of the evidence being inspected | Missing historical content must not be replaced by current content |
| Query composer | queryScope, mode, queryText | Next requested read | It can differ from a completed result |
| Completed query | execution or saved artifact; retained result | A recorded query operation and result | Result scope/read remain attached to completed operation |
| Revision comparison | base, head, impactScope, comparison | A separate comparison result | Browsing scope and comparison scope are independent |
| Dependency impact origin | URL impact | Original object of a dependents investigation | Selecting another object does not change the origin |

The foundational URL identities are explicit in state.ts. The temporary canvas highlight is intentionally separate from URL inspection; Map click and List/search click therefore do not have identical effects. Preparation input is recovered from a stored operation when present, otherwise from prepare/preparedRead. Fact/source references retain their own read. [state.ts:50–64](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L50-L64) [explorer.tsx:26–71](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L26-L71) [explorer.tsx:143–165](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L143-L165) [workspace.tsx:156–189](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L156-L189) [workspace.tsx:268–309](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L268-L309)

Two distinctions need stronger user-facing treatment:

1. **Candidate target versus retained preparation target.** After beginning a draft for A, the user can choose B as the current context target. The header now describes B, but Reopen preparation still opens A. This preserves the right data contract, yet makes the button’s operative subject difficult to infer without reopening. [state.ts:132–144](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L132-L144) [workspace.tsx:566–678](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L566-L678)
2. **Current read versus reproducible historical read.** Retaining a read identifier in the URL is not a guarantee that its payload can be restored after a reload. Facts and manifests use bounded in-memory retention; query artifacts can be saved durably; comparison results are retained locally. Atlas correctly exposes missing-content states instead of fabricating an old read. The UI should explain what can be resumed and what must be reread. [workspace.tsx:220–236](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L220-L236) [workspace.tsx:268–291](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L268-L291) [query-workspace.tsx:84–166](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/query-workspace.tsx#L84-L166) [impact-workspace.tsx:71–110](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/impact-workspace.tsx#L71-L110)

## 3. Current transition contract

| User action | Source behavior | What is preserved or cleared |
|---|---|---|
| Click/Space a Map card | Changes local activeNode; clears open URL inspection if needed | Scope and context target remain; URL object may be cleared |
| Activate Inspect | Sets URL object through selectObject | Clears relation, fact, source and open preparation; keeps target and retained preparation |
| Click a List/search result | Calls selectObject and opens inspection | Same URL object identity; different primary interaction from Map |
| Enter a scope | Changes scope, clears object and relation | If a preparation exists, keeps context target and preparation. Otherwise sets target to the entered scope |
| Switch Map ↔ List | Changes mapMode and remembers viewport | Preserves inspection, target and read context; per-presentation camera/scroll can restore |
| Type Map search | Replaces mapFilter in URL | Searches descendants of current scope by name/path/purpose; does not search external dependencies |
| Open a fact | Sets fact + factRead | Hides object inspector; retains object for return; closes source/preparation panel |
| Open source from a fact | Sets source identity; clears fact | Same panel becomes source; fact is reachable through browser Back |
| Close/Escape fact or source panel | Clears source/fact/open preparation | Returns focus and scroll to originating workspace/object, not necessarily to preceding reference |
| Open Responsibilities from object | Goes to ownership with own=id | Keeps browsing scope, object, target and other investigation context |
| Change Responsibilities scope picker | Changes own | Does not change browsing scope or inspected object |
| “Back to exploration” in Responsibilities | Synthesizes /explore using current investigation context | This is a destination action, not browser-history traversal; retained surface determines destination |
| Object inspector → Impact | Goes to /queries with mode=dependents, queryScope=id, impact=id | Clears saved/execution; does not itself execute a read |
| Tools → Impact | Goes to /explore?surface=changes | Opens revision comparison; requires base/head/comparison scope |
| Prepare context | Opens prepare/preparedRead, using existing preparation when present | Current target only initializes a new preparation |
| Close preparation | Clears preparationOpen only | Draft identity remains recoverable |
| Discard preparation | Clears preparation and host/resume URL bindings | Existing browsing target and exploration remain |

Sources: [explorer.tsx:104–165](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L104-L165), [workspace-content.tsx:393–435](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L393-L435), [state.ts:108–144](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L108-L144), [workspace.tsx:328–400](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L328-L400), [workspace-content.tsx:239–294](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L239-L294), [workspace.tsx:843–856](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L843-L856).

### Back, Escape and restoration are related but different operations

Browser Back/Forward replays URL navigation. Search, detail-level edits, and query-composer edits use replace; inspection, closing a panel, presentation changes and destination changes usually push history. Consequently, closing a source and then pressing browser Back can reopen that source. This is normal for the present URL contract; an explicit “Back to fact” control should not be implemented by globally changing Close into history.back(). [atlas.tsx:150–172](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/atlas.tsx#L150-L172) [workspace-content.tsx:410–422](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L410-L422) [workspace.tsx:361–380](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L361-L380) [query-workspace.tsx:183–192](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/query-workspace.tsx#L183-L192)

Escape is local to the active surface: object inspector closes inspection; fact/source/preparation panel closes that panel; relation inspector restores its opener; popovers close and restore their summary; dragging cancels. The legacy page-wide key handler also treats Escape in an input as blur. A consistent UX should retain local dismissal and provide a separate named breadcrumb when the user wants to step back through evidence. [exploration-inspector.tsx:31–41](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L31-L41) [workspace.tsx:743–751](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L743-L751) [explorer.tsx:129–140](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L129-L140) [exploration-map.ts:445–459](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-map.ts#L445-L459) [atlas-palette.tsx:259–267](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/atlas-palette.tsx#L259-L267)

Viewport preservation is a real strength. Explorer stores camera, detail level, page and selected highlight by scope/presentation/revision, capped at 80 entries. The chapter keeps 32 reading positions keyed by route/surface/place. These are in-session conveniences, not durable history. Restoring a different revision correctly uses a different viewport identity. [exploration-map.ts:75–89](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-map.ts#L75-L89) [exploration-map.ts:491–512](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-map.ts#L491-L512) [atlas.tsx:119–147](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/atlas.tsx#L119-L147)

The existing capture journey explicitly checks Map→List→Map; fact→source→browser Back→Forward; source close→object restoration; and Responsibilities→Back to exploration with scope/object/target intact. These are meaningful regression contracts. Passing them does not establish that first-time users discover the controls or understand the identities. [capture.journeys.ts:5–34](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/e2e/orchestra/atlas-v2-capture.journeys.ts#L5-L34) [capture.journeys.ts:259–351](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/e2e/orchestra/atlas-v2-capture.journeys.ts#L259-L351)

## 4. Priority findings

Priority describes impact on the maintainer task, not measured frequency. Cost is relative to the existing architecture.

### N1 — Reopen preparation has a different operative target from its adjacent target label

**Priority:** P1. **Cost:** medium. **Dependency:** preparation state and immutable operation recovery.

**Source-confirmed behavior:** prepareContext initializes prepare only when absent. Later “Use as context target” changes target alone. The header displays context.preparationTarget, while the reopen action still opens retained prepare. Entering another scope preserves the draft, correctly. [state.ts:120–144](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L120-L144) [workspace-content.tsx:433–433](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L433-L433) [workspace.tsx:580–678](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L580-L678)

**Task risk:** a maintainer has reviewed B and now sees B in the header, but reopening reveals the earlier A draft. The product is safe from silent retargeting, yet the action’s subject is hidden until the panel opens. It can also disable reopening if the current candidate target is absent from the catalogue, because the button’s disabled condition uses current target even when a recoverable preparation exists. [workspace.tsx:658–670](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L658-L670)

**Minimum intervention:** name the retained work item, for example “Reopen preview for A,” and separately identify “New context target: B” when they differ. Provide a deliberate path to prepare B. If the current model supports only one in-progress draft, use the existing explicit discard flow before replacing it; this fix does not require a multi-draft manager. Preserve admitted operations and receipts, and never reset A’s expected manifest or reuse its operation ID for B.

**Acceptance:** after preparing A, closing, inspecting B and selecting B, both targets remain visible and accurately named. Reopen opens A. A deliberate new-preparation path opens B, making any replacement of an unfinished A explicit. Missing candidate B does not prevent recovery of a valid recorded A operation. Refreshing sources preserves A’s original preparedRead until the user explicitly rereads.

**Observed evidence:** supplemental step 10 shows “Alvo do contexto: atlas.tsx” beside “Reabrir prévia.” Step 11 keeps that header while the reopened panel says “Escopo a preparar: atlas-route.ts.” The route records target B, prepare A and the same preparedRead. This proves the subject mismatch; it does not prove that a human would send the wrong context. The captured request log contains a preview request for A and no host execution. [Target B / retained draft A](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-10-new-target-B-existing-draft-A-1024.png) [Reopened A](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-11-reopened-original-draft-A-1024.png) [Step records and hashes](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/capture-evidence.json)

### N2 — The command palette and keyboard destinations do not obey the current route contract

**Priority:** P1 correctness, small localized repair. **Cost:** small. **Dependency:** canonical navigation adapter.

Palette Map/List still produce legacy query.view values. V2 uses surface=map and mapMode=list. migrateAtlasHref does not translate legacy view; instead, unqualified destinations inherit current investigation surface. A Map command issued from Knowledge can therefore remain in Knowledge, and List issued from Map can remain Map. The advertised g,k Knowledge shortcut also builds a bare /explore and can inherit Map or Impact. [atlas-palette.tsx:18–27](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/atlas-palette.tsx#L18-L27) [atlas-palette.tsx:40–56](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/atlas-palette.tsx#L40-L56) [atlas-palette.tsx:230–234](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/atlas-palette.tsx#L230-L234) [navigation-transition.ts:10–22](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/navigation-transition.ts#L10-L22) [workspace.tsx:54–63](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L54-L63) [workspace-content.tsx:416–419](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L416-L419)

**Minimum intervention:** make navigation links, palette entries and shortcuts call the same canonical destination definitions. Translate supported legacy query.view links at the URL boundary. This addresses actual behavior, not just labels.

**Acceptance:** every entry reaches the same visible surface whether invoked from Knowledge, Map, List, Impact or Responsibilities. Map/List preserve valid scope/object/target and viewport; Knowledge deliberately sets knowledge/corpus. Browser Back restores the prior surface. Deprecated links remain supported where promised.

**Observed evidence:** supplemental step 14 displays separate “Explorar · mapa” and “Explorar · lista” commands. Step 15, after choosing List, still shows the selected Mapa toggle and canvas; its route is surface=map&view=list. Step 16, after choosing Map from the library, still shows active Biblioteca and its empty Genesis page; its route is surface=knowledge&view=map. The g,k shortcut remains a source-derived finding, not a captured interaction in this observation run. [Palette](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-14-palette-map-and-list-options-1024.png) [List command result](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-15-palette-list-destination-1024.png) [Map command result](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-ux-study-16-palette-map-from-library-destination-1024.png)

### N3 — “Impact” names two different tasks and imposes a general query detour on object investigation

**Priority:** P1 task continuity. **Cost:** medium. **Dependency:** query execution and comparison provenance.

The inspector Impact action opens the general Queries surface in dependents mode. The Tools Impact entry opens revision comparison. The former answers “what depends on this object?”; the latter answers “what changed between these revisions, and why is it included?” Both are useful, but their scopes and inputs are different. [exploration-inspector.tsx:171–185](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L171-L185) [workspace.tsx:392–400](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L392-L400) [workspace-content.tsx:171–181](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L171-L181) [impact-workspace.tsx:239–293](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/impact-workspace.tsx#L239-L293)

**Minimum intervention:** retain both engines and existing routes. At an inspected object, offer a clearly named “Read dependents of X” action with X and read identity visible. Expose revision comparison as “Compare revisions,” with an explicit comparison scope. The compact object workflow should present the configured read directly; advanced mode/depth/query editing can expand when needed. It does not need a new Impact dashboard.

**Acceptance:** the user can distinguish dependency traversal from revision comparison before executing; selecting another object never rewrites a recorded impact origin/result; a comparison object opens in Map only when it belongs to the displayed compatible revision. Preserve the current guard that prevents inspecting an old comparison object through an unrelated current catalogue. [impact-workspace.tsx:621–633](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/impact-workspace.tsx#L621-L633)

### N4 — The evidence chain has history but no explicit in-panel return trail

**Priority:** P2 investigation continuity. **Cost:** medium. **Dependency:** panel identity, focus and historical reference retention.

Object → Fact → Source replaces content in one panel. Source clears fact; Close/Escape returns to the underlying object. Browser Back restores the fact, but the panel itself does not expose that relationship as a named action. Existing focus handling intentionally remembers the initial workspace origin, not a nested evidence stack. [workspace.tsx:328–374](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L328-L374) [workspace-panel-focus.ts:33–38](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-panel-focus.ts#L33-L38) [workspace-panel-focus.ts:124–148](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-panel-focus.ts#L124-L148)

**Minimum intervention:** a small evidence breadcrumb or “Back to [fact title]” action inside the panel; retain Close as “return to object/workspace.” Preserve sourceRead, revision and factRead for each step. No additional navigation rail.

**Acceptance:** from a source opened from a fact, returning to the fact restores the same fact/read; Close restores the underlying object and focus; browser Back/Forward remains predictable; a missing historical payload shows its identity and a clear current-reading action without substitution.

The fresh fact and source images confirm distinct reading views and a source header with Close but no named return to the originating fact. The source view correctly states that current file content does not prove the recorded revision; retain that distinction. The first-contact study owns the fuller evidence-reader evaluation. [Fact](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-v2-synthetic-fact-detail-1024-light.png) [Source and current file](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-v2-synthetic-source-current-file-1024-light.png)

### N5 — “Pin target” behaves differently before and after a preparation exists

**Priority:** P2 semantic contract. **Cost:** small to medium depending on chosen policy. **Dependency:** state.ts and target wording.

Before a draft exists, enterScope sets target to the entered scope even if the user explicitly chose another target. Once a draft exists, it keeps target. A pin icon and “Use as context target” can imply persistence that is conditional on an invisible lifecycle boundary. [exploration-inspector.tsx:63–73](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L63-L73) [state.ts:120–129](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L120-L129)

**Minimum intervention:** decide the intended policy explicitly. If “use as target” is temporary until preparation, describe the next scope action’s effect. If explicit pinning should persist, distinguish an automatically-following target from an explicitly chosen target; do not infer pinned status from preparation existence. Preserve the existing prepared-draft invariant.

**Acceptance:** tests cover default target following scope, explicit target behavior, and retained preparation separately. A user can tell whether entering a folder changes a future preparation target.

### N6 — Cross-scope inspection needs a visible location and recovery action

**Priority:** P2. **Cost:** small/medium. **Dependency:** model/detail projection and route actions.

Selecting an object from a fact, query or Responsibilities can set object while retaining the original browsing scope. That is intentional. However, canonical detail(id) returns the catalogue node, while spatial external boundary nodes are cloned with external=true; the inspector’s outside-scope badge tests detail.node.external. This means the visible “outside this scope” cue may be absent for boundary-object inspection. Treat this as a source inference until a targeted interaction is captured. [workspace.tsx:61–62](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L61-L62) [model.ts:150–165](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/model.ts#L150-L165) [model.ts:213–260](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/model.ts#L213-L260) [exploration-inspector.tsx:75–77](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L75-L77)

**Minimum intervention:** identify location relative to browsing scope explicitly in the inspector, independent of boundary-node presentation. Offer “Show in its scope” as a deliberate scope transition; do not silently relocate every selection.

**Acceptance:** a deep descendant, an external dependency, and an object outside the current map page all show where they are. “Show in scope” opens a visible representation; Back restores the prior scope/camera/selection/target.

### N7 — In-session retention is stronger than reload recovery, but missing states do not all provide a local next action

**Priority:** P2. **Cost:** small/medium. **Dependency:** existing saved artifacts and source read contracts.

Missing scope already has a repository recovery button; ownership reads have retry; source reads have retry. A missing fact reference panel shows identity and explanatory text but no direct recovery control. A missing comparison result leaves the editable comparison form and a notice; rerunning is a new read. Saved query artifacts have retry; transient execution IDs can become unavailable after reload. These cases should not all be described as “empty.” [workspace-content.tsx:212–220](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L212-L220) [workspace-content.tsx:226–237](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L226-L237) [workspace.tsx:767–779](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L767-L779) [source-inspector.tsx:59–76](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx#L59-L76) [query-workspace.tsx:109–140](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/query-workspace.tsx#L109-L140) [query-workspace.tsx:565–571](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/query-workspace.tsx#L565-L571) [impact-workspace.tsx:325–339](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/impact-workspace.tsx#L325-L339)

**Minimum intervention:** every state explains what is unavailable, which identity remains, and a relevant action: return to repository, open current facts, reread the same query, reopen saved artifact, retry source, or preserve the reference. Keep the historical result visibly distinct from a new read.

**Acceptance:** test unavailable reference, invalid scope, missing target, read failure, zero matches, no indexed content, and restored operation separately. No failure is converted into an apparently empty success.

## 5. Minimal cohesive information architecture

The unit of work should be an **investigation of a named object or change**, with a clearly separate **preparation for a named target**. Existing routes and panels can support this; a new dashboard is unnecessary.

### A. Keep place stable

The persistent workspace header names the browsing scope, offers Up and the scope ancestry, and pairs Map/List with an explicit search boundary. “Search within [scope]” and “Search repository” are deliberate scopes, not accidental consequences of the prior route.

Map remains useful for topology; List remains useful for scanning and comparison. The representations should share object identity and route state while retaining their different camera/scroll affordances. Use the existing object summary pane as the common primary destination: clicking, Space or Enter on a card/row inspects that object and highlights its connections. “Enter this scope” is a separate, named action in the same unscaled pane. Inspection keeps the browsing scope, preparation target and retained draft unchanged. This changes the present Map interaction contract deliberately; it does not merge the underlying identities.

Do not add a second selected-object strip, repeated overlay actions or another navigation rail. The tradeoff is that topology exploration will update a reading pane more often. Keep the pane collapsible, avoid resetting the camera or scroll when reselecting the same object, and validate that scanning connections remains comfortable. Craft/accessibility work should resolve the matching keyboard and narrow-screen focus behavior; native button semantics and explicit scope entry are the initial implementation boundary.

### B. Make object work local

When an object is inspected, keep its name/path and relation to the browsing scope stable. Provide a concise action hierarchy:

1. Read the object’s summary and source-backed purpose.
2. Inspect facts and sources.
3. Read responsibilities for this object.
4. Read dependents of this object or compare revisions.
5. Choose this object as a context target.

The existing Facts tab, Sources tab, Responsibilities document and dependents query already implement most of these operations. The improvement is to present them as related actions on the current object and preserve a return path. Global Facts and Responsibilities remain useful for broad scans, with explicit scope; they should not masquerade as the selected object’s views.

### C. Make preparation a named persistent work item

The preparation affordance names its actual target. A retained draft names its original target/read/recipient and can be resumed independently of current browsing. “Prepare [current target]” and “Resume [existing draft target]” must not be the same ambiguous control when targets differ.

Preparation is the handoff boundary. Review target, read identity, intended agent and preview before delivery. Preserve immutable host operation/receipt recovery and the distinction between draft preview, materialized context and delivered work. This study does not propose bypassing those safeguards or auto-starting an agent.

### D. Keep the two kinds of impact explicit

Object dependency impact belongs near the inspected object. Revision comparison belongs near a change/revision entry and can also remain in Tools. Neither should automatically overwrite the other’s scope or read identity. A prepared context can refer to either result, but must identify the result it uses.

### E. Keep return mechanisms honest

- **Up** changes container scope.
- **Back to exploration** returns to the stored exploration destination.
- **Back to fact/source** follows the evidence trail.
- **Close/Escape** dismisses the active local layer.
- **Browser Back/Forward** replays route history.
- **Resume draft/result** restores a named work item.

These labels should describe actions, not conceal different implementations behind one generic “Back.” A no-origin deep link should have an explicit fallback destination instead of relying on arbitrary browser history.

## 6. Phased work packages

| Package | Scope | Relative cost | Dependencies | Acceptance gate |
|---|---|---|---|---|
| WP1: canonical destinations | Palette, shortcuts, legacy URL adaptation; unify destination definitions | Small | None beyond existing routing | Matrix of origin surfaces × entry paths reaches the same intended destination; Back preserves state |
| WP2: visible target and draft identity | Header/preparation action names, explicit new target vs retained draft | Medium | Existing draft and operation recovery | A/B target scenario, stale source, missing candidate target, reload/recovered operation; no silent retarget |
| WP3: object investigation continuity | Consistent primary inspection in the existing summary pane, separate scope entry, named evidence return, Responsibilities subject clarity | Medium | Panel focus/identity; craft accessibility work | Click/Space/Enter agree across Map/List; no automatic retarget; object→fact→source→object and object→Responsibilities→exploration preserve exact read and place |
| WP4: impact task integration | Direct configured dependents read, explicit revision comparison route and return | Medium | Query/impact provenance contracts | Separate inputs/results, no stale result mistaken for new composer, compatible-revision object guard retained |
| WP5: recovery and difficult navigation | Missing references/targets, cross-scope inspection, scope-aware no-match recovery | Small/medium | WP1, stable identity vocabulary | Every state has a truthful next action; no automatic broadening, data substitution or target rewriting |
| WP6: focused task review | Authorized five-agent review of maintainer/newcomer tasks against source and fresh captures; optional later human sessions | Review effort | Concrete current or revised flow evidence | Record observed behavior, interpretation risks and recovery paths separately; no invented task-time or human-performance claims |

Do not combine all six into a large speculative redesign. WP1 repairs behavior independently. WP2 addresses the highest-risk ambiguity before delivery. WP3 and WP4 improve the actual investigation sequence. WP5 closes known recovery gaps. The authorized agent review evaluates the whole task, not only isolated screens; optional human research does not block this work.

The following are the implementation entry points, rather than a proposal to create parallel workspace components. The full paths, blobs and canonical commit links are in the [source manifest](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/source-manifest.json).

| Package | Existing code anchors | Contract to retain |
|---|---|---|
| WP1 | atlas-palette.tsx:18–56 and 230–234; v2/navigation.tsx:70–83; navigation-transition.ts:4–22; state.ts:4–69 | Investigation context allow-list, supported deep links and history behavior |
| WP2 | state.ts:120–144; workspace.tsx:156–189, 580–678 and 843–856; host-preparation.tsx | Retained prepare/preparedRead, durable operation and receipt recovery, explicit discard/delivery boundary |
| WP3 | explorer.tsx:143–165; explorer-node-card.tsx:55–85; exploration-inspector.tsx; workspace.tsx:328–380; workspace-panel-focus.ts | Same object identity across Map/List; independent target; focus and camera restoration; exact fact/source read |
| WP4 | workspace.tsx:392–400; query-workspace.tsx:101–219; impact-workspace.tsx:71–180, 239–293 and 621–633 | Composer versus result identity, origin/read of each operation, compatible-revision inspection guard |
| WP5 | model.ts:150–165 and 213–260; workspace-content.tsx:212–237 and 351–378; workspace.tsx:767–779; source-inspector.tsx:59–115 | Truthful missing-reference and retry behavior; no current-read substitution or silent scope/target change |

## 7. Validation plan and step-count discipline

The existing scripted journey is evidence of supported transitions, not a measurement of novice efficiency. Its object→Facts tab→fact→source→current file segment includes explicit control activations and a browser Back/Forward exercise; it also uses direct deep links, programmatic focus and fixture data. It must not be quoted as a human completion rate or typical click count. [capture.journeys.ts:237–300](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/e2e/orchestra/atlas-v2-capture.journeys.ts#L237-L300)

Use these tasks for the authorized agent review. The same tasks can support optional later human sessions, with human observations explicitly separated from the current expert assessment:

| Task | Completion evidence | Review questions |
|---|---|---|
| Find a file implicated in a proposed change | Correct object and browsing scope identified | Does the user know the search boundary? Can they recover from no matches? |
| Decide what a governing fact means and where it came from | Fact, authority/proof state and exact source read distinguished | Does current file content get mistaken for recorded evidence? Can they return to the fact? |
| Identify responsibility without losing place | Correct ownership subject and return to prior exploration | Does “Scope” mean the document subject or browsing container to the participant? |
| Examine who depends on the object | Correct dependency result and origin | Does “Impact” lead to the intended kind of analysis? |
| Compare revisions and inspect a changed object | Base/head/scope identified, compatible object shown | Is the comparison result clearly distinct from the current catalogue? |
| Prepare A, inspect B, then resume A | Draft A retained, B not silently substituted | Can the reopen target be predicted from the header? |
| Return after reload or a missing historical reference | Correct interpretation and deliberate current reread/recovery | Are unavailable, empty and no impact clearly distinguished? |

Count actual control activations and backtracking only after observing the task. Record task wording, starting state, dataset, viewport and familiarity. Do not invent task-time improvements or percentages from this source study.

## 8. Fresh-capture conclusions and remaining limits

The two highest-confidence navigation failures are now paired source-and-image findings: canonical destination mismatch (N2) and the preparation button’s unnamed retained subject (N1). The existing Responsibilities view provides a useful local precedent: it visibly says “Em leitura: atlas-route.ts · Alvo do contexto: atlas.” Reuse that clarity when the current target and the retained preparation differ. [Responsibilities](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/screenshots/atlas-v2-synthetic-ownership-1024-light.png)

Recovery behavior has strengths to preserve. The supplemental library sequence shows “Não foi possível verificar…” with Retry, then the distinct “Nenhum corpus aprovado…” state after a successful empty response. The preparation pending state names its subject and says “Preparando prévia…”; it does not present completion. Search with zero matches names the scope being searched and offers a clear control to clear the filter. The remaining navigation opportunity is an explicit next search scope, not disguising no matches as a data-load failure. [Recovery and state review](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/navigation/capture-review.md)

The reviewed comparison image shows base, destination, change origin, captured comparison, coverage and Export JSON. It corroborates that revision comparison is a distinct task from the query composer. The query image itself is the default facts mode; it is not visual proof of the object-to-dependents transition. That transition, cross-scope badge behavior, explicit-target persistence across drilling and missing historical payload recovery remain source-derived in this report. Earlier gallery images are excluded. The capture receipts establish run provenance and scripted completion, not human task performance, native indexing/comparison fidelity, host delivery or accessibility compliance.

