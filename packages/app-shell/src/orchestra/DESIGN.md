# Orchestra interface specification

Atlas board: above four neighbors on either side, a 224px connection filter searches both columns across pages. At 580px and below it uses a full row beneath the path.

Atlas Explore: at 420px of map width or less, the search summary and results share one scroll region so increased text spacing cannot squeeze the result into a single line.

Atlas Overview: up to eight groups surround the project on a 420px minimum-height map. Dashed lines indicate membership. The shared project search occupies 48% of the heading row, stacking at 700px, and returns a scrollable list capped at 320px. Above 860px the relationship board reserves 28% (264–340px) for a scrolling inspector beside a 540px minimum-height graph. Below that the inspector follows the graph and caps at 420px. At 580px and below the focus precedes both lists. Green marks consumers and blue marks dependencies, with direction also named on each column.

Inbox Slack login extends only the existing Sources dialog: shared section, button, link and status styles;
no new glass layer, palette, material token or standalone settings page. The development fixture catalog remains
presentation-only and never mounts the real login controller. The account panel explicitly distinguishes a
verified login from explicit conversation selection and user-started acquisition. The selection uses a bounded
240px scroll region with standard checkbox rows and existing line/radius tokens, not another glass surface.
Work-source manual credentials remain in the existing form. GitHub's optional repository/class controls and
GitHub/Linear's explicit sync receipts use the same section/fieldset/button vocabulary inside Sources; no new
glass material, destination or universal settings engine. Saving collection preferences never starts a sync.
Mail and Teams reuse this section: explicit discovery, bounded checkbox selection, mail-only unread switch and
the same sync/disconnect receipt controls. No acquisition on dialog mount; no new visual surface or material.
Source sections use 12px grid rhythm, 8px checkbox/action gaps and wrapping action rows; explanatory text uses
the existing small/dim tokens. The controls do not touch or run together when discovery results are shown.
Calendar reuses the same bounded checkbox selection and explicit discover/save/sync controls. Calendar source
selection distinguishes Google Calendar from the mail provider label; it adds no new material or settings page.
Notification scopes and public feeds likewise reuse the existing Sources section/action-row vocabulary.

The rules, scales and values behind Orchestra's interface. The stylesheets are the source of truth; this document
explains them and records the numbers so a change can be judged before it is made. When the two disagree, the CSS
wins and this file is stale: fix it in the same change.

- Tokens and materials: `theme.css`. Session surface: `session.css`. Chapter kit: `chapters/kit.css`.
- Palettes: `palette/definitions.ts` (anchors) and `palette/generated/*` (output, never edited by hand).
- Dark values are listed first; light values follow where they differ.

## 1. Principles

1. **Quiet glass.** A narrow blur that darkens and slightly desaturates, with no rim, sheen or grain. The owner
   judged the wide, saturated glass with a light-catching rim worse (2026-10-27); do not bring it back without them.
2. **The wallpaper stays behind a veil.** A dark (or light) veil over the photograph keeps the chrome calm.
3. **One saturated element per view:** the primary action. Everything else is quiet.
4. **Tokens only.** A literal color, radius, size or duration appears only inside a token definition.
5. **Contrast is measured, not eyeballed.** Text holds 4.5:1 and icons 3:1 on the glass over the photograph.

## 2. Materials

Exactly three. Never stack glass on glass: inside a glass panel, depth comes from fill steps and hairlines.

### 2.1 Chrome glass

Sidebar, tab strip, toolbar, Home and chapter panels (`.orchestra-glass`, blur on `[data-glass-plate]`).

| Token | Dark | Light |
| --- | --- | --- |
| `--orchestra-glass-filter` | `blur(8px) brightness(0.74) saturate(0.9)` | `blur(16px) brightness(1.04) saturate(0.96)` |
| `--orchestra-glass-background` (tint) | `rgba(26,36,48,.5)` → `rgba(13,19,26,.46)` 46% → `rgba(10,15,21,.54)` | `rgba(255,255,255,.62)` → `rgba(248,250,252,.5)` 46% → `rgba(240,244,247,.6)` |
| `--orchestra-glass-rim`, `--orchestra-glass-sheen` | `none` (the masked ring and the sheen layer stay wired) | same |
| `--orchestra-glass-border` | `rgba(160,179,197,.16)` | `rgba(70,84,98,.16)` |
| `--orchestra-glass-shadow` | inset top highlight `.08`, inset bottom `rgba(0,0,0,.3)`, `0 1px 2px .4`, `0 4px 12px .2` | inset top white `.95`, inset bottom `.14`, `0 1px 2px .14`, `0 4px 12px .08` |
| `--orchestra-grain` | `none` | same |

The toolbar blurs a flat `blur(20px)` under its own tint. Toolbar and tab text: dark `#7d8b9b` labels, `#81909f`
tabs; light `#6b7480` labels, `#5f6874` tabs.

The tint is a vertical gradient: lighter at the top where light lands, denser at the bottom where text sits.

### 2.2 Float glass

Popovers, menus, selects, hover cards, the profile menu and dialogs. The strongest glass, because only text sits on
it and it is open briefly. Never make a floating layer opaque.

| Token | Dark | Light |
| --- | --- | --- |
| `--orchestra-float-filter` | `blur(40px) brightness(0.9) saturate(1.8)` | `blur(40px) brightness(1.08) saturate(1.8)` |
| `--orchestra-float-background` | `rgba(30,40,53,.72)` → `rgba(18,25,34,.8)` | `rgba(255,255,255,.8)` → `rgba(246,248,251,.86)` |
| `--orchestra-scrim` | `rgba(5,9,14,.42)` | `rgba(40,52,66,.2)` |
| `--orchestra-scrim-filter` | `blur(6px) saturate(1.1)` | same |

Every backdrop (`dialog::backdrop`, palette and sheet scrims in Actions, Atlas, Relay and the chapters) blurs
through `--orchestra-scrim-filter`; no backdrop carries its own blur literal.

### 2.3 Content base

Session panels, near-opaque for long reading (`--orchestra-session-*` in `session.css`). Like the chrome they carry
no rim, sheen or grain. Their blur comes from the fixed blurred wallpaper copy in `.orchestra-glass-layer`
(`--orchestra-session-filter`: dark `blur(16px) brightness(0.58) saturate(0.86)`, light
`blur(18px) brightness(1.02) saturate(0.98)`), not from their own filter.

- Dark background: `rgba(22,31,41,.8)` → `rgba(15,21,29,.85)` 50% → `rgba(12,17,24,.9)`.
- Text steps: heading `#e9eef3`, body `#c2ccd6`, secondary `#93a2b2`, meta `#7e90a2`.
- Rules: `rgba(160,181,200,.1)`; between messages `.09`.

### 2.4 Workspace overlay

`--orchestra-workspace-overlay` is a veil over the photograph that keeps the chrome calm.

- Dark: `rgba(9,14,20,.7)` → `.58` at 42% → `.74`, plus a radial `rgba(26,37,50,.42)` glow at the top left.
- Light: `rgba(226,231,236,.5)` → `.34` at 42% → `rgba(222,228,234,.56)`, plus a radial white `.5` glow.

### 2.5 Performance

A `backdrop-filter` repaints whenever anything inside its box paints. The sidebar and tab strip draw their blur on
`[data-glass-plate]` siblings, and session panels use the single blurred copy. Change values, never this mechanism.

## 3. Fill steps inside a panel

| Token | Dark | Use |
| --- | --- | --- |
| `--orchestra-surface` | `rgba(32,43,55,.7)` | resting control or card fill |
| `--orchestra-surface-hover` | `rgba(44,58,73,.8)` | hover |
| `--orchestra-surface-active` | `rgba(70,95,122,.62)` | pressed or selected |
| `--orchestra-overlay-hover` | `rgba(255,255,255,.045)` | hover wash on transparent rows |
| `--orchestra-overlay-pressed` | `rgba(255,255,255,.08)` | pressed wash |
| `--mx-raised` | `rgba(19,28,38,.55)` / light `rgba(255,255,255,.63)` | chapter cards |
| `--mx-soft` | `rgba(170,196,220,.055)` | quiet chips and wells |
| `--mx-rim` | `rgba(166,189,211,.24)` / light `rgba(65,86,107,.24)` | card rim on hover or focus-within |
| `--mx-highlight` | `0 0 transparent` | no top glint anywhere (quiet glass); kept so shadow lists keep one shape |

Hairlines: `--orchestra-border-muted` `.14`, `--orchestra-border` `.2`, `--orchestra-border-strong` `.34`
(all on `rgb(163,184,203)`); chapter kit `--mx-line` `rgba(166,189,211,.14)`.

## 4. Color

### 4.1 Role tokens

| Role | Dark | Light | Use |
| --- | --- | --- | --- |
| `--orchestra-text` | `#eef1f5` | `#1a1f26` | titles, strong text |
| `--orchestra-body` | `#c7d0d9` | `#353d48` | running text |
| `--orchestra-muted` | `#b2c0cf` | `#343d48` | labels, eyebrows |
| `--orchestra-faint` | `#aec2d4` | `#363e48` | meta |
| `--orchestra-accent` | `#9dc3e9` | `#0c3e6c` | links, focus, selection |
| `--orchestra-aura` | `#6fb0f0` | `#3f8ee0` | glow around a working agent's picture (2.4s breath, still under reduced motion) |
| `--orchestra-warm` | `#cfbd95` | `#4d390f` | warning |
| `--orchestra-success` | `#a6c8b7` | `#164431` | success |
| `--orchestra-danger` | `#e7b3b0` | `#5c302f` | error, destructive |

Every other color (`--orchestra-sidebar-*`, `--orchestra-tab-*`, `--orchestra-toolbar-*`, `--mx-*`) derives from
these. The legacy `--v2-*`, `--text-*`, `--surface-*` and `--border-*` names are aliases mapped in `theme.css`.

### 4.2 Rules

- Tints: `color-mix(in srgb, var(--role) N%, transparent)`, never a new literal.
- To fix contrast, change lightness and keep hue.
- Do not write light-mode overrides that restate a token's light value.
- Primary action: `--mx-primary` (flat `#3873b0`) with `--mx-primary-text` white. It is the only saturated
  fill on a screen.

### 4.3 Palettes

Dark and Light are hand-tuned. Graphite, Gruvbox, GitHub, Nord and AMOLED are generated: `palette/definitions.ts`
gives eight anchors per theme (background, surface, text, muted, accent, success, warning, danger), and
`bun script/orchestra-palettes.ts` (from `packages/app-shell`) remaps every Orchestra color by hue family and
fails if a palette cannot hold AA.

- AMOLED keeps true black: surface `#111111`, no photograph behind the glass, accent in the HuGR logo blue.
- After any change to an Orchestra stylesheet, rerun the generator: palettes copy every rule that carries a color.

## 5. Scales

### 5.1 Radius

| Token | Value | Use |
| --- | --- | --- |
| `--orchestra-radius-xs` | 4px | keycaps, tiny badges, inline code |
| `--orchestra-radius-sm` | 6px | buttons, nav items, inputs, pills, menu items |
| `--orchestra-radius-md` | 8px | small cards, popovers, list wells |
| `--orchestra-radius-lg` | 10px | panels (sidebar, main glass, session), chapter cards |
| `--orchestra-radius-xl` | 16px | the shell, dialogs, the ⌘K palette |
| `--orchestra-radius-full` | 999px | avatars, status dots, round toggles |

Nest concentrically: outer radius = inner radius + gap. The shell (16) holds panels (10) with a 6px gutter.

### 5.2 Type

Inter (bundled variable font), with `"Mx Inter"` and `"Mx Inter Medium"` for the chapter kit. Monospace
(`--mx-mono`) only for code, paths, IDs and branches; never for badges, chips or status.

| Token | Size | Use |
| --- | --- | --- |
| `--orchestra-font-size-2xs` | 10px | branch names, keycap glyphs |
| `--orchestra-font-size-xs` | 11px | eyebrows, pills, meta |
| `--orchestra-font-size-sm` | 12px | secondary text, table cells |
| `--orchestra-font-size-md` | 13px | body and navigation (line height 24px in panels) |
| `--orchestra-font-size-lg` | 14px | emphasized body, card titles |
| `--orchestra-font-size-xl` | 16px | section headings |
| `--orchestra-font-size-2xl` | 20px | dialog titles |
| `--orchestra-font-size-3xl` | 24px | KPI values |
| `--orchestra-font-size-4xl` | 30px | chapter titles (weight 600, line height 38px, tracking −0.035em) |

No half pixels. Hierarchy comes from size, weight and the color steps above, not from more sizes.
Eyebrow: `xs`, weight 600 via `--mx-emphasis`, tracking `0.1em`, uppercase, `--orchestra-muted`.

### 5.3 Motion

| Token | Value | Use |
| --- | --- | --- |
| `--orchestra-ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | every one-shot transition |
| `--orchestra-duration-fast` | 120ms | hover, press, color changes |
| `--orchestra-duration-base` | 180ms | reveal, rotate, enter |

Under `prefers-reduced-motion` both durations become 0ms. Infinite loops (spinners, pulses) keep their own timing.
Dialogs and their overlay have no motion on purpose: `orchestra-accessibility.spec.ts` depends on it.

The opening splash (`apps/desktop/src/renderer/splash`) is the only opening mark: the comet video, at most 960 CSS px
wide (its 1920 px source at 2x), holds its last frame until the app mounts and then fades. Loading screens underneath
are plain `bg-background-base` surfaces marked `data-app-loading`, never a second logo.

## 6. Layout and spacing

Measured at 1920×1200 in the dev app. Spacing values sit on a 2px grid; most gaps are 2, 6, 10, 14 or 20.

| Element | Value |
| --- | --- |
| Shell | inset 12px from the window, radius 16px |
| Panel gutter | 6px between sidebar and main glass, and inside the shell |
| Sidebar | 230px wide, padding 14px 10px 13px, radius 10px |
| Brand block | centered, padding 4px 10px 16px. Lockup 120×40px: the HuGR symbol plus "uGR" (`hugr-lockup-*.svg`, the wordmark's H dropped because the symbol reads as one). Below it the product name "Orchestra", 10px weight 500, uppercase, tracked 0.6em to the lockup's ~110px ink width, with a −0.6em end margin so it stays centered. Compact navigation shows only the 32px symbol. The splash and error screens keep the full 121×32 wordmark |
| Nav item | 31px tall, padding 0 10px, gap 11px, radius 6px, 13px text, 1px between items |
| Nav icon | 16×16px |
| Sidebar active item | gradient fill, 1px inset rim, 3×(row−16px) rounded accent pill inset 3px from the start edge (logical, so RTL follows) |
| Sidebar list | scrolls between the fixed brand and profile card; 8px fade at the top edge, 16px at the bottom, never a hard cut. Padding moved from 16px bottom only to 8px top and 16px bottom, and the 2px top margin on the nav list is gone |
| Home scroll area | 16px fade at the bottom edge when Home owns the scroll; no mask when the compact shell owns it |
| No-repository empty state | a chapter that needs git (Workspaces) shows a `.mx-empty` with a 32px `.mx-mark` branch icon in place of the generic dot, a title, one hint line and an "Open project" button; no action initializes a repository |
| WIP chip and page seal | shown only in dev builds, through `showWip` (`import.meta.env.DEV`); production hides both while the `wip: true` flags stay. The isolated dev app shows them |
| WIP chip (light) | `rgba(28,46,65,.05)` fill, ink `#4f3a14` |
| Light chrome text | toolbar labels, sidebar and tab text `#333c48`, icons ≥3:1 on the brightest glass band |
| Chapter column | `min(1020px, calc(100% - 72px))`, padding 52px top and 72px bottom |
| Chapter header | eyebrow, 4xl title, optional subtitle; primary action top right (`align-items: flex-start`) |
| Card | radius 10px, padding 19px 20px 18px |
| Segmented control | group padding 3px, gap 2px, radius 6px; segments 26px tall, padding 0 11px, 11px text |

## 7. Components

- **Buttons.** Primary: `--mx-primary` fill, white text, one per view. Secondary: no fill until hover, then
  `--orchestra-surface-hover`. Destructive: `--orchestra-danger` text, fill only on confirm.
- **Tabs.** The close button shows only on hover or for the active tab. A single seam between stacked surfaces.
  The active tab is a chrome glass plate (glass tint, border, shadow and filter) inside the strip.
- **Breadcrumb.** The window breadcrumb names built-in views in Title Case, the same words as the sidebar
  (Home, Agents, MCP Dock, Workspaces, Settings).
- **Text areas.** `.mx-field textarea` uses the sans body at md, line height 1.6. Only text areas for code,
  commands, JSON or env values (`spellcheck="false"`) switch to `--mx-mono` at sm, line height 1.65. Shared V2
  fields fit their containing column; labels and descriptions wrap, and focus remains visible in scrollable rows.
- **Panel controls.** Browser and Linux panel toolbars (MCP Dock) use `@orchestra/ui/icon` icons at small size,
  never Unicode arrows or box glyphs. Star toggles and the A-/A+ zoom stay text. Browser fields use the shared
  sans face, with monospace reserved for counters and exact technical values. Active browser tabs retain their
  full bounds with an inset rim; popovers and the find field fit the local panel without changing native view offsets.
- **Home metrics.** Keep chart baselines aligned within each grid row, even when a note wraps. Give dashboard
  header and footer actions a 28px minimum height. Only actionable session rows receive hover/pressed feedback;
  passive model rows do not, and the last row has no redundant bottom divider. Running status must not force
  its session title outside the available width. Ranking cards align at the top and size independently to
  their visible rows, rather than stretching a short model list to match a longer session list.
  On narrow Home surfaces, session titles have up to two lines, running state occupies its own space,
  metadata wraps and exact titles remain available on hover. Model identity is direction-isolated; period
  controls and retry targets retain their readable size.
- **Lean summary.** Four equal tiles (`repeat(4, minmax(0, 1fr))`, gap 24px, top aligned), each value 3xl in
  `--mx-strong` with -0.04em tracking; no divider between tiles. Narrow metrics containers use two columns,
  then one, instead of compressing values. Its empty state is `.mx-empty` stripped of its
  well (no border, fill or shadow) because it already sits in a card. Execution savings keep readable xs labels
  and emphasized tabular values; commands remain monospace and LTR. Clear filters restores search focus,
  table focus stays inset and the history reading column fits the available compact container, rather than the
  full width of a horizontally scrolling table. Table highlights follow the actual row action.
- **Activity monitor.** Keep the sticky filter and tab strip in a single rounded frame, align numerical readings
  with tabular figures and keep worktree identity, paths and metadata on a consistent reading rhythm.
  Scrollable tables draw keyboard focus inside the frame; expanded details and translated recovery/filter labels
  wrap within their own regions, while checkbox controls retain their size.
- **Cards.** No footer divider. Empty states never sit in a hero-number slot. `.mx-card` is a flat
  `--mx-raised` fill with `--mx-card-shadow` (a 1px contact shadow plus a soft 22px drop). Hover
  or focus inside firms the border to `--mx-rim` and swaps the drop for `--mx-pop-shadow`; cards never move.
- **Status chips.** `.mx-badge.good` and `.bad` carry a 5px dot and a 9% wash of their own color, no border.
  Neutral badges keep the `--mx-line` hairline.
- **Empty, error and loading states.** One shared well, `.mx-empty` (`chapters/kit.css`): padding 30px 24px 32px,
  1px solid `--mx-line` hairline, radius lg, a `--mx-soft` top gradient and the highlight rim, centered text. A 30px
  mark (radius md, dot and ring) sits above a `<strong>` title (md, emphasis, 600), then the hint (sm, dim) and at
  most one `.mx-btn` 14px below. `role="alert"` tints border, fill and mark with `--mx-bad`. Never a dashed box.
  Inside a dashboard card (Home) the empty slot is `.home-first`: left-aligned title, 46ch hint, primary button.
- **Chapter header.** Every chapter opens with `MxPage`: eyebrow `{{profile}} · Area` (always the middle dot,
  never a slash), an h1, one short sentence and at most one primary action on the right. Search follows in
  `.mx-toolbar` as `.mx-search` with a placeholder and the same text as `aria-label` (no visible label), the profile
  badge beside it. On WIP chapters the seal sits above the page and the page gives back its height (top padding
  14px), so the eyebrow lands at the same height (117px in the dev app) with or without it.
  Chapters that build their own page (Settings, Workspaces, Agents, the CI/CD library) use the same kit markup:
  `header.mx-heading` holding a `div` with `.mx-eyebrow`, the h1 and the sentence, then the action. The eyebrow
  appears once per view: a breadcrumb shows only on contextual pages, never above a chapter's own eyebrow.
- **Sidebar overflow.** The chapter list scrolls under a fade mask (8px top, 32px bottom) with matching block
  padding, so no entry is clipped flat against the chrome. The decorative mask is disabled while keyboard
  focus is inside the navigation, and bottom padding matches the 32px fade. Composer chips (28px) name a mode in one word; the full
  sentence lives in the picker. Composer text and its placeholder stay inside the editor grid; accessory
  icons do not shrink. Evidence receipts keep tabular numbers, bounded action labels and their existing
  inset-only elevation in virtual rows. Review segments distinguish selection through weight as well as fill.
- **Session reading.** Copy, task and file review actions keep their existing allocated space and become
  visible without hover on touch devices; keyboard focus also reveals them. Reduced-motion mode disables
  their decorative transitions. Composer attachment removal is visible on touch, on card hover or keyboard
  focus; focus also suppresses the attachment scroll fades. Markdown tables and code blocks expose thin native scrolling and remain
  inside the reading column. A code copy control mounts exactly one icon for idle, success or failure,
  retains the same frame, and cannot intercept clicks while invisible. Session title and brief resolve
  their own direction, as does the Composer placeholder, without flipping the surrounding layout.
  The desktop brief aligns to the conversation's leading edge even when its authored text runs in the opposite direction.
  Timeline fades yield to keyboard focus. Error copy controls, attachments, diagnostic locations and task labels use
  direction-aware spacing. Long diagnostic text and question labels wrap without compressing their icons.
  The Read inspection card uses its own available width for the metadata grid. Question and permission
  controls wrap in the footer instead of clipping; keep the actual request/reply contracts unchanged.
  Animated tool counts stay within their digit track even during rapid updates and snap to the correct
  number with reduced motion. The numeric order is isolated from RTL layout, and inactive animation
  layers are hidden from assistive technology. A custom scrollbar fits its actual track, never intercepts
  input while invisible, remains available on touch, and respects reduced-motion keyboard scrolling.
- **Search and transient surfaces.** The command palette uses a shared 8px search/results inset, 12px group
  headings, compact metadata, and 36px-minimum result rows. Inline descriptions use at most 42% of their text
  group, and file directories at most 38% of the path group, preserving space for the actual command or filename.
  Complete labels and file paths remain available on hover; stacked compact descriptions may use the full width.
  At viewport widths up to 640px, compact command/session titles may occupy two 16px lines before clipping;
  secondary descriptions remain one line, and the complete result identity remains available on hover.
  Directory suggestions retain at least 28px per row. Clipped suggestions retain the complete absolute path on
  hover, authored path direction stays isolated, and the current selection wraps within its own scroll region.
  Compact navigation controls wrap without forcing the directory picker wider; loading and failure states use
  their respective accessible status and alert semantics.
  Session tab previews distinguish the primary title from 12px project/path/server metadata. The compact
  navigation drawer has the existing overlay elevation, without adding a new material.
- **Maestro.** A workspace inside the session frame at `?view=maestro`, with the shell navigation available.
  Its header pairs the 48px official portrait with the conversation title and a single primary Back to chat action.
  Session details stay in a secondary popover. Work, Plan, Reviews and Decisions share one 10px-radius surface;
  the wide layout has a 308px record list and a reading pane. Compact layouts show the list or reader with a
  Back to list action. The task or review message leads; agent identity, recorded state and time stay together.
  The conversation and draft remain mounted, inert and visually hidden while the workspace is open, preserving
  scroll geometry. With no active session, the Maestro chapter offers a searchable list of real conversations
  in the selected scope, plus Start a conversation and Configure agents actions. This entry uses the chapter
  kit's 1020px column, eyebrow, 4xl title and description, regular `.mx-btn` controls, `.mx-search` and `.mx-card`.
  Its card footer has no divider or independent fill. Within the session workspace, tabs, list headings and the
  reader share 20px inner gutters; controls use the kit's 30px height and sm radius. Session details use float glass.
  Reader titles use a 1.3 line height, reasons use a quiet rounded inset with a leading rule, and timestamps use
  tabular figures. Disclosure summaries keep an inset focus outline and avoid clipping long evidence labels.
- **Agents.** Preserve the approved dark desktop directory composition. Below its split-layout breakpoint,
  a profile replaces the directory with one Back action and the project context. The 56px portrait, 20px name,
  role and ownership form one identity block. Four configuration facts use two columns where space permits;
  capabilities follow in compact groups on the same 20px column gap and content gutters. Light mode uses the
  shared text and card-shadow tokens. Only an explicitly opened profile is marked as the current route;
  the default desktop preview uses a separate visual selection without claiming navigation state. Compact roster
  rows use 10px vertical padding and 2px internal text gaps while retaining 40px portraits and existing type.
  Compact profile tabs leave 16px before the next content group. Selected tabs use
  stronger type, metadata wraps within its column, and long capability tags and prompt content stay bounded.
- **Capability catalogs.** Tools and Toolkit use compact, bounded cards inside the existing profile surface,
  with shared lg radius, content fills and card shadows; there is no extra glass layer. A tool’s exact identifier
  and short purpose lead, and an explicit disclosure reveals the full description. Toolkit separates identity,
  observed installation state and metadata, with filtering by the role returned by the server. Skill trees use
  separate packaged/catalog groups and visible parent/child indentation; descriptions and loading conditions open
  on demand. Search retains matching ancestors. Active inventory filters carry stronger type, while long error
  actions, translated filters and result counts wrap. Nested skill indentation becomes tighter in the compact profile.
  At profile widths up to 440px, child counts remain visible below branch labels rather than competing for title
  width. Tools disclosure chevrons mirror closed in RTL and point down when expanded in either direction;
  Toolkit identity, status and link icons retain their own alignment.
  At resource widths up to 620px, tool summaries use a 78px minimum and 14px vertical padding, with full
  expansion still available; Toolkit cards use 16px padding. The compact capability panel uses a single
  16px gap after its tab strip, not a second redundant bottom margin. Content wraps in compact windows, focus stays inside the surface,
  and no origin, installed state or runtime readiness is inferred from an opaque tool name. The Skills library
  uses the same card rhythm and source filters, with a reading view before editing and exact source available.
  Directory identities and skill headings use the emphasis face, with wrapped metadata and consistent counts.
  The RAG source inventory and Guardrails findings retain their existing scroll owners and virtual row sizes;
  source and error descriptions wrap, and financial receipts emphasize amounts with tabular figures.
  Guardrails filename cells preserve the basename before the directory, with ellipsis for unusually long
  basenames; the full path remains in its existing title. Rule paths and approval tags wrap within the card.
  RAG trace metadata and Activity Docker provenance cap the label column at 45% to keep the value readable;
  RAG trace metadata stacks below 380px and compact form actions wrap. Lean item labels and preserve badges
  may wrap without displacing numeric columns or changing their values.
  Wallpaper and palette pickers use the same selected-tile treatment and bounded labels.
- **Dialogs.** Float glass over the scrim, radius xl, title 2xl. The head is flat, the foot a
  `--mx-soft` wash, and the frame sits on `--mx-shadow` with no glint. The head's close icon is a 28px rounded
  square (radius sm, `--mx-dim`, `--mx-soft` on hover), so its focus ring is not a tight box around the glyph.
  Long titles and descriptions wrap, paired form columns use zero-minimum tracks and stack in narrow windows,
  and action rows wrap without clipping. Avoid fading actual form fields at scroll boundaries. Direct native
  dialogs and simple editors, including Agents, Actions and Relay, support a single scroll flow in very short
  viewports. Shared V2 dialog frames are bounded by viewport dimensions.
  Actions uses the standard 2xl dialog title and xl radius; dialog legends, detail tabs, library filters and
  execution metadata follow the shared emphasis and reading scales. Inbox's catalog drops columns earlier
  rather than squeezing source labels. Preserve each dialog's existing close, submit and focus-return behavior.
- **Control feedback.** Enabled secondary controls use the shared pressed overlay or inset depth rather than
  translating their box. Selected colors and status markers remain distinguishable; disabled actions do not
  gain an interactive hover. Use the shared accent focus ring, drawn inward on clipped collection rows and
  compact menus. Preserve primary fills and readable labels while pressing. Shared toolbar and empty-state
  actions wrap long labels without squeezing their icons; disabled toggles and menu items share the same
  feedback for native and ARIA-disabled states. Legacy menus and select options use a 28px minimum row,
  bounded scrolling and readable secondary descriptions. Legacy button icons retain their intrinsic size,
  secondary presses use inset depth, and progress labels and numerical values have separate emphasis.
  Dialogs, popovers and notifications keep long copy and close controls inside their available width.
  V2 model menus and file-tree rows retain their 28px virtual row contract; tree icons keep their intrinsic
  width and selection gains an inset rim rather than a geometry change. Filtered file results prioritize the
  filename over its directory; even a filename longer than the available row truncates within its reading
  width. Full paths remain available on hover. Row insets follow the interface direction, while the path
  itself preserves its directory/filename order and isolates each text segment. File-tree chevrons and resize
  affordances respect reduced motion. Tab close actions share hover, pressed, disabled and keyboard
  feedback; the tab strip's decorative rule never intercepts a pointer. Line-comment editors use a
  direction-isolated path in mention suggestions, bounded scroll, and a visible input caret. Mention rows preserve
  filename emphasis and expose the full path on hover. Environment-key rows preserve their compact geometry and
  expose the complete key on hover; values never appear in hover titles.
  Settings uses the same solid reading plane as operational tables: permission descriptions remain readable,
  the selected section has an inset rim, and long server descriptions and model search statuses wrap.
  Clearing the server or model search restores focus to the existing input. Server names and usernames isolate
  their own text direction. Recovery messages wrap beside a nonshrinking retry button, and search status
  announcements remain available to assistive technology.
  Review's sidebar scroll fades yield to keyboard focus; its empty views use viewport-bounded bottom
  spacing. The Open file preview uses a 24px icon, a 14px emphasized title and a 13px secondary instruction
  within the actual preview width, without remounting or resizing the file-tree sidebar. V2 tool errors retain a leading rule in either reading direction, and long error details wrap.
  Titlebar fades never obscure keyboard focus. Legacy tab wrappers also keep an inward focus outline,
  and their sticky fades yield while a tab is keyboard-focused. Project and user avatars keep the
  original frame and return to a grapheme-aware initial if an image fails; the unread dot and its
  knockout use the inline-end corner in either direction. Progress rings and text reveals respect
  reduced motion, while text shimmer remains legible with system forced colors. Legacy context menus,
  dropdowns, popovers and hover cards also disable entrance/exit animations under reduced motion.
  Expanded context submenus retain their keyboard outline. Sticky list-header fades yield to focused descendants.
  Read-only, invalid and disabled legacy fields keep their own interaction feedback; inline editing retains a visible
  keyboard outline. Indeterminate progress follows the reading direction, with motion removed when requested.
  Segmented arrow keys follow the visual direction, skip disabled options, and move focus without changing selection.
  Desktop menus bound their width to the viewport, wrap translated labels and shortcut text, and use logical
  spacing for submenu arrows and shortcut columns. No new global palette or shell material.
- **Operational reading planes.** CI/CD, MCP, Schedule, Workspaces, Skills and Providers cards use a local
  mix of 65% modal and 35% raised fill; CI/CD, ENV, Shortcuts and Providers tables use the same fill and
  existing card shadow. This keeps details legible over wallpaper, without changing Atlas or Relay canvas
  geometry or adding another blur. The embedded CI/CD page has a smaller local heading, a 24px gap before
  its repository workflow section, a separate source table and monospace commands. Filtered CI inventory
  keeps loading and read failures visible and announces an empty result only after both result sources are known.
  CI/CD, ENV and Shortcuts Clear actions restore the input focus. At inventory widths up to 420px,
  ENV keys and masked values have a full identity row above three equal 36px-minimum action targets;
  Shortcut labels similarly occupy a full row, followed by wrapping keycaps and a 36px-minimum Edit control.
  These layout changes do not modify keybindings, environment value masking or pipeline execution. MCP action footers
  have a hairline; Workspace selection uses an accent rim in addition to the actual Active badge.
  Schedule groups the next run and timezone/history in one recessed reading region; task search restores
  focus when cleared, and loading, empty and failure states announce their actual meaning. Recorded run
  details keep their own scroll region. Providers search covers connected and popular results without a
  contradictory empty state, with a reachable Clear action across both the chapter and Settings.
  Compact Workspaces cards use equal 36px-minimum action targets, stacking only below 260px of catalog width.
  Skill source filters
  share one frame, and selected source remains the only pressed filter.
  At catalog widths up to 600px, Skill source filters use two equal columns and a 36px minimum target.
  Clearing Skill filters or MCP search restores focus to the existing search field. MCP card actions, retry
  buttons and profile identity remain bounded; authored skill descriptions and MCP error detail retain their direction.
- **Knowledge and workflow reading.** Atlas source identity, fact and relationship readers retain the
  existing map geometry; labels, long source paths, evidence and saved-query controls use bounded reading
  columns and the shared emphasis face. Genesis and reading-library lists keep their source identity and
  selected filter distinguishable. Actions source tools and resource metadata use the same reading scale.
  Source actions and long workflow labels remain contained, including in compact views; job inspector metadata
  uses bounded label columns so the recorded value remains readable.
  Relay receipts, findings, authoring disclosures and key/value tables keep readable titles, wrapped
  evidence and tabular numbers. Empty editor columns use a quiet solid border instead of a dashed frame.
  Dock's native view geometry remains unchanged; menu text, error copy and field carets follow the
  same reading and feedback rules.
- **Reading direction and focus.** Agent descriptions resolve their direction from their own text, matching
  profile content; the directory retains the surrounding navigation direction. Home and Agent scroll
  fades are disabled while a keyboard-focused descendant is present, so the decoration cannot hide focus.
- **Row actions.** In a dense list (Flight Engineer meeting detail) a row's text actions fade in on hover or
  focus-within through opacity. They stay in the DOM and keyboard reachable, and stay visible on devices without
  hover. Relay's concealed step actions also stay keyboard reachable but do not intercept pointer input until revealed.
  A state chip never repeats the value a segmented control on the same row already shows.
- **Board reading.** Lane counts and receipts use tabular figures. Project tiles may shrink below 280px in narrow
  containers, while issue headers and actions retain wrapping labels. The issue action menu uses the shared
  popover elevation and a bounded scroll region. Execution totals use xl emphasis; discussion dates, excerpts
  and document tables remain subordinate to the author's identity and content. Discussion metadata wraps,
  budget amounts keep a bounded column, proof and settings fields do not expand their containing sheets,
  and execution tabs wrap long labels without pushing the issue panel beyond its available width.
- **Flight Engineer.** Selected meeting navigation is emphasized without new colors. Permission options keep a
  clear selected/disabled distinction, elapsed time and audio readings use tabular figures, and destructive
  recovery confirmation uses a quiet inset frame distinct from routine actions. Long settings and receipt values
  wrap rather than displacing controls. Permission legends and keycaps remain bounded by the available width.
  Recording-state colors and actions remain unchanged. The desktop live overlay retains its 600px width and 52px
  header: long meeting titles truncate before fixed controls, and long answers, errors, owners and follow-up text
  wrap inside the reading plane. Quick actions and error controls wrap without squeezing their icons. The disconnected
  server screen uses shared buttons, a bounded recovery form, direction-isolated server names and visible keyboard focus.
- **Inbox.** A standalone primary destination at `/orchestra/inbox`, not a meeting tab. The chapter column is
  at most 1240px, with 28px top / 24px bottom padding. Labeled Customize and Sources actions belong to the page header.
  One framed workbench contains the navigation, search/filter row, a 380px attention list and the reader, separated
  by hairlines. At 1000px container width the list is 320px and pane padding 24px; below 740px the three view
  choices all fit, search spans its own row, and the list or selected reader appears. An opened compact reader
  hides the navigation controls until Back returns to the list. Opening moves keyboard focus to Back only when
  the originating row is hidden; returning restores focus to that row. The reader toolbar stays visible while reading.
  Attention rows are inset, with 12px block padding (8px compact), a 36px leading identity and a quiet selected
  fill/rim. Messages use circular initials and a small provider mark; notifications use a square provider well.
  The detail header uses a 42px identity, the reader is capped at 760px and body copy at 68ch.
  The item pane shows only the ingested snippet, never conversation history.
  Everything / Messages / Notifications are event-kind filters; Needs you / All items is an independent attention
  filter. A provider can contribute both kinds. Contacts are neither messages nor notifications. Tab counts follow
  source and search filters. Active filters use stronger type; previews use line clamping rather than a horizontal
  fade so text remains readable in either direction. Metadata uses tabular figures and source labels wrap.
  The sender remains a single ellipsized line with its complete name available on hover. Subjects occupy at most
  two list lines, with the full subject on hover and in the reader. Sender names,
  authored snippets, titles and confirmation values isolate their own direction. Translated view labels may wrap
  within the view group; the compact layout has three equal columns, with wrapping labels above a shared
  counter baseline. Loading, empty, filtered and error states use one restrained icon well and heading rhythm.
  Confirmation labels occupy at most 35% of the metadata grid. The search field owns the compact filter row.
  The next-move panel is a quiet inset card; the primary action occupies the first full row in compact reading,
  with balanced secondary actions below. Composer and confirmation use separate heading, text and action regions.
  Compact composer actions use the same two-column rhythm with a full-width review action, full-width edit/send
  confirmation actions and an inset full-width origin-draft action. At 320px container width or less the action grid
  stacks; compact action targets are at least 40px tall. The privacy mark retains its size next to wrapping text.
  Messages foreground the person, circular initials and the reply. Notifications foreground
  the event title (24px), affected work, a square 42px event mark, and one contextual primary action: review PR/MR,
  inspect checks/pipeline, open issue/card/decision/deliverable, view release, or watch video. The source-aware primary
  action can also be an item-id handoff for a known commitment; the Board, channel updates, calendar and contact doors
  never offer a handoff. The source catalog is at most 780px, in three columns (two below 640px, one below 420px),
  grouped into conversations, work, updates and external contacts. Each card describes provider capabilities and
  restrictions; choosing a preview card filters samples, never connects an account.
  Quick actions, preferred next move, density and previews are local presentation preferences, grouped into
  quiet settings panels. Credentials live behind Sources, not on the inbox canvas. Source rows keep observed
  connection states separate from identity. The 920px Sources workbench pairs the scrollable provider directory
  with the selected credential and collection configuration. Below 650px of dialog space the two columns stack
  and the directory has a shorter scroll window. A failed status read is not evidence of disconnection;
  an explicit Retry reloads the observed account status without changing credentials. Reply opens a composer,
  review freezes text and recipient, and only a
  second explicit click sends. No fabricated priorities, timestamps, unread counts or connected-source claims.
  `?preview=inbox` is development-only: fixtures and richer event metadata do not extend the storage/API contract;
  preview sends, drafts and triage never call inbox routes. Newly proposed integrations remain mock-only.
   The information architecture stays fixed. On 2026-11-06 the owner rejected the overly transparent, flat finish
   and requested density, volume and a visibly floating modal; the earlier visual approval is superseded.
   The split frame now has a 90% `--mx-modal` content fill over the existing chrome plate, without another blur.
   Its list well mixes 64% modal with the existing surface; selection fades from `--mx-enabled` into `--mx-soft`.
   A contact shadow (2px/4px) and broad 18px/42px shadow with -14px spread separate the frame from the canvas.
   The reading pane retains a tonal wash and the next-action area one seam rather than another bordered box.
   Catalog cards use the Board's lg radius, 18px/16px padding, 12px gaps and denser tonal fill. Source-account
   choices use the same raised material with 8px gaps. A local top rim (12% text dark, 94% float white light),
   inset lower shade and two drop-shadow scales give the cards thickness; hover broadens the drop without
   movement or another backdrop filter. Source glyphs
  have no nested square frames: catalog marks are 28px with 22px glyphs; list marks retain 22px. Brand silhouettes
  are bundled locally from Simple Icons (CC0), not approximated with generic symbols or downloaded at runtime.
  Header Sources and Customize are icon-only 34px controls with localized accessible names and tooltips, quiet
   until hover. Dialogs retain Orchestra's shared float blur (40px) and scrim, xl radius and a denser local fill:
   dark top 92% modal / 8% text, bottom 96% modal / 4% transparent; light top uses the existing 98% float surface.
   Contact (4px/8px), mid (24px/64px) and broad (48px/100px) shadows plus upper/lower edge lighting establish
   a distinct floating plane. Height is capped at min(820px, viewport minus 96px) to leave visible separation
   around the modal; its body scrolls and footer remains available. This overrides DialogV2's generic frame.
   A 12px bottom fade finishes the body. No global glass/shadow token or blur architecture is changed; palette
   output is regenerated from the source stylesheet, never edited by hand.
- **Relay editors.** Workflows and Hooks use the same neutral canvas and keep independent Canvas/List
  preferences. The owner approved a local matte-metal treatment for their nodes on 2026-12-02: a quiet tonal
  face, a short inset edge and a 3px lower thickness over contact and ambient shadows. This is a local content
  treatment; global chrome and float glass remain unchanged. The dark face uses `--cv-node-top` #414247,
  `--cv-node-mid` #34363a and `--cv-node-bottom` #292b2f over `--cv-field` #1c1d20. Light uses #fff,
  #ededf0 and #d9dbe0 over #eeeeef. No green material cast or luminous edge.
  Tiles are 104px, with xl radius (16px), 44px solid glyphs and labels outside. Glyph roles are blue for
  Context/triggers (#8eb5e8 dark, #275a98 light), violet for agent work (#ada0df / #7151a4) and amber for
  checkpoints/decisions (#d4b079 / #895b1b). Wires are neutral 3px curves (3.5px selected), with a small
  midpoint direction arrow and a 20px invisible hit area. Input ports are 12×18px and output ports 14px.
  Phase frames have a thin neutral border, a faint fill and a 44px header; no ordinal badge, header band,
  divider or floating shadow. Context placed above its receiver keeps its real connection and uses bottom/top
  ports; its label sits above the tile, with 132px frame headroom instead of the usual 88px.
  The dotted field has a 22px world grid. Document coordinates retain their original meaning through a
  reversible ×1.75 horizontal / ×2 vertical projection. Opening a saved graph never rearranges or saves it.
  New template copies arrange neighbouring work steps 168 document units apart and Context 116 units above
  the receiving step when they share a phase. Context from another phase keeps its own segment. Workflows remain a linear sequence; Hooks retain their actual branches.
  Only the glyph shifts 1px on hover/press over the base 180ms transition. A 2.4s status pulse is reserved
  for an observed running step. Idle nodes, historical outcomes and wires do not imply execution; reduced
  motion disables all Relay canvas transitions and animations, including pseudo-elements.
  List uses the existing content material, visible context on its receiving step, compact goal/retry settings,
  quiet phase divisions and When/If/Then rule sections. Plan step headings use the emphasis face; budgets
  and step metadata use tabular figures, while long context and hook-status actions wrap inside the card.
  Compact hook ordering dedicates the first row to the ordinal and full name, with state and 36px move controls
  in the second row. Compact rule conditions retain a 36px removal control aligned with the editable pattern;
  long action labels wrap rather than displace their icons.
  Existing responsive Outline/Inspector panels, keyboard actions, validation, simulation and persistence
  contracts remain in force.
- **Integrations.** Account/provider labels lead, with a separate exact LTR technical ID and unchanged
  pressed/verification semantics. Action groups wrap, including authorization Cancel/Apply, and compact
  controls retain 36px minimum targets. Dialog headers contain long titles without clipping the close action.
- **Plugins.** Keep search and its recovery action reachable in compact widths, restoring input focus when
  cleared. A positive behavior badge is reserved for instructions confirmed active by the server; locally saved
  or enabled instructions retain a neutral state. Application receipts use the shared soft surface with a
  wrapping message and a separate Retry action. Authored behavior descriptions keep their own direction.
- **Focus.** A visible ring in `--orchestra-accent` on every interactive element (`hit-areas.spec.ts` pins it).
- **Clipping.** Anything cut off gets a fade mask, never a hard edge.

### 7.1 Atlas reading and preparation

This section records the implemented anatomy and local material vocabulary of Atlas, including the
2026-12-07 polish. The owner's [2026-12-05 visual acceptance](../../../../docs/specs/atlas-2/execution/OWNER-VISUAL-ACCEPTANCE-2026-12-05.md)
belongs to the Cartography with reader delivery. Subsequent changes keep their own source-bound captures,
interaction regressions and reviews; the [current execution record](../../../../docs/specs/atlas-2/execution/CURRENT.md)
preserves the scope and limits of each qualification.

Atlas uses a calm canvas, a dense main reading surface, a quieter context well and recessed evidence. Apply
`--mx-card-shadow` to the complete working object: Memory's frame, an Activity record, the Ownership document
or the preparation decision. Interactive records can use `--mx-rim` and `--mx-pop-shadow` on focus-within.
Keep shadows clear of adjacent content; internal metadata groups use fill, spacing and hairlines. These are
local content treatments derived from existing tokens, with no additional backdrop filter or global palette.

The visual craft follow-up applies the same elevation to query composition and results, operational cards,
and selected agents, tasks, flow steps, proposal elements, screen and impact entries. An unselected list
entry remains flat. Library cards lift on hover or keyboard focus and settle on press; passive context wells
do not lift. Facts distinguish recorded candidate, held, drifted and retired states with quiet compact
badges while ordinary authority labels remain text. Activity uses quiet chips only for actual active filters.
Icon wells use the shared soft face and an inset hairline. Search uses one clear focus outline around the
control; clipped evidence disclosures draw their ring inward. Preserve the existing map geometry, viewport
breakpoints, semantic identities and action order. No decorative glows, new palette or nested glass.

The next reading pass gives primary headings and fact/checkpoint identities the shared emphasis face,
keeps metadata on a 1.4–1.5 line-height scale, and uses tabular figures for counts. Long source references,
translation text, filters, scope disclosures and review controls stay inside their available reading width.
Provenance entries use a quiet rounded inset; authoring dialogs keep the existing dimensions and focus trap.
No map node, port, route, camera, or persistence geometry is changed.
The micro-polish pass makes enabled Knowledge, Memory and Screens controls acknowledge a pointer press
with the existing pressed overlay; persistent selection keeps its depth and remains tied to the selected
record. Full-width task, dependency and saved-reading rows use an inward keyboard focus ring. None of
these states changes the box dimensions or the action order.

| Local tokens | Owner and concrete values | Material role |
| --- | --- | --- |
| `--atm-*` | `chapters/atlas/v2/knowledge-memory.css`: spacing 4/6/8/12/16/20/24px, 40px desktop and 44px touch controls, 28px avatars, 288px task list, 248px minimum agent group and 600px maximum; 1px line, 2px focus with 3px offset. | `--atm-surface` mixes 90% `--mx-modal` with `--mx-raised`; `--atm-list-surface` mixes 64% modal with `--mx-soft`. One frame contains selection and reading. |
| `--atk-*` | `chapters/atlas/v2/knowledge-operations.css`: 20px record padding, 16px between records, 28px between sections, 12/10/6px content/inline/tight gaps; 32px marks with 20px icons, 38px controls, 140px context labels and a 76ch reading limit. | `--atk-record-fill` mixes 94% modal with raised; `--atk-record-shadow` aliases the shared card shadow. Evidence and filters use `--mx-soft`. |
| `--ato-*` | `chapters/atlas/v2/ownership.css`: 8/12px small/content gaps, 20px context padding, 24px section gaps, 28px document padding, 320px action and 280px context columns, 1px hairline. | `--ato-paper` mixes 94% modal with raised; `--ato-context` mixes 68% modal with soft. The document has the principal elevation. |
| `--ath-*` | `chapters/atlas/v2/host-preparation.css`: 24px stage marks, 14px inset, 20px groups, 12/8/4px section/compact/small gaps, 36px controls, 1px hairline and 2px focus. | `--ath-content` mixes 92% modal with raised. Review disclosures are quiet; the decision has the card shadow. |
| `--athome-*` | `chapters/atlas/v2/home.css`: 28px top/section spacing, shared 16–32px gutter, 12px gaps, 18px inset, 38px desktop and 44px touch search controls. Narrow reading uses 24px titles, 16px card inset and 6/8px tight/small gaps; title tracking is −0.025em. | `--athome-surface` mixes 92% modal with raised in light and 96% modal with strong in dark, separating goals and guidance from the page. Search and cards reuse the shared contact/ambient shadow. |
| `--atr-*` | `chapters/atlas/reading/reading.css`: 12px gaps, 6px tight gaps, 18px inset, 24px sections, 36px desktop/44px touch controls, 36px orientation mark, 70ch reading limit and 1px hairline. | `--atr-surface` mixes 92% modal with raised; its hover mixes 4% blue into that face. Result and source-reference cards retain their inset independently from flat reader rows. |
| `--atw-*` | `chapters/atlas/v2/workspace.css`: 16–32px responsive gutter, 1240px page maximum, 24px sections, 12px control gaps; context bar 54px minimum height, 8px inset, 14px gaps, 360px target label and 440px target disclosure maximum. | Workspace geometry, context identity and retained panel composition. The bar uses modal fill; panel headers mix 97% modal with strong. Exact targets remain available in their disclosure. |
| `--atv-*` reading | `chapters/atlas/v2/atlas-v2.css`: 360px reader; 4/8/12/16/20/24px local spacing, 36px desktop and 44px touch controls, 20px reader title, 16px purpose and 14px body; confidence uses 12px gaps and 4px field gaps. | The reader uses modal fill and shared contact/ambient shadow. A 97% modal / 3% strong tonal well groups references; inner sections use spacing rather than a stack of outlined cards. Authority, authoring, freshness and proof remain separate. |
| `--atmap-*` camera | `chapters/atlas/v2/explorer-map.css`: 360px wide reader, 32px icon marks with 16px glyphs, 36px controls (44px touch), 24px grid, 1px border, 2px focus, 2px normal and 2.5px active wires. Nodes retain 240 world units so routing and measured bounds agree. | Modal node faces retain card elevation on hover, with a 34% strong outline. Control rest/hover/press mix 3/6/9% strong with modal. Grid dots use 7% strong on transparency; semantic wires use 60% strong mixed with modal. These token mixtures inherit the installed palette and require rendered light/dark verification. |

Keep these namespaces local to their surfaces. Reuse shared font, radius, color and motion roles; local
geometry is not a new application-wide scale. Long paths and identifiers wrap or remain available in an
explicit disclosure. A short display name never replaces an object's full identity.

Overview, guided paths, proposals and query workspaces share the frame gutter. Secondary reading groups
use the existing 24px section rhythm, with 12px path/status metadata. Discovery headings use the shared
font-size roles and adapt to the Atlas container. Genesis evidence labels take at most 42% of the metadata grid;
its compact layout stacks labels over values. Question actions and answer details wrap without reducing checkbox size.
Screens use adaptive directory columns with a 200px preferred minimum, a full-width empty state, and bounded scrolling.
The perspective bar retains horizontal navigation, but no individual translated label exceeds its visible width.
Scrollable step and proposal navigation draws focus inside
the selected row's bounds. Result recovery keeps search focus and the investigation identity; an empty
fact collection offers no filter reset until a filter is active.

**Memory.** Agent selection and Project/Task choice share one control region above the reading. Below 520px, a compact selected-agent control opens the existing choices; choosing an agent returns focus to that control. The Project/Task choice remains visible. Desktop task
memory pairs a list with the reader. The selected record leads with agent, task, checkpoint and **Stopped at**,
then the historical-record explanation and continuation actions. The task heading uses 20px, the stopping
point 16px, and supporting labels the existing metadata scale. Checkpoint history is a disclosure; attempted
work, failures and lesson are named groups; Recorded origin follows the content. Preserve exact checkpoint
selection and its native identity. Project memory separates rules, proposals and PR history. Empty task memory
offers project memory or another agent; an empty filtered result offers Clear search. Neither promises to create
a checkpoint. An empty PR history stays compact.

The first memory actions are **Preview this checkpoint** and **Preview current memory**. Keep the stopping point and primary preview action in the initial 390px reading. **Open Activity** is a persistent local action; task-related records preserve the actual agent/task filters. The original-language disclosure identifies recorded text without guessing its language or translating evidence in place. Escape closes the compact agent choices and returns focus to their toggle.

Optional translation lives inside that disclosure. Require an explicit model, destination language and request; explain the temporary session and its configured start actions. Render the translation separately, retaining the original text and source identity. Label the submitted-text SHA-256 distinctly from native evidence digests. Cancel returns focus to the persistent retry control; a source, project, model or language change invalidates the result. Never write generated translation back as fact or memory.

**Activity.** Categories and filters share a tool area. Below 600px, the filter summary shows the active-filter count and opens the existing controls without resetting their values. Each record reads in this order: identity and time,
result and reason, contextual session/paths/scope, available actions, then receipt or origin. Delivery records
label recorded work, decisions, trade-offs, risks and open items only when supplied. Date presentation is
localized with UTC stated; the original timestamp remains in the time element's title. Preserve each source's
native ordering and sequence; do not manufacture a merged chronology across independent streams. The action
that opens an operation only loads its recorded request and result. Reconciliation belongs to the preparation
panel and can resend the original intent; its effect must be explained beside that action.

Show the active filter values outside the collapsed controls. Filtered empty states name the mismatch and offer a direct Clear filters action with focus return; they do not declare the source empty. Use recorded agent names when supplied and retain exact IDs where names are unavailable.

**Ownership.** Lead with object type, short name and scope selector; keep the complete path and territory controls in **Full scope path and settings**, then document purpose and
**Prepare local files**. The primary document uses a 20px title, 16px lead and 14px body. Declared responsibility,
policy access and relations occupy a compact supporting column; document evidence follows below. Keep each
source identifiable and reachable. Declared responsibility does not grant permission. Local materialization,
Git publication and delivery to an agent retain separate labels, actions and evidence. Territory management
keeps its existing permission condition. The workspace's context action is secondary on this view.

The document keeps an authored summary visible when it differs from the full scope identity, with its real source link directly beside that reading. The initially closed **Document source** disclosure holds a duplicate technical scope identity or missing-summary explanation, not the only route to provenance. The first substantive rule precedes the authority-tier explanation. At the 620px container breakpoint the repeated document heading remains at least 16px; rule text and source-authored content remain unchanged. Initial-reading evidence measures the actual rule claim before any capture adjustment, never the repeated path.

**Code of this section** opens an independently identified section investigation. Only observed literal imports, component use and adapter calls in the selected project's files establish the displayed chain. Captured current source carries its digest and remains distinct from catalogue revision and installed-runtime evidence. **About local files** holds the longer explanation beneath the direct actions.

**Preparation.** Show target and state before and after preview creation. Pair the short name with the exact
path or task identity; show the receiving agent when a prepared context supplies one. Order the remainder as
prepared content/files, reading limitations, then execution options, effect and action. Ownership files state
Create or Replace before expansion; the filename precedes its complete path, and file contents precede their nested hash disclosure. The active stage has the strongest stage emphasis. The prepared prompt opens with its actual content available for review; its disclosure can be collapsed. Sources and identity follows the decision/result. These disclosures preserve exact
content. Reading limits identify the source reading and disclose its original details; they are separate from the operation result. A completed stage requires its recorded outcome. Place refusal and uncertain-result feedback near
the relevant action. The header offers **View next action**, which moves focus to the existing decision group. A restored refusal stays with that group. Close preserves the retained draft; Discard preview remains a separate transition. Confirmed-result notes explain that written files remain and created sessions are neither deleted nor stopped.

The decision includes **Destination and effect**: project, exact target, supplied agent and create/replace file counts with links to the existing file review. Show the essential refusal reason and first detail directly; collapse only additional technical details. A known rejected admission gets an explicit review-before-retry label, while an uncertain result retains reconciliation of the same intent.

**Entry, Library and facts.** The simple Atlas entry opens Library; Overview remains available in the primary
navigation, and the Library orientation link leads there and to the existing guided paths. Prepare context retains
its full label in narrow windows and explains that it previews a new session's content; it is secondary on Overview
and Ownership and while a preparation is open. The overview search describes its active corpus: text in Library documents,
observations and source paths, or code names, paths and recorded purposes when Library knowledge is unavailable.
Ask a question has its own action. An observation keeps its document title beside the text. Facts label authority,
authoring state, source freshness and recorded proof separately; known authoring states have human labels with the
original code visible below. Candidate lifecycle stays visible. Fresh sources do not imply proof. Map fact and
relationship counts explain their respective populations. Selecting an object preserves the context target;
the inspector and target disclosure state this distinction and expose the exact identities.

**Code map.** Map is a stable world with a separate camera, not a set of independently scrolling columns. Initial reading starts at scale 1. Names use 16px, purpose 14px and metadata 12px before an explicit overview transformation. Overview is a deliberate framing action; **Return to reading** restores the readable scale. Background drag and wheel move the camera; Ctrl/Meta-wheel zooms around the pointer. Reading panes and controls remain in screen space. Geometry measures actual cards, so longer names and translated text do not collide with routed relationships. Hover changes border/shadow without translating a card or its ports.

Long and returning dependencies use one broad quadratic arch with diagonal departure and arrival from upper side ports facing the opposite endpoint. The curve changes height throughout the span, with clearance derived from the actual intervening cards; it has no imposed vertical flanks or flat overhead corridor. Self-links use a compact lateral cubic loop. Component and world bounds include the actual curve extrema and retain the margin, column positions, card widths and normal reading scale. Card bodies have a solid raised surface, a framed icon and a separated metadata footer. The dark body is slightly lighter than the stage; depth uses the existing physical shadow tokens.

The whole node is a single object-inspection action. A directory enters its scope through the explicit action in the reader. Related endpoints remain distinguishable from the selected object; keyboard focus adds a separated outline whose screen thickness is compensated for camera scale. Ports mark the actual rendered endpoints and do not suggest connection editing. Outgoing ports carry the source color; incoming ports remain neutral. Visible relationship strokes remain non-scaling; the broader pointer hit path is continuous and compensated separately, including between visible dashes. Ambiguous overlapping hits open a textual relationship chooser instead of silently selecting one. Keyboard navigation offers a predictable object sequence and a direct entry to the selected reader outside the transformed world.

Each projected source identity owns a stable combination of one of three existing theme colors and a solid, dashed, dotted or dash-dot pattern. Destinations, input order, page, detail and selection do not choose its style. A small sample appears in the source card footer and beside dependency origins in the Relationships panel; containment has no map-wire sample. Styles are finite, decorative reading aids and carry no authority, coverage, trust or native-provenance meaning. Object names, full paths and the relationship inspector remain the identity contract.

Selected and hovered strokes receive a narrow stage-colored underlay to separate crossings, while retaining their source color and pattern. Selected relationships retain priority within the rendering limit and paint last. The underlay shares the exact route and has no pointer action; it narrows in a reduced overview to avoid erasing nearby paths. Arrowheads stay solid and inherit the source stroke color. Camera controls keep zoom, fit and focus together, followed by a full-width return-to-reading action only when the camera is reduced.

The toolbar groups Map/List, an explicitly scoped search, and quieter display options. The scope note names the fields and local corpus; a separate action can broaden to repository search. At narrow widths search receives its own toolbar row. Camera and footer share a wrapping dock that reserves their actual width, including when an external panel narrows the map. Relationship coverage remains visible outside the guide and beside relationship counts in the reader; longer explanations stay in its upward disclosure. The guide fits the map container rather than the browser width. Escape closes transient guides and restores their trigger. Ancestor breadcrumbs remain available through their disclosure. The global navigation preference is never changed to make the map fit.

Selecting a visible object again preserves camera, tab and reading scroll. Selecting another object performs only the necessary reveal; explicit inspection transfers focus to the reader heading. Camera identity is scope, presentation and read revision; reader identity is object, manifest and Git revision. Workspace-owned caches preserve both through source/fact investigation, directory return and navigation detours. Back restores the originating list/search/map and a visible connected trigger. Focus restoration never uses an unrelated object just because it is first in the DOM. Larger graphs remain bounded and paginated; framing does not need to show every object at a miniature scale.

At an effective Explorer width of at least 928px, a selected reader uses a solid 360px surface alongside the map's usable field. The camera treats the reader and toolbar as occluders. Below that effective width, the selected reader occupies the Explorer area, the map is hidden and inert, and an explicit return names Map, List or the search results. This is based on the measured Explorer container, including the actual global sidebar width. There is no automatic 264px reader. The reader header provides a stable exit; one scroll contains identity, tabs, reading sections and the final action, so long names and an open identity cannot consume a separately bounded heading or cover the last control.

The reading order is object identity, recorded purpose with its existing SourceLink, relationships, additional sources, fact records, responsibility and work context. Missing purpose stays short and offers a recorded code reference only when one exists. Source labels distinguish code, knowledge, responsibility, policy and manifest references. Internal reference actions use internal-reading icons. All four native confidence dimensions remain independently labeled in fact records. Selecting an object leaves preparation unchanged; changing the preparation target explicitly returns focus to the persistent, visible work-context heading. Impact and question actions belong at the end of the reading. Unsupported actions have a nearby visible explanation.

List and search use full-width rows with their own layout, ordered scope contents before external consumers and dependencies. List sections participate in natural document flow inside one outer scroll; their content defines their height. Identity, a useful path, purpose and metadata remain comparable at reading scale. They do not inherit map transforms, tiny node action buttons or compressed three-lane geometry. Long labels wrap and rows grow; the complete identity remains available in the reader. A path required to distinguish repeated map titles stays visible at every semantic density and contributes to measured card height.

Missing functional purpose has its own message and source action. Fact search remains visible, state/authority controls share a disclosure with their current values, and repeated introductory statistics sit in About these facts. Technical codes and exact IDs are available through labeled keyboard-accessible disclosures/copy actions. Counts in map, query and impact describe the known reading and state the consequence of partial coverage.

Source reading leads with filename and recorded revision, then an explicit action to read the current file. Recorded reference and current file remain distinct; complete identities are available below. Its desktop panel uses the local 560–920px source width range; at workspace widths of 1050px or less it occupies the content area while preserving the underlying view. The current-file note remains beside the code. A query result folds the original question into a disclosure and keeps its evidence before secondary controls. First-reading evidence is recorded before capture framing or scrolling.

The query result also exposes its full scope path in a labeled disclosure and avoids repeating the already visible query mode. Compact result padding must leave the first claim fully visible at 390px while the partial-coverage explanation stays beside the count.

**Native Atlas dialogs.** A solid frame uses the shared physical shadow and backdrop tokens in both color schemes. Title and a named Close action form the header; the optional explanation scrolls in the body so a long fact statement cannot consume the editing area. Fields and review context have their own spacing and quiet surfaces. Long forms scroll in the body with their header and footer available, with complete-dialog scrolling in very short viewports. Narrow windows stack paired fields and context values, and selected question paths wrap completely. Close, Cancel and Escape share the existing dirty/busy guard; revealing the discard question also scrolls its focus target into view. Disposal leaves the native modal layer before returning focus to a connected opener, including Done buttons that unmount their sheet directly. A queued native close event during disposal does not invoke the owner again.

**Narrow layouts and continuity.** Below 580px, Atlas navigation presents the current section in a 44px-minimum control; its expanded destinations use the existing links inside a scroll region capped at 60dvh. Escape and destination selection restore focus to the control. The breadcrumb uses the section and readable scope name; full scope and preparation target remain distinct in the context details. The local geometry tokens are `--atw-nav-compact-height` and `--atw-nav-menu-limit`. At a Memory container width of 760px or below, selection shows the reader
with Back to the filtered list; at 520px, agent choices and record groups stack further. Activity records become
one column at 600px. Ownership moves its supporting context below the document at 940px and stacks those
context sections at 620px. At workspace widths of 928px or below, an open fact or preparation takes the content area while the underlying view remains mounted and hidden. Sources use their 1050px threshold. The panel header gives contextual return its own row, preserving the title and Close. At viewport heights of 700px or below, the outer content scroll owns the complete panel rather than constraining the body beneath a tall header. **View next action** moves to the existing decision. Closing restores the underlying origin. At panel widths of 400px or below, expanded prompt/file content has no nested maximum height. Preserve draft identity, pending outcomes and focus
return when changing visibility. Review long documents and expanded evidence at 390px; breakpoint rules alone
do not establish usability.

## 8. Content rules

- Every visible string goes through i18n (about 40 locales).
- No raw ISO timestamps in titles; counters must match their lists; no infinite skeletons.
- Some text looks like a bug but is pinned by tests; leave it alone:
  - "Status unknown · unknown" (`session-tasks-truth.spec.ts`).
  - A Tasks badge of 0 beside finished tasks (`session-cockpit.spec.ts`).
  - Home's "No repository" and "Not connected" (`chapter-kpis.spec.ts`).

## 9. Verification

- Look at the real app in dark and light; zoom to 2× to judge rims, grain and hairlines.
- Rerun the palette generator after any color, glass or overlay change; the palette test compares its output.
- e2e specs that freeze visuals:
  - `e2e/orchestra/identity.spec.ts` (glass fingerprint, 10px radius).
  - `hit-areas.spec.ts` (focus outline).
  - `regression/new-session-panel-corner.spec.ts`.

  When a value changes on purpose, read the new computed value from the live app and paste it in.
- For a cross-chapter polish batch, qualify the exact integrated candidate in both schemes, at normal and
  compact window sizes, with long localized text, keyboard focus, selected and disabled states, and reduced
  motion. Compare original captures before accepting material, spacing or layout changes; exercise scrolling,
  modal actions and browser/native-view bounds. Static CSS review alone is not a rendered acceptance.


### Consolidated compact reading refinements

Keep the authored identity in its reading direction while preserving technical IDs, paths and code as exact LTR references. When a compact layout truncates primary identity, expose the complete value without replacing the accessible name. Prefer a second metadata row over hiding identifying information or forcing horizontal scrolling. Flight Engineer meeting records at compact width retain explicit duration and answer labels; review controls and receipts stay below readable content. Board intake, timeline, discussion, RAG evidence, Guardrails filters and Actions settings keep their existing contracts and reachable controls. Atlas recent queries retain saved identifiers at compact width; memory PR headers, proposal selection lists, source/patch readers and mapping disclosures preserve independent identity and focus. Fact filter clearing remains next to its search field and restores focus, with no duplicate Clear in the empty state. Preserve native disclosure markers. The owner-set checkpoints are 250/500/750/1,000 actual refinements, with consolidated CI at 1,000; static implementation records are not rendered acceptance.
