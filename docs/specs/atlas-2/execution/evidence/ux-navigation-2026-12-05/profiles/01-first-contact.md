# Atlas 2 — First-contact developer walkthrough

**Conclusion:** Keep the existing task-oriented Home. Make Map selection deliver an immediate object summary, make location/search scope visible, preserve a local evidence trail, and reveal context-draft machinery when the developer has chosen to prepare work. The merged structural canvas improves space and preserves technical distinctions, but still asks first-time developers to discover controls and reconcile identities before receiving a useful answer.

## Scope and evidence

This is an expert walkthrough of a **simulated first-time developer**, not real user testing. The persona knows files, Git and dependencies, but does not know Atlas's vocabulary or this repository. No participant quotes, success rates, timings or comprehension results are invented.

Product source: `4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`; tree: `adfb16f4bd88f493bb5deb36465499c52214b8dc`. Fresh Linux CI runs: **47545637532** (29/29, snapshot9e029670; only capture request differs from product source) and **47546185469** (supplemental observations). Twenty screenshots were personally viewed. Exact sources are indexed in source-index.json. No product code was modified and no application/test/typecheck ran locally.

Synthetic/native fixture data proves the captured UI state, not production coverage. Displayed revision identifiers are reading data, not the renderer's source commit. Passing CI establishes behavior, not that people understand it.

## Recommended interaction contract

One click, Enter or Space on a main object card selects it and opens/updates the same summary pane in Map/List/search. Folder entry is a distinct Explore contents action; double-click can remain an optional shortcut. Selection changes neither scope nor context target nor draft and executes no query/agent.

The summary should read in this order: Object name and disambiguating path → Declared purpose, or precise unavailable state plus valid next action → Declared responsibility and key relationship questions → Relevant statements/evidence → Explicit Prepare context for this object action. Do not refit or recenter on each selection. Explicit Fit/Focus remain available; Collapse details preserves selection and camera. Use the same logical summary pane as a compact expandable sheet. Initial selection must not automatically cover the whole map with all facts/policy copy.

**Tradeoff:** Persistent summary consumes some canvas after selection. This is justified for first-contact understanding if camera remains stable and summary is collapsible.

**Decision against an extra strip:** Do not add another floating selection toolbar/strip. It adds a state and still requires an extra action to read the answer; current inspector can provide the useful response.

The evidence supporting this decision is the selected-only desktop state ([F13 · atlas-v2-map-refinement-after-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-map-ref-7ca40-relation-production-channel-chromium/atlas-v2-map-refinement-after-selection-1440-light.png)), the available existing summary ([F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png)), and narrow selected/inspected states ([F14 · atlas-v2-canvas-mobile-selected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-selected-390-light.png); [F15 · atlas-v2-canvas-mobile-inspected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-inspected-390-light.png)). The mobile inspector currently takes almost all content height; the unified contract therefore needs a compact first summary, not automatic expansion to every section.

## Keep these strengths

- Home already frames useful tasks: how the system fits together, responsibility, evidence and change. Keep that entry; do not add a new dashboard. [F01 · atlas-v2-synthetic-first-use-entry-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-entry-1440-light.png)
- Current-file contents and recorded source identity are deliberately distinguished. Preserve that honesty. [F16 · atlas-v2-source-reference-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-source-reference-1440-light.png); [F08 · atlas-v2-synthetic-source-code-first-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-inspect-40fd7--at-1440-production-channel-chromium/atlas-v2-synthetic-source-code-first-initial-1440-light.png)
- Executed results preserve recorded scope and partial-coverage language. Keep this close to conclusions. [F12 · atlas-v2-synthetic-query-result-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-query-result-1440-light.png)
- A retained draft is not silently overwritten by browsing another object. Fix the action's identity/wording while preserving the draft. [S03 · atlas-ux-study-10-new-target-B-existing-draft-A-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-10-new-target-B-existing-draft-A-1024.png); [S04 · atlas-ux-study-11-reopened-original-draft-A-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-11-reopened-original-draft-A-1024.png)

## Ten prioritized findings

Priority is expert-assessed risk, not measured frequency. P1 means a primary entry/understanding/trust/target task is at risk. P2 means repeated interpretation or recovery friction.

### FC-01 · P1 (High) — Search does not expose its boundary before the user forms a query

**Observed:** The Map input visibly says only Search/Buscar. Search matches descendant object names, paths and declared purposes, excludes the current scope itself and excludes objects outside it. A scope explanation appears after results are shown. The empty result suggests another wording but offers no direct repository-wide retry.

**Likely effect, not a tested user result:** A newcomer with a feature-level question can interpret a scoped, literal no-match as absence of relevant code. Seeing an external dependency in the Map but not finding it through the same input can look inconsistent.

**Why it matters:** Finding the first relevant object is the entrance to every later task. This is a frequent, recoverable failure that can make the whole repository feel unmapped.

**Smallest change:** Keep literal search. Before entry, show a visible scope control (This folder / Whole repository) and name/path/purpose hint. In no-match, keep the term and offer Search the whole repository. Distinguish code search from knowledge search explicitly on Home.

**Tradeoff:** A scope chip consumes toolbar space; it removes a hidden constraint. Do not promise semantic or full-text search the implementation does not provide.

**Current code:** [explorer.tsx:467-485](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L467-L485); [exploration.ts:109-136](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration.ts#L109-L136); [explorer.tsx:250-284](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L250-L284); [atlas-exploration-v2.ts:65-68](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts#L65-L68); [atlas-exploration-v2.ts:139-143](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts#L139-L143); [home-workspace.tsx:53-61](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/home-workspace.tsx#L53-L61); [home-workspace.tsx:74-96](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/home-workspace.tsx#L74-L96).

**Fresh images:** [F01 · atlas-v2-synthetic-first-use-entry-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-entry-1440-light.png); [F02 · atlas-v2-map-native-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-map-native-initial-1440-light.png); [S01 · atlas-ux-study-03-search-no-match-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-03-search-no-match-1024.png); [S02 · atlas-ux-study-03-search-no-match-390.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-855d7-s-at-390-production-channel-chromium/atlas-ux-study-03-search-no-match-390.png).

**Acceptance criteria:**

- The search boundary is visible before typing at desktop and narrow widths.
- Searching for a known object outside the current scope explains the boundary and provides one action to broaden it without retyping.
- A no-result state distinguishes no match from read failure or absent index.
- Home states which corpus it will search even if knowledge availability changes.

**Proposed copy:**

| EN | PT-BR |
|---|---|
| Find files or folders… | Buscar arquivos ou pastas… |
| In this folder | Nesta pasta |
| Whole repository | No repositório |
| No matches in {{path}}. Search the whole repository for “{{query}}”. | Nenhum resultado em {{path}}. Buscar “{{query}}” em todo o repositório. |

### FC-02 · P1 (High) — Selection is a destination without an obvious next action

**Observed:** Clicking a Map card updates activeNode and clears an existing object inspector. Reading details needs the eye control, I shortcut or a file double-click; entering a non-file needs arrow, double-click or Enter. Clicking the same object in List or search opens its inspector. The visible body of the card is the largest target.

**Likely effect, not a tested user result:** A newcomer may click the natural large target, see only emphasis, and conclude that information is missing or that the map is decorative. Changing presentation also changes the expected result of clicking the same object.

**Why it matters:** The Map's central promise is understanding code. A first click should establish an understandable next step even if it deliberately preserves the canvas.

**Smallest change:** Make one main-card click, Enter or Space select the object AND open/update the same object-summary pane in Map, List and search. Keep entering a folder/area as a separate labeled Explore contents action; double-click may remain a shortcut. Selection must not change scope, context target or draft, and must not run queries or agents. Use the existing inspector, simplified to path/purpose/next actions, rather than adding a second floating strip.

**Tradeoff:** The summary consumes canvas after the first selection. Preserve camera/pan/zoom, do not refit on each selection, and allow an explicit Collapse details control. At narrow widths, the same logical pane should open as a compact summary with an expand action, not immediately cover the entire map. Arrow keys move focus only; Enter/Space commit selection and update summary. This contract trades some immediate canvas area for a predictable first useful answer and removes a second click.

**Current code:** [explorer.tsx:143-158](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L143-L158); [explorer-node-card.tsx:55-85](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L55-L85); [explorer-node-card.tsx:143-167](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L143-L167); [explorer.tsx:288-296](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L288-L296); [explorer.tsx:220-232](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L220-L232).

**Fresh images:** [F13 · atlas-v2-map-refinement-after-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-map-ref-7ca40-relation-production-channel-chromium/atlas-v2-map-refinement-after-selection-1440-light.png); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png); [F05 · atlas-v2-synthetic-map-list-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-list-1440-light.png); [F14 · atlas-v2-canvas-mobile-selected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-selected-390-light.png); [F15 · atlas-v2-canvas-mobile-inspected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-inspected-390-light.png).

**Acceptance criteria:**

- Main-card click, Enter and Space select and update the same summary in Map/List/search.
- Selecting B after A keeps a summary open and replaces its content with B; scope, target and draft remain unchanged.
- Folder entry has a separate labeled Explore contents action; Enter on the main card does not secretly drill.
- Selection updates do not refit or recenter the camera; explicit Fit and Focus remain user actions.
- At390px, selection yields a compact summary with object identity/purpose and an expand action; closing/collapsing restores unobstructed Map.
- No new floating toolbar or preview state is introduced.

**Proposed copy:**

| EN | PT-BR |
|---|---|
| Selected: {{name}} | Selecionado: {{name}} |
| Open details | Ver detalhes |
| Explore contents | Explorar conteúdo |

### FC-03 · P1 (High) — Context preparation asks the newcomer to learn target state before having a work intent

**Observed:** The Map header keeps Context target and Prepare context visible; its short explanation is visually hidden by the hosted-Map CSS. The object inspector places target-match/mismatch status and a separate Use as context target action above purpose. Scope, selected object, context target and prepared draft can be distinct.

**Likely effect, not a tested user result:** A developer who only wants to learn what a file does may wonder whether selecting it will send or change something. A developer ready to prepare context can reasonably assume the prominent button applies to the object just inspected.

**Why it matters:** The distinction is technically necessary, but presenting it too early increases concepts and the chance of a wrong-scope handoff. Draft preservation must remain explicit.

**Smallest change:** Keep the existing state contract and explicit final execution. Move target machinery into an initially collapsed context tray that becomes active after Create context draft. Provide Prepare context for {{object}} in object details; when a draft already exists, name its scope and offer Reopen {{draft}} or Create a new draft for {{object}}. Keep a clear selected-scope summary at the preparation boundary.

**Tradeoff:** Do not make every selection retarget an existing draft. A direct object action must be explicit about creating or switching a draft rather than silently replacing retained preparation.

**Current code:** [workspace.tsx:660-680](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L660-L680); [exploration-inspector.tsx:63-74](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L63-L74); [state.ts:50-59](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L50-L59); [state.ts:122-144](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L122-L144); [host-preparation.tsx:417-527](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/host-preparation.tsx#L417-L527); [explorer-map.css:63-94](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css#L63-L94).

**Fresh images:** [F01 · atlas-v2-synthetic-first-use-entry-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-entry-1440-light.png); [F04 · atlas-v2-synthetic-first-use-target-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-target-1440-light.png); [F14 · atlas-v2-canvas-mobile-selected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-selected-390-light.png); [S03 · atlas-ux-study-10-new-target-B-existing-draft-A-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-10-new-target-B-existing-draft-A-1024.png); [S04 · atlas-ux-study-11-reopened-original-draft-A-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-11-reopened-original-draft-A-1024.png).

**Acceptance criteria:**

- Before creating any draft, basic object understanding does not require interpreting context-target mismatch prose.
- The preparation entry action names the actual object/scope it will prepare.
- When browsing B with draft A retained, both the action and panel title identify A, with a separate explicit action for B.
- Preview and final delivery remain distinct, with recipient, source reading and destination visible before execution.

**Proposed copy:**

| EN | PT-BR |
|---|---|
| Prepare context for {{name}} | Preparar contexto de {{name}} |
| Context draft for {{name}} | Rascunho de contexto de {{name}} |
| Reopen draft for {{name}} | Reabrir rascunho de {{name}} |
| Create a new draft for {{name}} | Criar um rascunho de {{name}} |

### FC-04 · P1 (High) — The primary reading hierarchy hides the identity and purpose needed to orient

**Observed:** Hosted Map hides its normal title/purpose/read strip. The current basename is in a breadcrumb disclosure; scope path, purpose and reading detail sit in an info popover. Standard spatial cards omit paths. The object inspector shows a basename and collapses the path under Path before showing target status and tabs.

**Likely effect, not a tested user result:** In an unfamiliar monorepo with repeated names such as src, index.ts or client, the developer can inspect the wrong same-named object or lose confidence about location. The interface gives context-work state higher priority than the answer to Where am I and what is this?

**Why it matters:** Identity is not technical metadata for a developer; it is part of the content. Hiding it is especially costly after jumping from search or external dependencies.

**Smallest change:** Keep a compact visible repository-relative breadcrumb and the inspected object's disambiguating path. Put declared purpose immediately below the object title; place technical IDs and full manifest data in disclosure. On cards, show a path suffix when duplicate names or external objects make the name ambiguous, with full path available by click/focus.

**Tradeoff:** Not every long path needs to be printed at full length. Use enough path segments to uniquely distinguish visible objects, with a consistent expansion affordance.

**Current code:** [explorer-map.css:63-94](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css#L63-L94); [explorer-map.css:200-245](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css#L200-L245); [workspace.tsx:484-526](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L484-L526); [explorer-node-card.tsx:110-114](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L110-L114); [exploration-inspector.tsx:54-84](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L54-L84); [exploration-inspector.tsx:101-124](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L101-L124).

**Fresh images:** [F02 · atlas-v2-map-native-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-map-native-initial-1440-light.png); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png); [F05 · atlas-v2-synthetic-map-list-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-list-1440-light.png); [F14 · atlas-v2-canvas-mobile-selected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-selected-390-light.png).

**Acceptance criteria:**

- Two same-named files in different directories are distinguishable without pointer hover.
- Current location and inspected object path are available simultaneously before opening a menu.
- Opening an external dependency visibly names its location relative to the current scope.
- Purpose, when present, is in the first meaningful reading block; absence is stated without invented explanation.

**Proposed copy:**

| EN | PT-BR |
|---|---|
| Location | Localização |
| About {{name}} | Sobre {{name}} |
| Purpose unavailable in this reading. | Finalidade indisponível nesta leitura. |

### FC-05 · P1 (High) — Following evidence breaks the local reading trail

**Observed:** A fact opens its evidence reference; opening Source clears the fact route field. Close/Escape removes the source and fact state, exposing the object rather than returning to the fact. The source reader initially presents a recorded reference, then offers Read current file. The current text is an entire unanchored preformatted file; full path/revision identities are collapsed. The copy correctly says current contents do not attest the recorded revision.

**Likely effect, not a tested user result:** The developer may lose the claim being checked while opening evidence, need browser Back to recover it, or expect the source action to land on supporting lines at the recorded revision. The truthful provenance note may feel like a dead end if no way to complete that verification is offered.

**Why it matters:** A source-linked statement is only useful if its verification journey preserves the question and makes the strength of the evidence clear.

**Smallest change:** Add an in-panel trail Object → Fact → Source with Back to fact and stable claim summary. Lead the reference with its full path and recorded revision. Name the current-file action explicitly and, when an exact revision or excerpt is unavailable, state that limitation with the next available action. Only add source-line navigation when the actual anchor exists; never fabricate a recorded excerpt.

**Tradeoff:** Reading current files remains useful and should stay available. Do not blur recorded-reference identity and current worktree content to make the flow feel smoother.

**Current code:** [fact-detail.tsx:54-71](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/fact-detail.tsx#L54-L71); [workspace.tsx:348-374](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L348-L374); [source-inspector.tsx:38-79](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx#L38-L79); [source-inspector.tsx:89-115](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx#L89-L115); [atlas-v2.ts:13-14](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-v2.ts#L13-L14).

**Fresh images:** [F06 · atlas-v2-synthetic-first-use-confidence-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-confidence-1440-light.png); [F07 · atlas-v2-synthetic-fact-detail-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-fact-detail-1440-light.png); [F08 · atlas-v2-synthetic-source-code-first-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-inspect-40fd7--at-1440-production-channel-chromium/atlas-v2-synthetic-source-code-first-initial-1440-light.png); [F16 · atlas-v2-source-reference-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-source-reference-1440-light.png).

**Acceptance criteria:**

- From fact evidence, one visible in-panel action returns to the same fact and recorded reading.
- The checked claim remains identifiable while reading its source.
- The UI distinguishes reference at revision X from current file contents without requiring technical identity disclosure.
- Known anchors open at the relevant excerpt; unknown anchors are labeled as unavailable rather than silently showing the full file as proof.

**Proposed copy:**

| EN | PT-BR |
|---|---|
| Back to the statement | Voltar à afirmação |
| Recorded reference · {{revision}} | Referência registrada · {{revision}} |
| Open current file | Abrir arquivo atual |
| Current file contents; they may differ from the recorded reference. | Conteúdo atual do arquivo; ele pode ser diferente da referência registrada. |

### FC-06 · P2 (Medium) — The responsibilities journey changes from an answer into document operations

**Observed:** The object summary presents declared owner and policy, then Read responsibilities. The destination header includes context-target status, preparation of ownership files, and an implementation action. That implementation action always opens the Atlas ownership-screen implementation, not the inspected responsibility object's code. The main document body leads with governing/advisory material, with an ownership overview in a margin.

**Likely effect, not a tested user result:** A newcomer asking Who is responsible and which rules matter can be diverted into file publishing or Atlas's own UI implementation. A generic implementation action can be interpreted as code for the selected scope.

**Why it matters:** Responsibility is a read-first task. The primary information should make the responsible role, scope and applicable rules legible before presenting maintenance operations.

**Smallest change:** Lead with Declared responsibility for {{path}}, source and whether the declaration is direct/inherited when that data exists. Place publishing under a secondary maintenance action. Rename the implementation action to View how Atlas renders this page, or move it to a clearly named UI-implementation area. Keep unknown responsibility explicit and offer the nearest known declaration/source only if actually available.

**Tradeoff:** Advanced ownership operations remain one step away. Do not infer a human maintainer from agent seats or assume a declaration grants write permission.

**Current code:** [exploration-inspector.tsx:125-140](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L125-L140); [read-context.tsx:189-247](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-context.tsx#L189-L247); [ownership-document.tsx:124-199](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx#L124-L199); [workspace-content.tsx:239-243](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L239-L243); [ownership-document.tsx:203-299](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx#L203-L299).

**Fresh images:** [F09 · atlas-v2-synthetic-ownership-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-ownership-1440-light.png).

**Acceptance criteria:**

- A first-time reader can locate declared responsible role and applicable scope before document-generation controls.
- An implementation link unambiguously names whether it opens selected-code implementation or Atlas UI implementation.
- No-owner and inherited-owner states remain distinguishable if the data supports that distinction.
- Returning to Map restores the inspected object and location.

**Proposed copy:**

| EN | PT-BR |
|---|---|
| Responsibility for {{path}} | Responsabilidade por {{path}} |
| Declared responsible role | Responsável declarado |
| View Atlas page implementation | Ver implementação desta página do Atlas |
| Create ownership files… | Criar arquivos de responsabilidade… |

### FC-07 · P2 (Medium) — Fact counts require the user to reconcile different populations

**Observed:** The card displays factCount. The inspector tab says Facts and candidates and displays detail.facts length. Copy explains that cards count non-retired facts while the list also includes candidates and retired records attached to the object or descendants. Items further expose tier, governing/advisory authority, confidence, source and drift/retirement.

**Likely effect, not a tested user result:** A newcomer can read mismatched counts as stale data or interpret candidates and retired statements as equally actionable facts. Explanatory prose is doing work that count labels and default grouping should perform.

**Why it matters:** A fact count is an invitation to a collection. The collection should match that invitation, and its authority should be understandable without learning the data model first.

**Smallest change:** Use the same count population in card and default list. Group accepted/current statements, candidates and retired items visibly with explicit totals; keep Show all as an action. Use plain authority labels first and retain T0/T1/T2 as secondary details.

**Tradeoff:** Do not hide uncertainty or discard historical material. Progressive grouping should make those states easier to inspect, not erase them.

**Current code:** [explorer-node-card.tsx:121-127](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L121-L127); [exploration-inspector.tsx:86-99](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L86-L99); [exploration-inspector.tsx:143-161](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L143-L161); [atlas-exploration-v2.ts:17-19](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts#L17-L19); [read-context.tsx:252-289](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-context.tsx#L252-L289).

**Fresh images:** [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png); [F05 · atlas-v2-synthetic-map-list-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-list-1440-light.png); [F06 · atlas-v2-synthetic-first-use-confidence-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-confidence-1440-light.png).

**Acceptance criteria:**

- A card's fact count equals the default collection shown when opened, or the button explicitly states the broader population.
- Candidates and retired items have separate visible grouping/totals.
- A reader can distinguish a governing rule, advisory statement and candidate without decoding T-levels.
- The displayed collection's scope (this object / descendants included) is visible at its heading.

**Proposed copy:**

| EN | PT-BR |
|---|---|
| Statements about this object | Afirmações sobre este objeto |
| Current statements ({{n}}) | Afirmações atuais ({{n}}) |
| Candidates ({{n}}) | Candidatos ({{n}}) |
| Retired statements ({{n}}) | Afirmações retiradas ({{n}}) |
| Includes nested files | Inclui arquivos internos |

### FC-08 · P2 (Medium) — Impact leads to a generic query setup instead of preserving the user's question

**Observed:** The short Impact action routes to Queries with the object as queryScope and mode=dependents. No query is executed by that action; a separate generic Run submission is required. The composer exposes mode/scope/depth; the idle state is general. Results correctly preserve scope/coverage and can expose dependency witness paths.

**Likely effect, not a tested user result:** The developer may not understand whether Impact has already calculated anything, which direction is being followed, or how the Map's dependencies relate to dependent results. The meaningful object-level task turns into a mode-selection exercise.

**Why it matters:** Impact is the decision point before changing code. The journey should keep the actual question in view: which known code uses this object and through which path?

**Smallest change:** Keep explicit execution if desired, but open with Impact of {{path}} and a one-sentence direction explanation. Name the next action Find code that uses {{name}} or Calculate known impact. Present current analysis separately from any retained previous result. Keep depth/technical mode under options.

**Tradeoff:** An automatic read may be safe, but this study does not require changing execution semantics. Clear heading, named action and result boundary can solve the first-contact ambiguity with less change.

**Current code:** [exploration-inspector.tsx:171-185](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L171-L185); [workspace-content.tsx:433-435](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L433-L435); [workspace.tsx:392-401](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L392-L401); [read-answer.tsx:108-164](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-answer.tsx#L108-L164); [read-answer.tsx:259-287](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-answer.tsx#L259-L287); [read-answer.tsx:315-425](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-answer.tsx#L315-L425).

**Fresh images:** [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png); [F11 · atlas-v2-synthetic-query-composer-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-query-composer-1440-light.png); [F12 · atlas-v2-synthetic-query-result-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-query-result-1440-light.png).

**Remaining evidence gap:** The viewed query composer/result screenshots are facts mode. The exact Impact→dependents transition and run gating are established by current code, not by a direct-Impact screenshot. Keep the first-contact comprehension conclusion provisional.

**Acceptance criteria:**

- Before execution, the page identifies the origin and says no new result has been calculated yet.
- Direction is understandable in plain language and matches dependency witness paths.
- Any previous result has a clear separate identity and cannot be mistaken for the pending object's analysis.
- Partial/unknown coverage stays adjacent to the resulting impact conclusion.

**Proposed copy:**

| EN | PT-BR |
|---|---|
| Impact of {{name}} | Impacto de {{name}} |
| Find code that uses this object | Encontrar código que usa este objeto |
| Calculate known impact | Calcular impacto conhecido |
| Results for {{name}} | Resultados de {{name}} |

### FC-09 · P2 (Medium) — Honest missing-data states do not consistently offer the next useful move

**Observed:** Missing purpose is expressed as no declaration returned; its source-investigation button appears only when there is a matching code source. Spatial cards omit the missing-purpose marker. Missing owner and policy produce status text plus a permission note. No-match search offers a wording hint only.

**Likely effect, not a tested user result:** The newcomer cannot tell whether to explore further, broaden scope, read another source, retry a read or abandon the task. Unknown data may feel like an unfinished product even where the underlying system is correctly refusing to invent knowledge.

**Why it matters:** An unfamiliar repository often has incomplete metadata. Recovery from incomplete knowledge is a normal primary path, not an exceptional edge case.

**Smallest change:** Give each missing state one contextually valid next action: explore contents, open known source, search the repository, or retry the read. Name exactly what is missing and what the next action can reveal. Do not offer a source/owner action without backing data.

**Tradeoff:** Avoid adding a list of generic help links to every card. The action should be generated from actual available capabilities and data.

**Current code:** [exploration-inspector.tsx:104-115](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L104-L115); [read-context.tsx:194-247](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-context.tsx#L194-L247); [explorer.tsx:276-284](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L276-L284); [explorer-node-card.tsx:94-108](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L94-L108).

**Fresh images:** [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png); [F15 · atlas-v2-canvas-mobile-inspected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-inspected-390-light.png); [S01 · atlas-ux-study-03-search-no-match-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-03-search-no-match-1024.png); [S02 · atlas-ux-study-03-search-no-match-390.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-855d7-s-at-390-production-channel-chromium/atlas-ux-study-03-search-no-match-390.png).

**Acceptance criteria:**

- Missing purpose, missing owner, absent source, zero matches and read failure are visibly distinct states.
- Every recoverable state offers a task-specific next action in the same region.
- A retry does not appear for a genuine empty result; a no-match does not mask a failed read.
- No recovery copy suggests that absent ownership or facts mean the code has no responsibility or no constraints.

**Proposed copy:**

| EN | PT-BR |
|---|---|
| Purpose unavailable in this reading. Explore its contents. | Finalidade indisponível nesta leitura. Explore o conteúdo. |
| No declared owner was returned. | Esta leitura não retornou um responsável declarado. |
| No matches in this folder. | Nenhum resultado nesta pasta. |
| This reading could not be loaded. Try again. | Não foi possível carregar esta leitura. Tente novamente. |

### FC-10 · P2 (Medium) — Map counts and relationship language ask the newcomer to learn projection internals

**Observed:** Map lines show dependencies, while Relationships includes containment plus dependencies. Footer numbers count consumer/dependency objects; the relationship control counts relationships. Grouped internal links, omitted links and coverage limitations sit in the legend disclosure. The relation inspector preserves original direction and links.

**Likely effect, not a tested user result:** A graph with few or no visible lines and a nonzero Relationships count can look broken; a number of dependencies may be read as an edge count. The developer needs to translate Consumers, Dependencies, containment and projection into concrete use relationships.

**Why it matters:** The first map should make direction and known coverage legible before showing the internals of aggregation.

**Smallest change:** Name the two directional questions Uses and Used by at the object level. Label relationship counts with their population, and separate contains links from dependency links in the relation collection. Show a compact visible legend A uses B plus known-coverage state; disclose projection mechanics only when relevant.

**Tradeoff:** Do not redraw containment as code dependencies or promise that a partial index is a complete architecture graph. Preserve native-link inspection as evidence.

**Current code:** [explorer.tsx:523-533](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L523-L533); [explorer.tsx:738-802](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L738-L802); [exploration.ts:47-102](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration.ts#L47-L102); [atlas-exploration-v2.ts:10-19](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts#L10-L19); [exploration-relations.tsx:1-340](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-relations.tsx#L1-L340).

**Fresh images:** [F02 · atlas-v2-map-native-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-map-native-initial-1440-light.png); [F13 · atlas-v2-map-refinement-after-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-map-ref-7ca40-relation-production-channel-chromium/atlas-v2-map-refinement-after-selection-1440-light.png).

**Acceptance criteria:**

- Visible count labels make clear whether they count objects, dependency links or all relationships.
- A no-line graph with known containment relationships has a truthful explanation.
- A selected dependency states origin uses destination in language aligned with the arrow.
- Known partial/unknown coverage remains visible without opening advanced metadata.

**Proposed copy:**

| EN | PT-BR |
|---|---|
| Uses {{n}} objects | Usa {{n}} objetos |
| Used by {{n}} objects | Usado por {{n}} objetos |
| Dependency links | Vínculos de dependência |
| Contains | Contém |
| Arrows point from code to what it uses. | As setas apontam do código para o que ele usa. |

## Eight simulated task walkthroughs

Each step separates the expected question/action, the observed UI/implementation, its supported result, and uncertainty. Images show states; source establishes transitions where no continuous trace was reviewed. These are not transcripts of real people.

### T1 — Enter an unfamiliar repository and form a first mental model

**Hypothetical task:** You have joined this repository. Find its main areas and explain where you would start learning the code.

**Start:** Atlas Home, no prior investigation or context draft. **Success criterion:** Can name current repository, current location, two major areas and a reason to enter one, without preparing work.

#### T1.1

- **Expected question:** What can Atlas help me do here?
- **Expected action:** Read Home and choose the system-structure intent.
- **Observed UI / current implementation:** Home has four task-oriented destinations; the Understand destination routes to Map. Search can target code or the knowledge library based on loaded data, with a corpus-specific hint.
- **Supported result:** A legitimate entry to Map exists and is framed as understanding units/dependencies/roles.
- **Uncertainty:** The Home capture is an explicit fixture entry, not evidence that all launch paths default to Home; no human comprehension was measured.
- **Evidence:** [home-workspace.tsx:14-19](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/home-workspace.tsx#L14-L19); [home-workspace.tsx:53-61](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/home-workspace.tsx#L53-L61); [home-workspace.tsx:74-96](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/home-workspace.tsx#L74-L96); [home-workspace.tsx:116-135](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/home-workspace.tsx#L116-L135); [F01 · atlas-v2-synthetic-first-use-entry-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-entry-1440-light.png).

#### T1.2

- **Expected question:** What repository and level am I looking at?
- **Expected action:** Scan the Map header and its main content.
- **Observed UI / current implementation:** Hosted Map shows current scope basename in a dropdown. The larger heading/read strip is suppressed; project row is hidden. Full path and scope description require opening scope information.
- **Supported result:** A compact canvas is available; identity is discoverable through disclosures.
- **Uncertainty:** Capture confirms abbreviated location and hidden path. Same-basename disambiguation still needs a dedicated fixture/task.
- **Evidence:** [explorer-map.css:63-94](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css#L63-L94); [explorer-map.css:200-245](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css#L200-L245); [workspace.tsx:484-526](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L484-L526); [explorer-node-card.tsx:110-114](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L110-L114); [F02 · atlas-v2-map-native-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-map-native-initial-1440-light.png).

#### T1.3

- **Expected question:** What does this area do?
- **Expected action:** Read a promising card's purpose, then select it.
- **Observed UI / current implementation:** Standard cards render purpose when declared, omit the missing-purpose message for spatial cards, and keep paths hidden except in Details.
- **Supported result:** A known purpose can guide entry; an unknown purpose gives no explicit explanation on the card.
- **Uncertainty:** Native and synthetic captures show both declared and unavailable purposes. Actual repository metadata coverage can vary.
- **Evidence:** [exploration-inspector.tsx:104-115](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L104-L115); [read-context.tsx:194-247](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-context.tsx#L194-L247); [explorer.tsx:276-284](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L276-L284); [explorer-node-card.tsx:94-108](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L94-L108); [explorer.tsx:143-158](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L143-L158); [F02 · atlas-v2-map-native-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-map-native-initial-1440-light.png); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png).

#### T1.4

- **Expected question:** Do I open this area or inspect its description?
- **Expected action:** Use the main card, then inspect or enter.
- **Observed UI / current implementation:** The main click selects; eye/I reads; arrow/double-click/Enter enters a non-file. Selection clears an existing inspector.
- **Supported result:** The interface supports both exploration and reading but requires distinguishing three actions.
- **Uncertainty:** Selection-only and inspected states are captured. The learning cost of three actions is a design hypothesis, not a measured error rate.
- **Evidence:** [explorer.tsx:143-158](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L143-L158); [explorer-node-card.tsx:55-85](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L55-L85); [explorer-node-card.tsx:143-167](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L143-L167); [explorer.tsx:288-296](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L288-L296); [explorer.tsx:220-232](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L220-L232); [F13 · atlas-v2-map-refinement-after-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-map-ref-7ca40-relation-production-channel-chromium/atlas-v2-map-refinement-after-selection-1440-light.png); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png).

#### T1.5

- **Expected question:** Where did I come from?
- **Expected action:** Enter a nested area, then identify and return to its parent.
- **Observed UI / current implementation:** The hosted breadcrumb is a dropdown and the up action is separate. Entering scope updates route state; normal full breadcrumbs are hidden in hosted Map.
- **Supported result:** Parent navigation is implemented; visible location is abbreviated.
- **Uncertainty:** List's full breadcrumb is visible; a Map deep-breadcrumb-menu interaction was not personally replayed. Exact navigation contract is code evidence.
- **Evidence:** [explorer-map.css:63-94](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css#L63-L94); [explorer-map.css:200-245](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css#L200-L245); [workspace.tsx:484-526](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L484-L526); [explorer-node-card.tsx:110-114](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L110-L114); [exploration-inspector.tsx:54-84](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L54-L84); [exploration-inspector.tsx:101-124](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L101-L124); [state.ts:50-59](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L50-L59); [state.ts:122-144](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L122-L144); [F05 · atlas-v2-synthetic-map-list-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-list-1440-light.png).

### T2 — Find code from a feature description, then recover from no results

**Hypothetical task:** A teammate mentions token refresh. You do not know the path. Find the relevant object and broaden the search if the current area has no match.

**Start:** A nested Map scope. **Success criterion:** Understands the search corpus/boundary, finds a known fixture object or correctly identifies why it is not found, and broadens without retyping.

#### T2.1

- **Expected question:** Does Search look through code text, documentation or file names?
- **Expected action:** Inspect the empty search field before typing.
- **Observed UI / current implementation:** The visible placeholder is only Search/Buscar; accessible label specifies inside this scope. Name/path/declared-purpose semantics are stated in the result heading after typing.
- **Supported result:** The query is interpreted as literal AND-matching words across name/path/purpose.
- **Uncertainty:** Capture confirms generic pre-query Search and post-query lexical/scope explanation. Semantic-search expectations are a simulated-persona hypothesis.
- **Evidence:** [explorer.tsx:467-485](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L467-L485); [exploration.ts:109-136](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration.ts#L109-L136); [explorer.tsx:250-284](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L250-L284); [atlas-exploration-v2.ts:65-68](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts#L65-L68); [atlas-exploration-v2.ts:139-143](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts#L139-L143); [F02 · atlas-v2-map-native-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-map-native-initial-1440-light.png); [S01 · atlas-ux-study-03-search-no-match-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-03-search-no-match-1024.png).

#### T2.2

- **Expected question:** Am I searching the whole repository?
- **Expected action:** Search from the nested scope.
- **Observed UI / current implementation:** The implementation excludes the current scope itself and any node outside it. It searches descendant catalog nodes, not merely visible cards.
- **Supported result:** A correct scoped subset is returned, sorted by text match score.
- **Uncertainty:** No-match screenshots confirm displayed scope; outside-scope exclusion is code evidence, not a measured search result in the image.
- **Evidence:** [explorer.tsx:467-485](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L467-L485); [exploration.ts:109-136](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration.ts#L109-L136); [explorer.tsx:250-284](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L250-L284); [S01 · atlas-ux-study-03-search-no-match-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-03-search-no-match-1024.png); [S02 · atlas-ux-study-03-search-no-match-390.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-855d7-s-at-390-production-channel-chromium/atlas-ux-study-03-search-no-match-390.png).

#### T2.3

- **Expected question:** Why are there no results?
- **Expected action:** Read the no-match state and look for a broader search.
- **Observed UI / current implementation:** The empty state says no visible objects match the filter and suggests purpose/name/path wording. It does not expose a repository-wide retry.
- **Supported result:** The user must infer a new wording or manually navigate to root.
- **Uncertainty:** Fresh1024/390 no-match images confirm no broaden-search CTA; user recovery performance is unmeasured.
- **Evidence:** [explorer.tsx:467-485](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L467-L485); [exploration.ts:109-136](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration.ts#L109-L136); [explorer.tsx:250-284](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L250-L284); [atlas-exploration-v2.ts:65-68](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts#L65-L68); [atlas-exploration-v2.ts:139-143](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts#L139-L143); [S01 · atlas-ux-study-03-search-no-match-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-03-search-no-match-1024.png); [S02 · atlas-ux-study-03-search-no-match-390.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-855d7-s-at-390-production-channel-chromium/atlas-ux-study-03-search-no-match-390.png).

#### T2.4

- **Expected question:** How can I search everywhere without starting over?
- **Expected action:** Navigate to repository root and repeat/broaden the search.
- **Observed UI / current implementation:** Search state is route-owned and scope transitions preserve context keys; broadening is not a labeled local action in the no-match state.
- **Supported result:** Repository scope allows all descendant nodes, but the recovery path is indirect.
- **Uncertainty:** Manual broaden/repeat is a simulated next move. The no-match image proves the local CTA is absent; no root-search success is claimed.
- **Evidence:** [explorer.tsx:467-485](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L467-L485); [exploration.ts:109-136](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration.ts#L109-L136); [explorer.tsx:250-284](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L250-L284); [atlas-exploration-v2.ts:65-68](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts#L65-L68); [atlas-exploration-v2.ts:139-143](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts#L139-L143); [state.ts:50-59](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L50-L59); [state.ts:122-144](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L122-L144); [S01 · atlas-ux-study-03-search-no-match-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-03-search-no-match-1024.png).

#### T2.5

- **Expected question:** Is this the file I meant?
- **Expected action:** Open a result and inspect its path and purpose.
- **Observed UI / current implementation:** Search results use detail cards and clicking opens the object inspector. The result path is available on detail cards; inspector path is collapsed.
- **Supported result:** The result can be inspected, but the action differs from the same main card in Map.
- **Uncertainty:** Fresh Map/List inspector identities are shown. No successful feature-level query or duplicate-name search task was observed.
- **Evidence:** [explorer.tsx:288-296](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L288-L296); [explorer-node-card.tsx:110-114](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L110-L114); [exploration-inspector.tsx:54-84](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L54-L84); [exploration-inspector.tsx:101-124](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L101-L124); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png); [F05 · atlas-v2-synthetic-map-list-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-list-1440-light.png).

### T3 — Understand a selected file and move from the map to its contents

**Hypothetical task:** Explain the role of a file or area you found, identify its path, and read enough source to confirm what it does.

**Start:** Map containing the target object. **Success criterion:** Can distinguish select/read/enter, identify the exact path and explain whether purpose is declared or inferred from current source.

#### T3.1

- **Expected question:** Will clicking this card tell me what it is?
- **Expected action:** Click its main surface once.
- **Observed UI / current implementation:** Spatial card press selects and highlights dependencies but does not open the object inspector; an already open inspector is cleared.
- **Supported result:** Selection is a valid graph-exploration operation.
- **Uncertainty:** Fresh after-selection image confirms emphasized card/edges without object summary. It does not prove confusion.
- **Evidence:** [explorer.tsx:143-158](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L143-L158); [explorer-node-card.tsx:55-85](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L55-L85); [explorer-node-card.tsx:143-167](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L143-L167); [F13 · atlas-v2-map-refinement-after-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-map-ref-7ca40-relation-production-channel-chromium/atlas-v2-map-refinement-after-selection-1440-light.png).

#### T3.2

- **Expected question:** Where are the details?
- **Expected action:** Find the eye action or keyboard hint and open the inspector.
- **Observed UI / current implementation:** The eye button has title/aria-label; canvas keyboard description includes I. Main-card Enter drills non-files. Details show title/path disclosure and context-target status before content.
- **Supported result:** The inspector supplies purpose, ownership, relationships, facts and sources.
- **Uncertainty:** Fresh desktop/narrow inspected views confirm secondary-action destination. Human discoverability of the eye/I control remains untested.
- **Evidence:** [explorer.tsx:143-158](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L143-L158); [explorer-node-card.tsx:55-85](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L55-L85); [explorer-node-card.tsx:143-167](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L143-L167); [explorer.tsx:288-296](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L288-L296); [explorer.tsx:220-232](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L220-L232); [exploration-inspector.tsx:54-84](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L54-L84); [exploration-inspector.tsx:101-124](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L101-L124); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png); [F15 · atlas-v2-canvas-mobile-inspected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-inspected-390-light.png).

#### T3.3

- **Expected question:** What is this exact object?
- **Expected action:** Read title, path and purpose.
- **Observed UI / current implementation:** Path is an optional disclosure; purpose is the first summary section below inspector heading/tabs. A known purpose includes a source link; missing purpose offers source investigation when codeSource exists.
- **Supported result:** The reader can distinguish recorded purpose from absence, but identity requires another action.
- **Uncertainty:** Fresh inspector contains purpose/owner; selected unavailable-purpose text is visible. Full path remains collapsed.
- **Evidence:** [exploration-inspector.tsx:54-84](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L54-L84); [exploration-inspector.tsx:101-124](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L101-L124); [exploration-inspector.tsx:104-115](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L104-L115); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png); [F05 · atlas-v2-synthetic-map-list-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-list-1440-light.png).

#### T3.4

- **Expected question:** Can I get to the code supporting this?
- **Expected action:** Choose purpose/source or Sources tab, then read current file.
- **Observed UI / current implementation:** The source reader opens a recorded-reference view, with separate Read current file action and a note about revision mismatch.
- **Supported result:** Current code can be read while keeping recorded reference identities available.
- **Uncertainty:** Fresh reference and current-file images confirm the two reading states. Current-file screenshot is synthetic worktree content, not historical proof.
- **Evidence:** [source-inspector.tsx:38-79](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx#L38-L79); [source-inspector.tsx:89-115](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx#L89-L115); [atlas-v2.ts:13-14](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-v2.ts#L13-L14); [F16 · atlas-v2-source-reference-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-source-reference-1440-light.png); [F08 · atlas-v2-synthetic-source-code-first-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-inspect-40fd7--at-1440-production-channel-chromium/atlas-v2-synthetic-source-code-first-initial-1440-light.png).

#### T3.5

- **Expected question:** Can I return to where I was?
- **Expected action:** Close source, return to object, switch Map/List if useful.
- **Observed UI / current implementation:** The panel closes to object selection; source reading is reset when the source changes. List and Map retain different main-click inspection behavior.
- **Supported result:** The object can be revisited; presentation change may alter the learned action.
- **Uncertainty:** Exact close/return mechanics are source evidence. A continuous source-close-to-object recording was not personally reviewed.
- **Evidence:** [workspace.tsx:348-374](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L348-L374); [explorer.tsx:143-158](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L143-L158); [explorer-node-card.tsx:55-85](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L55-L85); [explorer-node-card.tsx:143-167](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L143-L167); [explorer.tsx:288-296](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L288-L296); [explorer.tsx:220-232](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L220-L232); [F05 · atlas-v2-synthetic-map-list-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-list-1440-light.png); [F08 · atlas-v2-synthetic-source-code-first-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-inspect-40fd7--at-1440-production-channel-chromium/atlas-v2-synthetic-source-code-first-initial-1440-light.png).

### T4 — Verify a factual statement through its evidence

**Hypothetical task:** Choose a statement attached to the code. Decide what supports it, whether it is current, and return to the statement after checking its source.

**Start:** Object inspector with facts. **Success criterion:** Keeps claim, object, source and recorded revision identifiable; can return locally; does not mistake current source for historical proof.

#### T4.1

- **Expected question:** How many relevant statements are there and which are current?
- **Expected action:** Compare card count with inspector Facts and candidates tab.
- **Observed UI / current implementation:** Card count and full attached-record count have different populations; explanatory copy includes candidates, retired records and descendants.
- **Supported result:** All data is available, but count semantics require reading the note.
- **Uncertainty:** Fresh captured node shows4 facts and tab5 facts/candidates. This proves different displayed populations, not a calculation defect.
- **Evidence:** [explorer-node-card.tsx:121-127](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L121-L127); [exploration-inspector.tsx:86-99](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L86-L99); [exploration-inspector.tsx:143-161](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L143-L161); [atlas-exploration-v2.ts:17-19](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts#L17-L19); [read-context.tsx:252-289](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-context.tsx#L252-L289); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png); [F05 · atlas-v2-synthetic-map-list-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-list-1440-light.png).

#### T4.2

- **Expected question:** Is this a rule, guidance, candidate or outdated statement?
- **Expected action:** Open a fact and inspect authority/freshness/evidence.
- **Observed UI / current implementation:** Fact detail presents claim, recorded-content note, confidence, help, anchor and evidence; retired/drift notices are conditional.
- **Supported result:** The implementation supports a nuanced confidence read.
- **Uncertainty:** Fresh fact view confirms authority/freshness/proof distinctions. No participant interpretation was tested.
- **Evidence:** [read-context.tsx:252-289](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-context.tsx#L252-L289); [fact-detail.tsx:54-71](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/fact-detail.tsx#L54-L71); [F06 · atlas-v2-synthetic-first-use-confidence-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-confidence-1440-light.png); [F07 · atlas-v2-synthetic-fact-detail-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-fact-detail-1440-light.png).

#### T4.3

- **Expected question:** What exactly backs this claim?
- **Expected action:** Open the evidence source.
- **Observed UI / current implementation:** The source payload uses fact key/file/derivedAt/manifest; opening source clears the selected fact field.
- **Supported result:** The reference identity is preserved, but the parent fact is no longer the active panel.
- **Uncertainty:** Source reference image confirms no local trail; current code establishes fact field removal. A continuous click trace was not reviewed here.
- **Evidence:** [fact-detail.tsx:54-71](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/fact-detail.tsx#L54-L71); [workspace.tsx:348-374](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L348-L374); [source-inspector.tsx:38-79](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx#L38-L79); [F16 · atlas-v2-source-reference-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-source-reference-1440-light.png).

#### T4.4

- **Expected question:** Am I seeing evidence from then or code from now?
- **Expected action:** Read the reference and open current file.
- **Observed UI / current implementation:** Reference revision is shown; current content is a separate explicit action and is labeled as not attesting the recorded revision. The content is whole-file preformatted text.
- **Supported result:** The provenance distinction is honest; exact historical verification may remain unavailable.
- **Uncertainty:** Both source states were viewed. The absent exact-revision/excerpt action is scoped to this component, not a claim about all repository tools.
- **Evidence:** [source-inspector.tsx:38-79](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx#L38-L79); [source-inspector.tsx:89-115](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx#L89-L115); [atlas-v2.ts:13-14](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/i18n/orchestra-chapters/atlas-v2.ts#L13-L14); [F16 · atlas-v2-source-reference-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-source-reference-1440-light.png); [F08 · atlas-v2-synthetic-source-code-first-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-inspect-40fd7--at-1440-production-channel-chromium/atlas-v2-synthetic-source-code-first-initial-1440-light.png).

#### T4.5

- **Expected question:** How do I return to the claim I was evaluating?
- **Expected action:** Use Close/Escape and compare with browser Back.
- **Observed UI / current implementation:** Close clears source/fact state and re-exposes object selection; the previous fact can be restored through route history rather than a local Back to fact action.
- **Supported result:** The local reading trail is not represented as a parent/child stack.
- **Uncertainty:** No in-panel Back to fact is visible; close behavior is code evidence. Browser Back recovery is not equivalent to a local reading trail.
- **Evidence:** [workspace.tsx:348-374](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L348-L374); [F07 · atlas-v2-synthetic-fact-detail-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-fact-detail-1440-light.png); [F16 · atlas-v2-source-reference-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-source-reference-1440-light.png).

### T5 — Find responsibility and applicable rules without entering a publishing task

**Hypothetical task:** Before modifying this area, find the declared responsible role and the rules that apply to the exact path.

**Start:** Object inspector. **Success criterion:** Can name declared responsibility/source/scope or truthfully state unavailable, locate applicable rules and return to the same code.

#### T5.1

- **Expected question:** Who is responsible here?
- **Expected action:** Read the ownership summary.
- **Observed UI / current implementation:** OwnerRead renders declared names, optional source links, policy and explicit missing states. It also warns that declared ownership is not write permission.
- **Supported result:** Responsibility can be answered when declared.
- **Uncertainty:** Fresh role is atlas-ui-reviewer, a synthetic declaration. Do not infer a human maintainer.
- **Evidence:** [exploration-inspector.tsx:125-140](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L125-L140); [read-context.tsx:189-247](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-context.tsx#L189-L247); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png).

#### T5.2

- **Expected question:** Where can I understand the responsibilities and rules?
- **Expected action:** Choose Read responsibilities.
- **Observed UI / current implementation:** The destination is a responsibility document with scope title, context-target comparison, a scope picker, file preparation and implementation controls.
- **Supported result:** The deeper responsibility material is available.
- **Uncertainty:** Fresh desktop ownership screenshot confirms file-preparation CTA prominence and role in right margin.
- **Evidence:** [ownership-document.tsx:124-199](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx#L124-L199); [workspace-content.tsx:239-243](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L239-L243); [ownership-document.tsx:203-299](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx#L203-L299); [F09 · atlas-v2-synthetic-ownership-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-ownership-1440-light.png).

#### T5.3

- **Expected question:** Does View implementation open the code I am reading about?
- **Expected action:** Inspect the implementation link's wording before following it.
- **Observed UI / current implementation:** The handler targets the Atlas ownership UI screen, not the selected scope implementation.
- **Supported result:** The action can explain Atlas's own page implementation.
- **Uncertainty:** Fresh label is Código desta seção. Fixed Atlas UI destination is established by code; misunderstanding is a hypothesis.
- **Evidence:** [ownership-document.tsx:124-199](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx#L124-L199); [workspace-content.tsx:239-243](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L239-L243); [F09 · atlas-v2-synthetic-ownership-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-ownership-1440-light.png).

#### T5.4

- **Expected question:** Which statements are governing and what do they apply to?
- **Expected action:** Read rules/advisory sections and their source links.
- **Observed UI / current implementation:** The body groups invariants, gotchas and advisory material with tiers and source links; an overview occupies a separate margin.
- **Supported result:** Rules and supporting sources can be inspected.
- **Uncertainty:** First document sections and source links are visible. Full lower-page material and inheritance interpretation were not visually audited.
- **Evidence:** [ownership-document.tsx:203-299](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx#L203-L299); [F09 · atlas-v2-synthetic-ownership-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-ownership-1440-light.png).

#### T5.5

- **Expected question:** What do I do if no owner was declared?
- **Expected action:** Look for a next valid discovery step, then return.
- **Observed UI / current implementation:** Missing ownership is explicit, but the summary itself gives no nearest-known-declaration recovery. Back returns to an investigation Map route.
- **Supported result:** No owner is fabricated; the task may end with an honest unknown.
- **Uncertainty:** No-owner scenario was not captured in viewed scenes. Missing-owner branch is code evidence and remains a recovery hypothesis.
- **Evidence:** [exploration-inspector.tsx:125-140](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L125-L140); [read-context.tsx:189-247](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-context.tsx#L189-L247); [read-context.tsx:194-247](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-context.tsx#L194-L247); [F09 · atlas-v2-synthetic-ownership-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-ownership-1440-light.png).

### T6 — Understand the known impact before editing a file

**Hypothetical task:** If this file changes, find which known code uses it and inspect one dependency path.

**Start:** Object inspector for a specific file. **Success criterion:** Identifies origin, direction, executed result and its coverage; can trace at least one real known path without equating partial coverage with safety.

#### T6.1

- **Expected question:** Does Impact show what this object uses or what uses it?
- **Expected action:** Read the object-level Impact action and choose it.
- **Observed UI / current implementation:** The visible action says Impact; it routes to Queries/dependents with the selected object as queryScope.
- **Supported result:** The desired mode is prefilled.
- **Uncertainty:** Inspector Impact button is visible; current code establishes dependents mode. Direct post-Impact screenshot was not reviewed.
- **Evidence:** [exploration-inspector.tsx:171-185](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L171-L185); [workspace-content.tsx:433-435](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace-content.tsx#L433-L435); [workspace.tsx:392-401](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L392-L401); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png).

#### T6.2

- **Expected question:** Has anything been analyzed yet?
- **Expected action:** Inspect the destination and identify the next action.
- **Observed UI / current implementation:** No run is triggered by navigation. The composer displays mode, scope, a Run action and depth for dependents; idle copy is generic.
- **Supported result:** The user must explicitly run the read.
- **Uncertainty:** Viewed generic composer is facts mode. Dependents form behavior is exact code evidence; do not report it as a direct screenshot observation.
- **Evidence:** [read-answer.tsx:108-164](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-answer.tsx#L108-L164); [read-answer.tsx:259-287](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-answer.tsx#L259-L287); [F11 · atlas-v2-synthetic-query-composer-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-query-composer-1440-light.png).

#### T6.3

- **Expected question:** Which scope and how far will the analysis go?
- **Expected action:** Confirm origin and depth, then run.
- **Observed UI / current implementation:** Scope is a select; depth can be all or 1/2/3/5. Run is gated by available mode/scope and valid depth.
- **Supported result:** A controlled deterministic read is available.
- **Uncertainty:** Depth/run mechanics are exact code evidence. No dependents execution was performed by this subagent.
- **Evidence:** [read-answer.tsx:108-164](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-answer.tsx#L108-L164); [read-answer.tsx:259-287](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-answer.tsx#L259-L287); [F11 · atlas-v2-synthetic-query-composer-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-query-composer-1440-light.png).

#### T6.4

- **Expected question:** Can I trust this as complete impact?
- **Expected action:** Read the result header, coverage and object list.
- **Observed UI / current implementation:** Result scope and ReadContext are retained. Partial/unknown coverage gets a visible known-results note. Dependents results show related objects.
- **Supported result:** The result is scoped and coverage-aware.
- **Uncertainty:** Viewed facts result confirms scope/coverage treatment generally. Dependents result itself remains unviewed.
- **Evidence:** [read-answer.tsx:315-425](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-answer.tsx#L315-L425); [F12 · atlas-v2-synthetic-query-result-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-query-result-1440-light.png).

#### T6.5

- **Expected question:** Why is this object affected, and can I return to the origin?
- **Expected action:** Expand a dependency path and inspect one result object.
- **Observed UI / current implementation:** Witness paths are available as a disclosure. Result cards select objects in Map, while impact origin stays route state.
- **Supported result:** Known causality can be inspected and exploration continues.
- **Uncertainty:** Witness path code is present. No specific impact path or causal conclusion is claimed from the facts result image.
- **Evidence:** [read-answer.tsx:315-425](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-answer.tsx#L315-L425); [state.ts:50-59](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L50-L59); [F12 · atlas-v2-synthetic-query-result-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-query-result-1440-light.png).

### T7 — Prepare useful context for the object just investigated

**Hypothetical task:** Create a reviewable context draft for the object you selected, choose the receiving agent, and verify what will happen before any delivery.

**Start:** Object inspector; global scope may differ from inspected object; no actual execution is authorized by this study. **Success criterion:** Draft target, source reading and recipient match the intended object; preview is distinct from delivery; no work is sent during this audit.

#### T7.1

- **Expected question:** Will Prepare context use the file I am inspecting?
- **Expected action:** Compare inspected object and header target before acting.
- **Observed UI / current implementation:** Selection does not retarget context. Inspector says whether the object is target and offers a separate Use as context target action.
- **Supported result:** The safe state distinction exists, but must be consciously understood.
- **Uncertainty:** Fresh390 shows selected atlas-route.ts while top target is atlas.tsx with its label hidden. This is real UI state, not proof of a mistaken handoff.
- **Evidence:** [workspace.tsx:660-680](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L660-L680); [exploration-inspector.tsx:63-74](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L63-L74); [state.ts:50-59](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L50-L59); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png); [F14 · atlas-v2-canvas-mobile-selected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-selected-390-light.png).

#### T7.2

- **Expected question:** How do I choose this file without losing my place?
- **Expected action:** Use the target action in the inspector.
- **Observed UI / current implementation:** It sets target=id and refocuses heading. Target name appears separately in the header.
- **Supported result:** The chosen target becomes explicit.
- **Uncertainty:** Fresh target state confirms explicit object target status; subsequent state rules belong to navigation study.
- **Evidence:** [exploration-inspector.tsx:63-74](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L63-L74); [state.ts:50-59](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L50-L59); [state.ts:122-144](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L122-L144); [F04 · atlas-v2-synthetic-first-use-target-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-target-1440-light.png).

#### T7.3

- **Expected question:** Am I just making a draft, or starting an agent?
- **Expected action:** Open Prepare context and inspect initial preparation state.
- **Observed UI / current implementation:** Preparation shows Review target, scope path, context description, stages and receiving-agent select before preview.
- **Supported result:** A reversible review stage precedes execution.
- **Uncertainty:** Viewed preview comes from a synthetic proposal journey, so initial Map preparation is code evidence. No real execution took place.
- **Evidence:** [workspace.tsx:660-680](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L660-L680); [host-preparation.tsx:417-527](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/host-preparation.tsx#L417-L527); [F10 · atlas-v2-synthetic-context-preview-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-context-preview-1440-light.png).

#### T7.4

- **Expected question:** What will the agent receive, from which reading?
- **Expected action:** Choose recipient and prepare preview; inspect prompt and limitations.
- **Observed UI / current implementation:** Host preparation has retained preview, recipient, limitations, distinct execution intent and delivery controls.
- **Supported result:** A concrete preview can be reviewed before handoff.
- **Uncertainty:** Preview target/recipient/stages and collapsed context are visible. Actual source content/limitations depend on fixture; no delivery was executed.
- **Evidence:** [host-preparation.tsx:417-527](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/host-preparation.tsx#L417-L527); [F10 · atlas-v2-synthetic-context-preview-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-context-preview-1440-light.png).

#### T7.5

- **Expected question:** What happens if I inspect B while draft A exists?
- **Expected action:** Close preparation, browse another object and reopen the retained draft.
- **Observed UI / current implementation:** Prepare context preserves prepared target; global target may be updated independently. Reopen label is based on existence of prepare.
- **Supported result:** Draft persistence protects prior work but creates a visible identity obligation.
- **Uncertainty:** Fresh supplemental1024 confirms header targetB=atlas.tsx while reopening retained draftA=atlas-route.ts; retained draft is correct, action identity is unclear.
- **Evidence:** [state.ts:50-59](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L50-L59); [state.ts:122-144](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L122-L144); [host-preparation.tsx:417-527](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/host-preparation.tsx#L417-L527); [S03 · atlas-ux-study-10-new-target-B-existing-draft-A-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-10-new-target-B-existing-draft-A-1024.png); [S04 · atlas-ux-study-11-reopened-original-draft-A-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-11-reopened-original-draft-A-1024.png).

### T8 — Recover and reorient after a deep or incomplete investigation

**Hypothetical task:** After reading a source and exploring nested areas, return to the starting area. Then continue despite an unavailable source or absent metadata.

**Start:** Nested scope after object/source inspection; include narrow viewport variant. **Success criterion:** Can identify location, selected object and any retained draft; close/back are predictable; empty/unavailable states expose valid next steps.

#### T8.1

- **Expected question:** Where am I now, and what am I still investigating?
- **Expected action:** Scan the current heading, object path and any draft indicator.
- **Observed UI / current implementation:** Location is a compact basename dropdown, full path in disclosure; target is separate and may have same basename. At narrow widths the target label and preparation text are visually hidden.
- **Supported result:** Available identity remains in controls/disclosures but the compact layout removes explanatory words.
- **Uncertainty:** Fresh390 confirms target label hidden and several filenames coexist. Craft agent owns exact layout/focus metrics.
- **Evidence:** [explorer-map.css:63-94](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css#L63-L94); [explorer-map.css:200-245](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css#L200-L245); [workspace.tsx:484-526](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L484-L526); [explorer-node-card.tsx:110-114](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L110-L114); [exploration-inspector.tsx:54-84](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L54-L84); [F14 · atlas-v2-canvas-mobile-selected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-selected-390-light.png); [F15 · atlas-v2-canvas-mobile-inspected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-inspected-390-light.png).

#### T8.2

- **Expected question:** Will Close return one reading step or exit this panel?
- **Expected action:** Close source after opening it from a fact.
- **Observed UI / current implementation:** Source close clears the panel to object; no local Back to fact is implemented here.
- **Supported result:** A close action is available but does not match the reader's evidence trail.
- **Uncertainty:** Local-trail absence is visually confirmed; exact close transition remains source evidence.
- **Evidence:** [workspace.tsx:348-374](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L348-L374); [F07 · atlas-v2-synthetic-fact-detail-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-fact-detail-1440-light.png); [F16 · atlas-v2-source-reference-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-source-reference-1440-light.png).

#### T8.3

- **Expected question:** How do I get back up one level or return to repository?
- **Expected action:** Use up and breadcrumb menu.
- **Observed UI / current implementation:** Parent navigation is implemented; the current scope dropdown lists ancestors. Map viewport restoration is a separate implementation concern.
- **Supported result:** Structural recovery is possible.
- **Uncertainty:** Full List breadcrumb is visible; Map dropdown recovery was not executed here.
- **Evidence:** [workspace.tsx:484-526](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.tsx#L484-L526); [state.ts:50-59](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L50-L59); [state.ts:122-144](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/state.ts#L122-L144); [F05 · atlas-v2-synthetic-map-list-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-list-1440-light.png).

#### T8.4

- **Expected question:** Is there no data, or did loading fail?
- **Expected action:** Inspect missing-purpose/owner/search and unavailable-reading states.
- **Observed UI / current implementation:** Code distinguishes missing metadata, no matches, loading and error branches; their remedies vary. A source error offers retry; a search no-match offers wording advice only.
- **Supported result:** Errors can recover; gaps in metadata do not gain invented data.
- **Uncertainty:** No-match and missing-purpose states were viewed. Source-unavailable/reading-retry UI was code-audited; root owns supplemental error evidence.
- **Evidence:** [exploration-inspector.tsx:104-115](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L104-L115); [read-context.tsx:194-247](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-context.tsx#L194-L247); [explorer.tsx:276-284](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L276-L284); [explorer-node-card.tsx:94-108](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L94-L108); [source-inspector.tsx:38-79](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/source-inspector.tsx#L38-L79); [S01 · atlas-ux-study-03-search-no-match-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-03-search-no-match-1024.png); [S02 · atlas-ux-study-03-search-no-match-390.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-855d7-s-at-390-production-channel-chromium/atlas-ux-study-03-search-no-match-390.png); [F03 · atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png).

#### T8.5

- **Expected question:** What is the next useful thing I can do?
- **Expected action:** Choose the nearest real task action: broaden search, inspect source, explore contents or retry.
- **Observed UI / current implementation:** Available actions are scattered across source buttons, scope navigation, Map controls and separate pages.
- **Supported result:** The architecture contains the capabilities but lacks one consistent recovery grammar.
- **Uncertainty:** The proposed recovery grammar is a design recommendation, not current functionality or measured task success.
- **Evidence:** [exploration-inspector.tsx:104-115](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-inspector.tsx#L104-L115); [read-context.tsx:194-247](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/read-context.tsx#L194-L247); [explorer.tsx:276-284](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L276-L284); [explorer-node-card.tsx:94-108](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx#L94-L108); [explorer.tsx:467-485](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L467-L485); [exploration.ts:109-136](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/exploration.ts#L109-L136); [explorer.tsx:250-284](https://github.com/gustavomhss/hugr-orchestra/blob/4f7a4c07d5d1f70f40fd925efd6bda706ee41b29/packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx#L250-L284); [S01 · atlas-ux-study-03-search-no-match-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-03-search-no-match-1024.png); [F15 · atlas-v2-canvas-mobile-inspected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-inspected-390-light.png).

## Smallest coherent redesign

1. **Keep Home and task intents; fix actual navigation/command discrepancies in the architecture agent's report.** The fresh Home already explains user goals. A new dashboard is unnecessary.

2. **Unify object selection→summary across Map/List/search; separate Explore contents.** One predictable first useful result removes the eye/I discovery requirement without merging selection with scope/target.

3. **Show repository-relative location, disambiguating object path and search boundary before interaction.** These are essential developer identity cues, not advanced metadata.

4. **Use one detail reading trail Object→Fact→Source with a visible parent return and precise current-versus-recorded source labels.** Verification should preserve the claim being evaluated.

5. **Make context preparation an explicit object action and named draft tray; name retained draft scope on Reopen.** Protect existing drafts while preventing header target from implying the wrong preview.

6. **Improve task wording/recovery locally: broaden search, responsibility-first reading, named impact origin/direction, matching fact populations.** Most remaining first-contact friction can be reduced without new surfaces or a backend rewrite.

## What remains to validate with people

No human usability study was performed. Use the six task prompts below with developers new to the repository and Atlas; observe the first control they choose, whether they can explain current location/selected object/draft, and whether they can return from evidence without help.

- Find a named file starting from a wrong nested scope.
- Find code from a feature phrase and recover from no match.
- Explain a selected node and distinguish opening contents from reading details.
- Read a fact, inspect its source and return to the same fact.
- Name declared responsibility and a governing rule for the exact path.
- Prepare a draft for B while a draft for A exists, without accidental target substitution.

Use task completion and correct identity/evidence explanation, not visual preference alone. No success rate, timing threshold or participant result is claimed in this report.

## Fresh screenshot register

### F01

[atlas-v2-synthetic-first-use-entry-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-entry-1440-light.png)

Home is already task-oriented: code-purpose search and four intents, with a separate prominent global preparation bar. CI run47545637532; personally viewed.

### F02

[atlas-v2-map-native-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-map-native-initial-1440-light.png)

Native Map uses 68% zoom. Header shows atlas basename; Search has no visible scope; relationship total17 differs from footer consumer1/dependency0 object totals. CI run47545637532; personally viewed.

### F03

[atlas-v2-synthetic-map-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-selection-1440-light.png)

Inspected atlas-route.ts shows collapsed full path, target action before purpose, long missing-purpose wording, ownership summary, node4 facts versus tab5 facts/candidates. CI run47545637532; personally viewed.

### F04

[atlas-v2-synthetic-first-use-target-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-target-1440-light.png)

Target is explicitly set to atlas-route.ts; the existing summary still places target status before purpose. CI run47545637532; personally viewed.

### F05

[atlas-v2-synthetic-map-list-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-map-list-1440-light.png)

List exposes complete breadcrumb/scope purpose but places a long target explanation before summary; external path appears as a ladder of ../. CI run47545637532; personally viewed.

### F06

[atlas-v2-synthetic-first-use-confidence-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-first-u-f86ca--at-1440-production-channel-chromium/atlas-v2-synthetic-first-use-confidence-1440-light.png)

Fact panel shows the claim and four confidence axes; supporting evidence is below the first viewport; no local parent trail is shown. CI run47545637532; personally viewed.

### F07

[atlas-v2-synthetic-fact-detail-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-fact-detail-1440-light.png)

Same fact reader replaces object inspector; source anchor path remains collapsed. CI run47545637532; personally viewed.

### F08

[atlas-v2-synthetic-source-code-first-initial-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-inspect-40fd7--at-1440-production-channel-chromium/atlas-v2-synthetic-source-code-first-initial-1440-light.png)

Current synthetic worktree text is plainly distinguished from recorded revision; full path is in disclosure and no parent-fact back control is visible. CI run47545637532; personally viewed.

### F09

[atlas-v2-synthetic-ownership-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-ownership-1440-light.png)

Responsibilities page foregrounds Prepare local files and Code for this section; declared role is in the right margin; scope/path are partially collapsed. CI run47545637532; personally viewed.

### F10

[atlas-v2-synthetic-context-preview-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-context-preview-1440-light.png)

Prepared context shows scope/path/recipient and stages, but actual context is collapsed below; this screenshot is a proposal journey, not a Map-entry preview. CI run47545637532; personally viewed.

### F11

[atlas-v2-synthetic-query-composer-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-query-composer-1440-light.png)

Queries composer shows generic mode/scope/run form and generic idle copy; this screenshot is facts mode, not direct-Impact entry. CI run47545637532; personally viewed.

### F12

[atlas-v2-synthetic-query-result-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-20d33-journeys-production-channel-chromium/atlas-v2-synthetic-query-result-1440-light.png)

Executed facts query shows separate recorded result, six facts and partial-coverage note; supports preserving those strengths. CI run47545637532; personally viewed.

### F13

[atlas-v2-map-refinement-after-selection-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-map-ref-7ca40-relation-production-channel-chromium/atlas-v2-map-refinement-after-selection-1440-light.png)

After main Map selection, card/line emphasize without a readable summary pane; substantial canvas remains blank. CI run47545637532; personally viewed.

### F14

[atlas-v2-canvas-mobile-selected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-selected-390-light.png)

At390, selected atlas-route.ts and top atlas.tsx context target coexist; the target label is hidden and only a stack icon represents preparation. CI run47545637532; personally viewed.

### F15

[atlas-v2-canvas-mobile-inspected-390-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-canvas--2731e--a-phone-production-channel-chromium/atlas-v2-canvas-mobile-inspected-390-light.png)

At390, inspector covers most Map space with target action, tabs, missing-purpose text, owner/policy and footer actions. CI run47545637532; personally viewed.

### F16

[atlas-v2-source-reference-1440-light.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/fresh/packages/app-shell/e2e/test-results/orchestra-atlas-v2-capture-c0707--reading-production-channel-chromium/atlas-v2-source-reference-1440-light.png)

Recorded source view presents revision and an explicit Read current file action; no Back to fact and no supporting excerpt are visible. CI run47545637532; personally viewed.

### S01

[atlas-ux-study-03-search-no-match-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-03-search-no-match-1024.png)

No-match1024 has0 object found, scoped literal-search description, repeated no-match sentence and wording advice; no broaden-search action. CI run47546185469; personally viewed.

### S02

[atlas-ux-study-03-search-no-match-390.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-855d7-s-at-390-production-channel-chromium/atlas-ux-study-03-search-no-match-390.png)

No-match390 remains readable but has the same lack of recovery action; top scope/target names duplicate. CI run47546185469; personally viewed.

### S03

[atlas-ux-study-10-new-target-B-existing-draft-A-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-10-new-target-B-existing-draft-A-1024.png)

Target B=atlas.tsx, inspector says this is context target, but header action is Reopen preview without identifying retained draft A. CI run47546185469; personally viewed.

### S04

[atlas-ux-study-11-reopened-original-draft-A-1024.png](sandbox:/workspace/scratch/79696ea3bf92/atlas-ux-study/observed/packages/app-shell/e2e/test-results/orchestra-atlas-v2-navigat-8c1af--at-1024-production-channel-chromium/atlas-ux-study-11-reopened-original-draft-A-1024.png)

Reopened preview shows draft A=atlas-route.ts while header target remains B=atlas.tsx; concrete identity mismatch in adjacency, not corruption of the retained draft. CI run47546185469; personally viewed.

## Source and localization notes

Exact source metadata lives in source-index.json; paths/lines are cited above. Proposed wording is a UX draft, not a committed translation. It reuses existing Atlas terminology where useful and must receive native PT-BR review in-context. The study deliberately avoids translating missing data into a stronger claim, such as 'no owner exists' or 'no dependency exists'.

