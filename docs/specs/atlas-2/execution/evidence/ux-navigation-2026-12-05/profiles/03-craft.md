# Atlas 2 — interaction craft and accessibility study

Working evidence: current source at commit 4f7a4c07d5d1f70f40fd925efd6bda706ee41b29. Source retrieval was pinned to that SHA, with blob hashes recorded in source-manifest.json and token-evidence.json. Thirteen supplied local Atlas v2 files were hashed as Git blobs and matched the fetched blobs. No product runtime, local tests, typechecking, implementation, commit, or deployment was performed.

This is an experience study, not an accessibility conformance report. Code establishes the declared behavior and geometry. Fresh GitHub Actions captures and browser observations now corroborate the rendered geometry and the narrow-inspector focus problem. Recommendations below are proposed acceptance contracts, not measured scores. This study does not equate completed automation with a usable or conformant experience.

## 1. Main judgment

The existing surface has a sound material vocabulary: solid objects, quiet blue-gray colors, consistent radii, and a stable graph world. The problem is that the camera scales the information and its controls together. That turns an apparently reasonable object card into tiny type and tiny action buttons at a camera scale the code itself describes as readable.

The preferred direction is a calm map with one useful reading pane. A card's primary action opens or updates that same pane in Map, List, and search. The existing pane carries full-sized actions and evidence. Folder entry remains an explicit, separately named action. This provides an immediate answer to “what am I looking at?” without adding another floating action strip.

Selection, inspection, scope, preparation target, and impact origin still need separate state identities. A simpler primary gesture does not imply that inspecting an object changes the scope or preparation target.

## Fresh evidence and visual judgment

The current evidence comes from GitHub Actions run **47545637532** (29 existing specifications completed) and supplemental run **47546185469** (two observation jobs completed, 23 states collected). Both identify product source `4f7a4c07d5d1f70f40fd925efd6bda706ee41b29`. These are synthetic UI fixtures in Portuguese, not output from a native indexer or the production store. Snapshot identities, screenshots, hashes, computed tokens, target rectangles, and focus details used here are indexed in `fresh-evidence.json`.

| Fresh state | Camera | Effective title / purpose / metadata | Rendered node action |
| --- | ---: | ---: | ---: |
| 390 × 900, map entry, observation 01 | 0.6500 | 10.40 / 8.45 / 7.80 px | 20.80 × 20.80 px |
| 1024 × 900, map entry, observation 01 | 0.8153 | 13.04 / 10.60 / 9.78 px | 26.09 × 26.09 px |
| 1024 × 900, object inspection, observation 05 | 0.6547 | 10.47 / 8.51 / 7.86 px | 20.95 × 20.95 px |

The 1024-pixel entry does **not** have the same action size as its inspected state. Opening the pane in this fixture decreases the available map frame and changes the camera enough to make previously larger actions smaller than 24 CSS pixels. The large main card target is also distinct from its small eye and enter controls; this finding concerns those microactions.

The fresh light and dark images support keeping the current materials: cards are solid, the blue-gray theme is coherent, and the reading pane provides a grounded place for content. The most visible weakness is the mismatch between the large map area and the tiny object typography. In the 390-pixel entry, the left objects are visible while the central purpose card is cut by the right edge; the camera then pans correctly to the keyboard-selected file. The graph being wider than a phone is not itself a defect. The issue is that the first view simultaneously clips useful context and reduces the remaining text to miniature sizes.

The current 1440-pixel light Fit-recovered capture shows the same small fixture at 100% with materially clearer cards. It illustrates the value of preserving readable type, but it does **not** demonstrate the 0.001 Fit limit on a dense graph. The 1440-pixel dark object-reading capture confirms that the existing dark material direction is restrained; there is no visual reason to introduce stronger glow, decorative rim treatments, or another floating toolbar.

At 390 pixels, observation 06 confirms a focus defect: Shift+Tab leaves the inspector for the covered “Mostrar seleção” button. Its 32 × 32 rectangle is inside the viewport, but its center is not hit-test-visible and it has no inert ancestor. The inspector occupies x=17–373 and y=170–883; the focused button occupies x=191–223 and y=846–878, entirely under it. The screenshot corroborates that the focused control is hidden. At 1024 pixels, observation 06 reaches the visible relationship-legend summary outside the pane; that is valid nonmodal behavior and is not the same defect.

One capture timing limit matters: observation 05 at 1024 records the Inspect button as active in its geometry sample, while the subsequent PNG shows a heading focus outline. These are not evidence of the same focused instant. Do not use that pair to assert the final focus destination or a transient focus failure. The reverse-tab finding relies on observation 06.

## 2. What should be preserved

- Opaque node surfaces already prevent labels from floating directly on the background. Retain this.
- Layout explicitly excludes viewport and inspector width from world coordinates. A reading pane must not rearrange the user's graph.
- Existing camera caching is keyed by scope, presentation, and revision. Returning from an evidence reading should continue the same place.
- The map has native controls, a List view, search, named relationships, keyboard movement, explicit zoom controls, and inspector focus/return machinery. These are useful foundations.
- Loading uses a status role; read failure uses an alert and can expose Retry. Keep this distinction.
- Global theme durations become zero under reduced motion. The absence of a map-local media query is not a missing-motion finding.
- Solid-node text colors have substantial source-derived contrast. Small text and low contrast must be diagnosed separately.

Evidence: exploration-map.ts 14–15, 74–91, 445–489, 491–511, 622–648; explorer.tsx 452–485, 537–553; theme.css 30–35.

## 3. Findings ranked by impact

### C1 — “Readable” camera entry does not preserve readable text or controls

The map transforms its whole canvas. Node actions are 32 by 32 world pixels; title, purpose, and metadata resolve to 16, 13, and 12 pixels from the shared theme. At a camera scale of 0.65, these become approximately:

| Element | Source size | Rendered size from the transform |
| --- | ---: | ---: |
| Node title | 16 px | 10.4 px |
| Purpose | 13 px | 8.45 px |
| Metadata | 12 px | 7.8 px |
| Inspect or enter target | 32 × 32 px | 20.8 × 20.8 px |
| Node focus outline | 2 px | 1.3 px |

These are arithmetic consequences of the current source, before any additional outer magnification. The fresh 390-pixel browser measurements confirm the 20.8-pixel action rectangles and effective type sizes. The 1024-pixel observations establish the separate entry and inspected values in the table above. Effective font sizes are computed from the active CSS size and camera scale, not estimated from screenshot pixels.

The adjacent Inspect and Enter actions have no gap between their target boxes. At 0.65, neither reaches the nominal WCAG 2.2 AA minimum target dimensions of 24 by 24 CSS pixels. The spacing exception is also a concern because the small actions sit together and over the main card target. WCAG has spacing, equivalent-target, inline, user-agent, and essential exceptions; a below-24 target is not by itself a complete conformance determination. Our proposed internal standard of at least 32 rendered pixels on desktop and 44 with a coarse pointer is a product quality target, not a claim that WCAG AA universally requires 32 or 44 pixels.

Explicit Fit graph can scale down to 0.001 for very large graphs. That is an explicit overview behavior, not the automatic entry floor. It is acceptable to offer a structural overview; it is not useful to retain microscopic text and microscopic controls as if the view were still a readable set of cards.

Evidence: explorer-map.css 3–16, 774–823, 841–866; explorer.tsx 600–604; exploration-layout.ts 10–25; exploration-map.ts 219–250; theme.css 11–19.

Recommendation: keep the initial reading view at a useful text size, move actions into the existing unscaled summary pane, and distinguish structural overview from reading. Do not solve this by raising every card's font size and changing all world coordinates.

### C2 — Main-card keyboard semantics disagree with its named action

The main map card is a native button named “Select [name]” and reports aria-pressed. Click and Space select; Enter opens a non-file scope. The help text documents the special behavior, so this is an intentional current contract, not an accidental missing shortcut. It is nevertheless expensive to learn because the native role and accessible name promise one action while the two standard activation keys perform different actions.

The preferred primary contract is consistent across Map, List, and search: click, Enter, and Space all show the object's summary. The selected graph outline and connections update with that action. “Open scope” is a separate native button in the unscaled summary pane. Double-click may remain an optional accelerator, but no task may require it.

This is a deliberate product behavior change and would require corresponding tests and copy to change in an implementation phase.

Evidence: explorer-node-card.tsx 55–85; explorer.tsx 143–166, 221–232, 286–297; atlas-exploration-v2.ts 2, 9–10. APG Button specifies Enter and Space as activation keys for a button.

### C3 — Sequential keyboard navigation reaches relationships before objects

Every rendered SVG relationship is tabbable, and the SVG appears before the node cards in DOM order. The path list is capped at 64. A reader can therefore traverse up to 64 relationship controls before the first object, then encounter two or three tab stops per card. The fresh four-object fixture records three SVG relationship stops before its first card and 13 canvas stops overall. The 64-edge case is the source-defined potential maximum, not a claim that the fresh small fixture contained 64 edges.

Arrow navigation between card buttons is useful after reaching a card, but it does not repair this entry cost. The SVG relationships also use names based on endpoint titles; repeated filenames can be hard to distinguish without path context.

A safe first improvement preserves native buttons: order the objects in a stable reading sequence, remove redundant per-card action stops, and expose keyboard relationship inspection through the existing Relationships pane. A complete roving map can be considered later, but adding role=grid or tabindex=-1 alone is insufficient. A layout-grid solution needs full semantics, documented key behavior, meaningful names, and assistive-technology testing.

Evidence: explorer.tsx 621–672; exploration-map.ts 325–326, 445–489; explorer-node-card.tsx 55–168. APG Grid and Toolbar describe managed focus for composite widgets.

### C4 — The narrow inspector can visually cover controls that remain keyboard reachable

At an Atlas container width of 520 pixels or less, the object inspector covers nearly the whole map, inset by eight pixels. It is still an aside. It does not declare or implement modal behavior, nor make the background map inert. The camera's free-frame logic deliberately stops revealing map items when a large inspector covers it.

The source thoughtfully sends initial focus to the inspector heading. That does not by itself prevent Shift+Tab or later Tab from reaching the covered map. Fresh mobile observation 06 confirms that the covered “Mostrar seleção” button receives focus; its entire rectangle lies beneath the inspector and center hit testing fails. This is concrete evidence for prioritizing the narrow reading mode, rather than only a theoretical concern from the aside semantics. The equivalent desktop reverse-tab case remains visible and is valid nonmodal behavior. The separate focus-timing limitation in desktop observation 05 does not affect the mobile case 06 conclusion.

Prefer one reading surface on small widths: replace the map visually and interactively with the object reading, provide “Back to map,” and restore the exact node and camera when returning. If a true overlay sheet is chosen instead, implement it as an actual modal with background inactivity, contained focus, and return focus; do not merely add aria-modal.

Evidence: exploration-inspector.tsx 31–56; explorer-map.css 1046–1052; exploration-map.ts 119–124, 418–430, 622–648.

### C5 — Light-theme relationship contrast is a specific token risk

The declared wire color is a 48% sRGB mixture of strong text with the opaque modal surface. The map stage mixes 96% modal with strong. Using the current kit tokens gives:

| Pair | Dark | Light |
| --- | ---: | ---: |
| Strong text / opaque node | 14.43:1 | 12.30:1 |
| Dim text / opaque node | 10.52:1 | 10.52:1 |
| Accent / opaque node | 9.54:1 | 10.39:1 |
| Default wire / map stage | 3.87:1 | 2.52:1 |

These are values calculated from the exact declared CSS and the active base tokens confirmed by fresh browser observations, not a full rendered audit. The supplemental output did not independently record the final computed SVG stroke, so retain that limitation. The resulting light-wire color is below the 3:1 criterion if that wire carries graphics needed to understand the content. A 60% strong mixture would be about 3.45:1 in light mode and 5.39:1 in dark mode, but the final implementation should use a deliberately measured semantic wire token.

Not every card border needs 3:1. A control may already be identifiable by its text or icon. Do not darken all borders indiscriminately or treat the decorative grid as content.

Evidence: explorer-map.css 31–39, 410–419; kit.css 6–49. W3C Non-text Contrast explicitly distinguishes necessary information from incidental boundaries and recommends underlying colors over antialiased screen pixels.

### C6 — Help and unavailable-state explanations have inconsistent access

Map microactions often use native title text. The shared Btn uses data-tip, including for unavailable actions. Atlas's data-tip content is a CSS pseudo-element, appears on hover/focus-visible, and has pointer-events:none. It cannot itself be hovered. Native disabled buttons cannot normally receive sequential keyboard focus, so their data-tip explanation is not a dependable keyboard path.

Treat essential explanations as ordinary visible text or a reachable help disclosure. Use a real tooltip only for redundant short help. A custom tooltip must be focus-triggered, dismissible, hoverable, and persistent while relevant. Native title tooltips are a separate case and are excluded from WCAG 1.4.13's author-controlled popup requirement; they still should not carry the only usable version of an identity or action explanation.

Evidence: kit/controls.tsx 12–43; atlas.css 252–255; explorer-node-card.tsx 58, 105, 111, 147–148, 161–162.

### C7 — A blank graph and a search result update need clearer state contracts

The list lane has an explicit empty fallback. The map's For over mapNodes has no equivalent fallback, so an empty scope can produce a bare map stage. Search has a useful empty message and hint, but the result-count heading and no-results container do not declare a status/live region. Input focus remains in the search field; count changes may therefore be silent to a screen reader.

Provide one quiet status sentence after the search settles, keeping focus in the input. Announce the count or “No matching objects,” not every result. Distinguish an empty indexed scope, incomplete coverage, a filter mismatch, and a failed read. Never make an incomplete index look like proof that no relationship exists.

Evidence: explorer.tsx 205–217, 250–283, 537–553, 672–695. WCAG Status Messages explicitly includes result-count and no-result messages while excluding the result list itself from this particular criterion.

## 4. The coherent visual direction

Use the existing Orchestra palette and materials. The shell can retain its quiet translucent chrome. The actual graph objects and reading surfaces remain opaque. The blue accent identifies the current object, active relationships, focus, and a primary action; it does not wash every surface.

Keep one scale of radii: eight-pixel cards, ten-pixel reading panes, six-pixel controls, four-pixel small keycaps. Keep the existing fonts: the sans face for the interface and prose, monospace only for source paths, code, and exact identifiers. Metadata should not acquire a terminal aesthetic.

The existing theme says hierarchy comes from a small number of sizes, weights, and color steps. Honor that. A proposal of 16-pixel node titles, 14-pixel purpose text, 12-pixel metadata, and a 20-pixel reading-pane heading can use existing tokens. Long-form reading can use the existing 16-pixel role with a 24-pixel line height. These are design recommendations, not WCAG-mandated font minima.

Cards should have one clear title line group, a compact purpose paragraph, and restrained object-kind metadata. Full paths are accessible in the pane and disambiguating path context must be visible when names collide. Do not rely on hover alone. Default cards do not need a permanent eye plus enter pair. The main card is the entry to reading; the pane is the place to choose an explicit action.

This follows current DESIGN.md 27–34, 150–193, 238–241: quiet materials, token scales, measured contrast, no moving cards, and no added rim, sheen, or grain.

## 5. Semantic zoom without changing the user's detail preference

The existing Map detail setting is explicitly authored as Overview / Name and purpose / Details, not a zoom metaphor. Preserve that preference. Camera-induced simplification must be a separate, visibly explained rendering state.

| Camera state | What remains useful | Contract |
| --- | --- | --- |
| Reading | Names, chosen detail, full card action | Start at a scale that preserves a 14 px or larger rendered title and 12–14 px supporting text; the summary pane and all actions stay unscaled. |
| Scanning | Object identity, kind, connections | Keep labels large enough to navigate. Reduce nonessential displayed text before shrinking it. Maintain object centers and layout identity across scale changes. |
| Explicit whole-graph overview | Components, direction, distribution | Show honest geometry instead of microscopic prose. Retain the current object label at readable size and provide a single persistent Return to reading action. Search and List remain usable at full size. |

No universal numeric zoom threshold works for every font setting. Base transitions on effective rendered type and target size. A practical first implementation can treat the current 0.65 view as scanning rather than claiming that its 10.4-pixel titles are a reading view.

Do not relayout the graph on each zoom step. Do not silently change the stored detail setting. Avoid creating dozens of overlapping inverse-scaled labels. At a dense whole-graph scale, suppress low-priority labels, group only where grouping is truthful, and keep the full object list available.

The camera recovery action returns to the last readable camera or a readable selection. It must not require the reader to zoom repeatedly from 0.1% or discard the saved place. The decorative dot grid may fade in overview; it should not collapse into a dense visual texture.

## 6. Microdetail contracts

All figures in this table are proposed internal implementation targets and tolerances. They are not measured scores or a restatement of WCAG conformance thresholds. In particular, the 32/44-pixel target standard is deliberately stronger than WCAG 2.2 AA's nominal 24-pixel target requirement, which has specified exceptions.

| Area | Proposed contract |
| --- | --- |
| Desktop actions | At least 32 × 32 rendered CSS px, preferably the existing 36 px map control token. Coarse-pointer actions at least 44 × 44. Size is measured after transforms. |
| Alignment | Shared text baselines and toolbar centers differ by no more than 1 CSS px. Long labels wrap without changing icon alignment. |
| Spacing | Use 4/8/12/16/24 spacing roles. Card inset 12–16; reading sections 16; adjacent toolbar targets have visible separation. Do not use margins to hide target overlap. |
| Focus | A clearly separate outline, recommended 2 px or more in rendered space with a 2 px gap. It remains visible when a card is selected. Zero clipping by an inspector, toolbar, or viewport edge. This is a quality target beyond simply asserting the minimum focus criterion. |
| Selection | Stable accent border plus an unambiguous selected-state indication in the reading pane. Related objects and keyboard focus must not look identical to selection. |
| Hover | Neutral surface or border change. No card translation, growth, or layout shift. Hover cannot be the only way to discover an action. |
| Text | Use existing size tokens. Keep useful rendered labels above the stated reading threshold; let long text wrap or expose a clearly reachable full reading. A title attribute alone is insufficient recovery. |
| Tooltips | Short, redundant help. Focus shows it immediately; hover may delay roughly 400–600 ms. Escape dismisses; pointer can enter the popup; it remains while trigger or popup is hovered/focused. Keep 8 px viewport clearance. |
| Unavailable action | Show its reason next to the relevant decision, or in reachable help. Do not make a disabled button the only route to its explanation. |
| Wheel | Plain wheel/trackpad pans only while the pointer is in the map; inspector scrolling remains ordinary. Browser page zoom must remain available. Document camera zoom without intercepting unrelated text controls. |
| Touch | One-pointer pan, explicit zoom controls, and a non-drag route to the same objects. Verify pinch behavior rather than assuming touch-action:none supplies it. |
| Motion | Use the existing fast/base tokens. Under reduced motion, no decorative camera interpolation, fly-to animation, or pulsing connection. Essential direct manipulation remains immediate. |
| Status | Search/result count is polite and concise. Error uses a durable message and Retry. Loading does not masquerade as an empty scope. |
| Return | Closing evidence returns to the prior object reading; closing that reading restores the map anchor. Preserve camera, scope, page, and detail preference. Do not refocus after the user has already moved. |

## 7. Responsive reading plan

Use available Atlas workspace width, not just browser width.

| Available width | Suggested behavior |
| --- | --- |
| 1100 px and above | Stable map plus approximately 360 px summary pane. Keep the selected card and its local relationships inside the usable map area. |
| 800–1099 px | Approximately 320 px pane only while a useful map region remains. Preserve graph coordinates. Avoid reducing the pane to a narrow strip of wrapped metadata. |
| Below 800 px | One full reading surface when an object is opened, with a visible Back to map action and exact camera restoration. The covered map is not focusable. |
| Around 390 px | Search and view controls may occupy two deliberate rows. Keep the current scope, partial-coverage meaning, and an explicit recovery action. Full-sized List is a first-class way to choose objects. |

Stress content should be real identities from the current fixture and repository: atlas-route.ts, atlas.tsx, workspace.tsx, packages/app-shell/src/orchestra/chapters/atlas/v2, repeated index.ts names, a long declared purpose, and the dense zz-map-reading-67 scope. Use both English and Portuguese; do not assess only short English labels.

At narrow widths, a source path can wrap at separators; copy retains the exact string. Action labels remain readable. Headings must not consume almost all of the reading pane. Expanded identities can use ordinary document flow rather than creating multiple tiny independent scroll areas.

A 390-pixel screenshot does not prove 400% browser-zoom reflow. Browser zoom and user text-spacing overrides require separate observations. The spatial graph may qualify for the two-dimensional-layout exception, but surrounding controls and the reading pane still need to reflow.

## 8. Evidence still required before implementation acceptance

Fresh captures now cover light/dark reading, map entry, keyboard selection, narrow inspection, search states, list transitions, failure/Retry, and connected reading journeys. Supplemental measurements establish effective type, action rectangles, active base tokens, canvas tab order, and the mobile obscured-focus case. Source-based risks that remain distinct include the map-specific empty fallback and the extreme dense-graph Fit behavior; do not substitute an empty Library capture or the small-fixture Fit screenshot as proof of those map states.

Manual or remote validation is still needed for actual 200%/400% browser zoom, text-spacing overrides, a screen reader in browse and forms modes, native touch/pinch, and reduced-motion behavior. Existing test success alone cannot establish those experiences.

## 9. Primary references

- WCAG 2.2 Target Size (Minimum), including spacing and equivalent-target exceptions: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum
- Focus Not Obscured (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum
- Non-text Contrast: https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html
- Contrast (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
- Reflow: https://www.w3.org/WAI/WCAG22/Understanding/reflow.html
- Text Spacing: https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html
- Content on Hover or Focus: https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html
- Dragging Movements: https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements
- Status Messages: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html
- Animation from Interactions: https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html
- APG Button: https://www.w3.org/WAI/ARIA/apg/patterns/button/
- APG Dialog (Modal): https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
- APG Grid: https://www.w3.org/WAI/ARIA/apg/patterns/grid/
- APG Toolbar: https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/
- APG Tooltip, explicitly marked a work-in-progress pattern: https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/


## 10. Evidence handoff and implementation priority

`source-manifest.json` pins the source evidence; `token-evidence.json` records color and scale arithmetic; `fresh-evidence.json` indexes the fresh measurements and screenshot SHA-256 checks. They are study artifacts, not product changes.

1. Fix narrow inspection so every reachable control is visible and the return path preserves the selected object and camera.
2. Establish one full-sized summary pane as the common reading action, with separate explicit scope entry. Remove redundant scaled eye/enter targets from default cards.
3. Preserve readable typography during entry and pane opening; define the separate structural-overview and recovery contracts.
4. Put object navigation before relationship detail in the keyboard sequence and preserve a full-sized relationship-reading path.
5. Tune the semantic light-theme wire token, status announcements, and reachable explanations after the interaction hierarchy is stable.

The acceptance fixture should include the current four-node graph, the dense directory, repeated names, a long path/purpose, 390- and 1024-pixel layouts, both themes, actual browser zoom and text spacing, keyboard return paths, and a screen reader. Existing CI success remains useful regression evidence; it is not a substitute for these specific experience outcomes.
