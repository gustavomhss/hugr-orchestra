# Orchestra — visual craft checkpoint

Date: 2026-12-08. Branch: `orchestra-craft-pass`. No merge or release acceptance is asserted.

## Candidate and scope

- Starting candidate: `44194200a2eb3ce1b1b99825358fce342b3a6138`.
- Focused qualified candidate: `b5c497f3595f8f11ecec7364a19121f30ccf8aca`.
- Temporary qualification workflows were added on this branch, executed against pinned candidates and removed. The cleanup commit `9b9e01df5896cb28f0bc788c182aa4c88093590f` preserves the qualified candidate's tree.
- Four product-refinement commits: Genesis provenance and review containment (`a76fe349`); adaptive Atlas screen directory (`0fe45b1b`); bounded perspective navigation (`e931ebe3`); session brief direction/alignment (`bc063e53`).
- Geometry and mixed-direction regression coverage and design notes: `b5c497f3`.
- Do not count temporary CI lifecycle commits or documentation-only changes as additional visual improvements.

## Executed qualification

[Initial Linux run 48171806221](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48171806221), pinned to `44194200`:

| Job | Result |
| --- | --- |
| 147851425019 | 78 guardrails, 223 paths, zero findings/warnings/errors; 15 UI and 16 palette tests passed; canonical regeneration and UI/app/E2E typechecks passed |
| 147851425360 | Shared controls and live overlay: 6 passed |
| 147851425551 | Operations: 32 passed |
| 147851425610 | Session: 8 passed, 1 failed; RTL session title brief alignment |
| 147851425827 | Production streaming benchmark passed |

[Focused Linux run 48172856621](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48172856621), pinned to `b5c497f3`: all four jobs passed.

| Job | Result |
| --- | --- |
| 147855089025 | 78 guardrails, 226 paths, zero findings/warnings/errors; 15 UI and 16 palette tests passed; canonical palette output unchanged; UI/app/E2E typechecks passed |
| 147855088720 | Session: 5 passed; opposite-direction brief alignment, live counts and touch controls |
| 147855088853 | Atlas: 10 production-channel tests passed, including Genesis, compact reading, selection, map keyboard disclosure and review/query identities |
| 147855088234 | Production streaming benchmark passed |

Actual screenshot review used session artifact 16222887786 and Atlas artifact 16224190255: RTL tool counts, touch copy and attachment removal, Genesis expanded at 390/1440 px, desktop screen selection and compact dark facts. The checked sample retains readable content, focus and containment. These are fixture-based screenshots, not proof of all possible application states or native knowledge-store completeness.

## Session benchmark comparison

Same benchmark configuration: Chromium/Linux, 30x CPU throttle, 320 historical turns, 160 SSE deltas, 16 ms cadence, review pane closed. One measurement per candidate.

| Metric | Before | After |
| --- | ---: | ---: |
| Completion observed (ms) | 27810 | 22291.1 |
| RAF gap p95 (ms) | 400 | 216.7 |
| Initial content observed (ms) | 130.39 | 265.84 |
| Long tasks | 251 | 194 |
| Delivered/pending deltas | 160/0 | 160/0 |
| Max/final distance from bottom (px) | 0/0 | 0/0 |
| Blank samples / bottom drift transitions | 0/0 | 0/0 |
| Header height (px) | 92 | 92 |
| Row or markdown replaced | no | no |

The single-run comparison is mixed on latency; it does not establish a statistically reliable speedup. Geometry, delivery and remount invariants held. Artifacts: 16223715530 and 16223342507.

## Remaining qualification

- Historical ELK lane-layout mismatch is resolved for the bounded camera-world diagnostic v2 (see continuation below). The historical B06 decision remains unchanged, and the new diagnostic does not certify the entire map.
- Focused green jobs are not a full branch-wide test matrix or merge authorization.
- The subsequent visual craft block remains open; no claim of 500 new independently audited improvements.

## Camera layout v2 and continued craft — 2026-12-08

The previous experiment assumed scrolling lane wrappers, a scope boundary and visible endpoints. The current renderer has unique objects, world coordinates, a camera and a connector budget. Commit `b0739ad9` versions the diagnostic to the current contract; `f2d856a6` corrects its inferred lane type after the first run failed typecheck. Neither changes the product layout engine. V1 evidence and the historical B06 decision are preserved.

[Linux qualification 48176214748](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48176214748), pinned to `f2d856a63a3c4b35b44155171a2185148fabc708`: all three jobs passed, 28 browser tests. Candidate cleanup `06f8a9db` has identical tree content.

| Scope | Result |
| --- | --- |
| 147866804947 | Canonical palette freshness and E2E typecheck passed; 2 native production Atlas tests passed (camera comparison and pointer activation) |
| 147866804347 | Relay refinement: 10 passed |
| 147866805010 | Agent tools and skill tree: 16 passed |

Artifact 16223993281 was downloaded and the actual comparison PNG and receipt inspected. Manifest `23ac55c8bc111bbeac27b044f561b5488fbaa0811866f09528e2a32f264eb9f9`, native corpus revision `14c59de5c0ee61ba6ea8c163d1028e39a3624e8a`, viewport 1440×900, light. Both motors retain the same eight unique objects and ten renderable dependency relations. Seven containment relations are recorded as membership, not incorrectly drawn as dependencies; there are no duplicate occurrences or other omissions.

| Full-world measurement | Current | ELK |
| --- | ---: | ---: |
| Width × height (px) | 1776 × 991.427 | 1464 × 506.0033 |
| Extent area (px²) | 1760774.352 | 740788.88 |
| Overlapping pairs | 0 | 0 |
| Objects outside extent | 0 | 0 |
| Identical geometry across three samples | yes | yes |

ELK uses 57.93% less full-world bounding area in this one graph. The diagram shows its tighter orthogonal routing versus the current curved paths. Current camera intersection includes seven objects, three partially visible; this is geometric intersection, not unobstructed visibility. Area and repeatability do not establish a product-wide engine winner, or comparable execution time. Receipt decision is PENDING_REVIEW; keep the existing engine and do not change production layout as part of craft.

Artifact file hashes (SHA-256):

- input: `ee9d213663772318d41ad5ccff8279c410b9e78f45f2121093bde43339378887`
- receipt: `a677ffa19d85c81a5c15293764b2ab5f8f3348aa7fec916fb540706276ba9626`
- manifest: `1af7f32483b0a9a74cf398fe08937fa49494d4ee167373fb0298498a4e1f9e01`
- comparison PNG: `1ba7b9eaf826c1e64cd70d12db11ebb032582d19d193be6ed25110edd277f1aa`

The same qualified candidate contains Relay pointer transparency for concealed row actions, agent resource label containment and compact nested skill spacing. Subsequent Inbox changes retain the full sender identity on hover, isolate authored direction without changing surrounding layout, and bound view labels and recipient/thread confirmation fields; the new synthetic browser cases stop at confirmation, with no provider writes. Those changes passed the Linux contracts and browser gates in run [48179064135](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48179064135), pinned to `3676c2e688562e018f9697729bd41833a5f5b095`: 78 guardrails, 233 paths, zero findings/warnings/errors; 15 UI tests, 16 palette tests, canonical generation, UI/app/E2E typechecks, and two Inbox browser tests passed. Artifact 16225317763 contains both 390px light/LTR and dark/RTL confirmation screenshots; the test asserts no Inbox writes. Screenshot review identified a cramped search field. Commit `a0c12852` sets a 160px preferred minimum and verifies at least 112px of editable content in the compact fixture. Its [focused requalification](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48179689679) passed both jobs (78 guardrails, 233 paths, zero findings/warnings/errors; 31 unit/palette checks, UI/app/E2E typecheck and 2 browser tests). No result transfer or merge approval is asserted.

Agents artifact 16224627174 was also downloaded and compact light/dark skill tree and tool/engine panels inspected; the sample retained ancestry, catalog identity, wrapped descriptions and readable cards. This is a sampled visual review, not a whole-product pixel acceptance.

## Dedicated Inbox visual pass — 2026-12-08

Owner requested particular attention to Inbox appearance. The pass keeps the existing source capabilities, filter meanings, triage actions and explicit send confirmation. It introduces a unified framed workbench, labeled header actions, structured navigation and filters, distinct message and notification identity wells, rounded selected rows, a bounded reader and a clearly separated next-move/composer area. The compact reader leaves filter navigation behind until Back. Compact views fit three across; search occupies a full row, and secondary reader actions use a balanced grid. Preferences and source status receive contained groupings, with the credential form naming the selected provider. No provider writes are performed by the synthetic tests.

- Baseline capture: `178649bffd28a43d9d270cc4b9fbe5dff589e4e5`, [run 48183213907](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48183213907), artifact 16227533767. Both populated journeys passed; 14 screenshots, two schemes, 1440px and 390px.
- First visual candidate: `9ff12ae79c350a42f626cfcc9280fc8e174df045`, [run 48183973178](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48183973178). Four browser tests passed; artifact 16228886487. Before/after review confirmed clearer desktop composition and the compact reader no longer spending its height on filters. It also found the compact Notifications choice partially clipped. The contract job failed on the capture test's Playwright reducedMotion option, not on a production source error.
- Follow-up: `da4c457c` moves reduced motion into the supported browser context; `7d2abccb` addresses the compact view and action grid with explicit containment assertions; `2f52b734` groups preferences and observed connection states. Focused candidate `7057fd68`: [run 48185110750](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48185110750) passed all five browser cases; artifact 16226814529 contains the populated journeys, compact reader, Preferences and Sources. UI/app/E2E typecheck and 78 guardrails passed. The palette regeneration gate correctly reported five stale generated CSS files. Commit `8bccbee7` applies the exact generator patch from job 147897964436: all 80 hunks matched their original context and all five resulting blob IDs matched the CI diff. [Palette closeout run 48185753441](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48185753441) passed both jobs. Reviewed visual samples use mock records and connection states; no actual Inbox account was connected or written. No branch-wide acceptance or merge is asserted.

## Inbox compact navigation and Sources follow-through — 2026-12-08

- `ad8b3460`: Sources pairs a bounded, scrollable provider directory with selected configuration; narrow windows stack the two columns. Account status failures are distinguished from observed disconnection, and Retry issues a read only.
- `f019ea9a`: compact filter counts share a baseline; empty, filtered, loading and error states use a coherent identity well and reading rhythm.
- `9fa6a3e4`: compact opening moves keyboard focus to Back and returning restores the originating row. Desktop focus behavior is unchanged.
- `280de567`: regression assertions cover both themes, compact count alignment, focus return, responsive source geometry and unavailable-to-observed account recovery, with no provider writes. The account-state DOM fixture and design contract are updated.

[Run 48188787555](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48188787555): six browser tests passed. Artifact 16230911236 was downloaded; desktop Sources, compact Sources and compact counter screenshots were inspected. Guardrails (78 rules, zero findings), UI tests and typecheck passed. Canonical regeneration identified five stale palette outputs. Commit `feb4284f` applies all ten hunks emitted by job 147910822051 with matching original context and matching generated blob IDs. [Closeout 48189301258](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48189301258): browser job passed; the contracts job passed guards, 15 UI tests, UI/app/E2E typecheck, byte-identical canonical regeneration and 16 palette tests, then stopped before the additional DOM assertion because Omni's native runner binaries were absent. [Isolated DOM recheck 48189804103](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48189804103) uses the standard Omni binary preparation and strict mode; completed successfully on Linux (job 147914332217), pinned to `47fda33ca2e30a8382fc32aa730ec928f35aa2a3`: 1 passed, 0 failed, 8 assertions. The test verifies Jira account read failure is shown only after accounts resolves and clears on a successful refresh. The standard Omni prerequisite was satisfied; no Omni spawn or delegation was exercised by this focused test, and no skipped DOM test is counted as passed. The diff from the tested commit to checkpoint `6114835f` is documentation-only. Fixture data and account states remain synthetic. The broader campaign remains unmerged.

## Inbox composer and long subjects — resumed craft block

- `ff4cca06`: compact composer and confirmation share the reader action grid, with balanced secondary actions, full-width review/edit/send, a bounded origin-draft action, minimum 40px action height and a non-shrinking privacy icon. At container widths of 320px or less the controls stack. Existing operations and explicit send confirmation are unchanged.
- `e4fdd353` + `4af1c412`: the list preserves the complete subject on hover while limiting it to two visible lines; the full subject remains in the reader.
- `09937c02` + `0d6fbd57`: extend existing light/dark browser journeys with compact composer and confirmation geometry, long-subject containment and full reader identity. Existing no-provider-write assertions remain.
- `08ed8b86`: update the design contract.

Qualification: source review only for these new changes; the new/extended tests, palette freshness, guards and typechecks have not been executed on this candidate. The previous focused green receipts do not transfer to this new product tree. No merge or independent 500-improvement completion claim.

## Inbox keyboard continuity and short-panel containment — continued craft

- `c8e35a98`: clearing filters returns focus to the search input; whitespace-only queries no longer mark an unfiltered empty list as filtered.
- `3801fac1`: opening review moves focus to the confirmation heading, never the send action; returning to edit restores textarea focus with the existing draft. Microtasks verify the active item and composer before moving focus. Send behavior, recipient validation and provider calls remain unchanged.
- `1c99f5dd`: empty/error content scrolls when constrained; the list footer and privacy icon do not collapse, and long recovery labels can wrap.
- `c2cd9ed0`: extend compact dark/light journeys with keyboard review/edit/review and clear-filter focus/value assertions; retain the no-provider-write assertion.

Qualification remains pending on the new product tree; this checkpoint records implementation and test changes, not executed test results.

## Inbox qualification and next surface pass

The accumulated Inbox changes at `12c478835ae8c27035c7650057234292ac8aadff` passed Linux [run 48195416370](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48195416370). Checkout verified that exact product commit. Guardrails: 78 rules, 236 changed paths, zero gate/warn findings and errors. App and E2E typechecks passed. Canonical generation produced no diff; all 16 palette tests passed (100 assertions). The six Inbox browser journeys passed without retries in 22.2 seconds; PNG artifact 16234560553 was uploaded. The screenshots have not been manually inspected in this continuation. The temporary qualification workflow was removed at `ce99b1f5`.

Next surface pass (not included in the Inbox qualification):

- `c7be7d77`: Activity Monitor — inset keyboard focus for scrollable tables, bounded details, filter controls and Docker action labels; preserve checkbox geometry and wrap recovery labels.
- `717ddaef` + `75db5cca`: Command Palette — reserve the inline reading budget for command/session names and filenames, cap secondary descriptions and directory prefixes, retain full labels on hover; compact stacked descriptions may use the full width.
- `1efacf02`: update design contract for both surfaces.

These new surface changes are source-reviewed but not yet CI-qualified or visually accepted. No full matrix, merge, or claim of 500 completed improvements.

## Activity Monitor, Command Palette and directory picker — follow-through

- `4d977326`: extend the actual Monitor browser journey with keyboard disclosure and compact worktree table/evidence geometry.
- `8037b48e` + `34eaaecb`: populate the existing compact-navigation fixture and cover Command Palette session result identity, long project metadata, desktop/compact geometry and keyboard close in both themes.
- [Linux run 48196335589](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48196335589), pinned to `34eaaecbf5215a876d6486c1167912a2365c1eb8`: DOM job 147936997072 passed 25 tests in three files, 602 assertions; no Omni behavior exercised. Contracts job 147936997579 passed app/E2E typecheck, 78 guardrails across 240 changed paths with zero findings/errors, canonical palette generation and 16 palette tests (100 assertions). Browser job 147936997578: Monitor passed; both palette journeys failed before locating the combobox after the keyboard trigger. Artifact 16234762341 uploaded. Commit `7142c77b` uses the enabled sidebar Search action, keeping the geometry and identity assertions unchanged. [Focused recheck 48196868259](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48196868259), pinned to `7142c77b73e1a22cad5f2350c998a4fe3d2e6a41`, is in progress. No visual acceptance asserted.
- `0fc16c4d` + `cdff55b2`: retain the complete absolute directory path on hover, isolate authored direction, announce loading/failure with status/alert semantics, and bound compact navigation controls and selection scrolling.
- `d2eb1817` + `44a8b924`: extend the actual picker fixture with clipped long-path selection and update the design contract.
- [Linux run 48196607931](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48196607931) qualifies the directory changes at `44a8b9242167374e96d43b79dbdd5d57d35accf0`; both jobs passed, including 2 directory browser tests without retries, app/E2E typecheck, guardrails and canonical palette checks. The temporary workflow remains on the campaign branch for the palette-only recheck, then remove it. No new product branch, no full-matrix or merge assertion, no 500-improvement completion claim.

## Settings craft and palette fixture correction

The second palette-only attempt [48196868259](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48196868259) failed before opening the dialog. Downloaded artifact 16233318810 and examined the actual Playwright accessibility snapshot: Extensions was collapsed, so Search was not present. Source confirms Search is an advanced-navigation item. Commit `22c10676` expands Extensions via the existing fixture helper before invoking Search; all existing geometry, focus and identity assertions remain intact. No palette geometry result is claimed from either failed attempt.

- `71743553`: restore model-search focus when clearing, and announce loading/empty status.
- `6769620e`: restore server-search focus, announce empty results, isolate mixed-direction server names and usernames.
- `daec5905`: bound long filter labels and recovery text; wrap the shell retry control without changing retry behavior.
- `99e35e30`: cover compact shell-error geometry and server-search recovery with a second synthetic local server; no actual server is connected.
- `616bd5d9`: update design contract. 

[Linux run 48197599763](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48197599763) qualifies `616bd5d999653d83cccf5289eddb6a4534f54b14`: corrected palette journeys, two focused Settings browser journeys, guards, typechecks and palettes. All three jobs passed: 2 palette browser journeys, 2 Settings browser journeys, app/E2E typecheck, 78 guardrails across 245 changed paths with no findings or errors, canonical palette generation and 16 palette tests (100 assertions). Palette artifact 16233583429 contains four rendered captures; Settings artifact 16233539294 contains the test report, not a visual capture. No new branch, no merge, no claim of 500 independent improvements.

## Rendered review and compact palette follow-through

Reviewed both light/dark desktop and 390px compact palette captures from artifact 16233583429. The primary session title was still truncated early on compact widths despite the previous geometry checks passing. Reviewed the five compact Inbox states in both themes (list, empty, reader, compose and confirmation) from artifact 16234560553; sampled reading and action hierarchy remained coherent. These are synthetic fixture screenshots, not live-provider acceptance.

- `1f657603`: give command/session titles up to two lines at compact widths, preserving desktop single-line density, secondary metadata and full hover identity.
- `e9437bd7`: retain prior containment checks, require the long compact title to render at two 16px lines and use a recent synthetic timestamp instead of an epoch date.
- `6a480249`: update the design contract.
- [Linux run 48199014650](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48199014650) is pinned to `6a4802491ddd6e77a9d79f643163f28f59df3de1`. Both jobs passed: two palette browser journeys (14.9s), app/E2E typecheck, 78 guardrails across 245 changed paths with zero findings/errors, canonical palette generation, and 16 palette tests (100 assertions). Artifact 16235761470 records the new captures; these have not yet been inspected. No merge is asserted.

## Capability catalog craft

- `b79df0e8`: stable Toolkit heading and badge alignment, nonshrinking external-link icon, and expanded Tools disclosure chevron specificity that wins over closed RTL mirroring.
- `de0f1765` + `5c045b65`: real Arabic UI journey using stable capability tab identities and the actual disclosure, checking closed-left/open-down/closed-left orientation and focus.
- `c6a8d45d`: compact skill tree retains child counts below branch labels instead of hiding them; nested branches use a narrow two-column summary, keeping the tighter indentation.
- `473c3816`: compact deep-match browser journeys additionally check 390px branch-count visibility, containment and placement below the label, in both themes.
- `09c0f72a`: update the design contract.

[Linux run 48199754038](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48199754038) pins `09c0f72ab9e485b4640047ef98e1dae82bd55853`; both jobs passed: 17 browser journeys (1.1m), 78 guardrails across 247 changed paths with zero findings/errors, app/E2E typecheck, canonical palette generation and 16 palette tests (100 assertions). Artifact 16235817839 contains rendered evidence; reviewed the compact Tools/Toolkit, 390px skill tree and desktop deep-match screenshots in both themes. Temporary workflow removed in `3768e905` after reconciliation. Existing accepted palette and Settings evidence remains recorded. No new product branch, no merge, no claim of 500 independent improvements.

## Compact catalog density and Relay rule surfaces

- `b757575e` and `afbed100`: reduce compact tool summary minimum from 112px to 78px; align identity without reducing type size; remove redundant tab-strip bottom margin; tighten Toolkit padding.
- `12e05a18` + `d7fd4122`: browser geometry checks and design contract. [Linux run 48201784682](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48201784682), pinned to `d7fd4122cf03270b5e0823197f2b8b5ff032a79b`, passed four browser journeys (17.6s), guardrails (78 rules / 246 changed paths / zero findings), app/E2E typecheck, palette parity and 16 palette tests (100 assertions). Artifact 16236821760 contains the density captures, not yet manually reviewed.
- `dfa10e9b` and `b19d48e0`: compact Hook order uses two grid rows, keeps full authored name and state visible and reserves 36px move controls; isolate direction without changing order semantics.
- `36e75956`: bound compact rule conditions and translated action labels, retain 36px removal target alongside the input.
- `00094511` + `6d990722`: test actual 390px condition geometry and a synthetic paused hook with a long name, asserting no writes during inspection; update design contract.

[Linux run 48202242818](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48202242818) qualifies the Relay slice pinned to `6d9907226d44570dc47509e80ee380f989f50dfb`; contracts passed, but all three new compact browser checks failed on control geometry (two condition rows and the hook order row). The shared `.wf-scope .mx-btn.icon` width rule was more specific than the new compact selectors. The failed run is retained as evidence; the correction is not qualified yet. No new product branch or merge; commit count is not a count of independent improvements.

## Plugins craft and Relay geometry correction

- `4551ec1b`: clear Plugins search with focus restoration, isolate authored descriptions, reserve the positive badge for server-confirmed active behavior, and announce application status politely. No change to storage or synchronization behavior.
- `4ba3f2c8`: compact search, profile labels, card control containment, application receipt and retry presentation, compact dialog padding.
- `bf779e70`: exercise compact search clearing and failed-sync receipt geometry; assert the unsupported-server Enabled state is not green.
- `a8030732` + `7520bf28`: scope compact Relay icon rules above the shared icon width; enforce 36px inline size and minimum, with the rule removal control stretched to its input row. `89321fbb` retains existing containment assertions and adds direct computed-width checks.
- `f582d0ea`: update Plugins design contract.

[Linux run 48202871135](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48202871135) pins `f582d0ea79a133363bb78c012e0f142cdbcc9f34`, with three focused Relay journeys, three focused Plugins journeys, contracts and canonical palette checks. Both browser jobs passed (Relay 3/3 in 29.4s; Plugins 3/3 in 23.7s; artifacts 16235958691 and 16236328174). Guardrails and typecheck passed. Palette generation correctly failed parity because the new Plugins application receipt added one rule to each of five generated palettes. Commit `4169838c` incorporates exactly the CI-generated patch, with all five output blob hashes verified before an atomic fast-forward. [Contract-only recheck 48204545054](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48204545054) pinned to `4169838c9e274a5acb5dd21c01e11598d468262f` passed guardrails, app/E2E typecheck, canonical generation with no diff, and palette tests. Same branch; no merge and no claim of a completed 500-improvement block.

## MCP and Skills compact catalog craft

- `91f10861` + `0e959eb7`: add MCP search recovery with focus restoration, preserve authored error direction, remove redundant whitespace between flex actions, bound retry and profile labels, and keep connection control from shrinking.
- `d523a51c` + `927210f0`: restore focus on Skills filter clearing, preserve authored descriptions, use two equal compact source-filter columns with 36px minimum targets, and contain long recovery labels.
- `a1bfa4a9` + `515de31c`: test real compact MCP search and card containment and Skills source-filter geometry/focus at 390px. Existing connection, catalog, profile, and no-write assertions stay intact.
- `b9a247e4`: update design contract.

[Linux run 48204827772](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48204827772) pins `b9a247e498c050ac0578f90de964eaf5051d2006` for focused MCP and Skills browser journeys and contract checks. All three jobs passed: MCP 1/1 (11.4s), Skills 5/5 (18.1s), app/E2E typecheck, 78 guardrails across 254 changed paths with zero findings/errors, canonical palette generation with no diff, and 16 palette tests (100 assertions). Artifacts 16236744879 and 16238415871 contain browser evidence; not yet manually reviewed in this continuation. No changes to server APIs, authorization, installation, or skill content. No full-matrix or merge claim.

## Schedule, Providers and Workspaces compact craft

- `9fa8c905` + `bede0dbd`: clear Schedule search with input focus recovery; announce actual loading/empty/failure states; keep task actions, timezone/history and recorded error details contained.
- `f529bf37` + `df7d6662`: clear Provider search with input focus recovery in the shared chapter/Settings list; no contradictory no-match state when a popular provider matches; contain retry, identity and footer actions.
- `d4f23d45`: use equal compact Workspaces action targets, 36px minimum, with one column at catalog widths up to 260px; preserve active identity and path semantics.
- `997a5d24`, `fcaafdef`, `91249d37`: extend existing synthetic journeys to cover compact search recovery, popular-only search, workspace geometry and no-write inspection. Existing task/credential/workspace action assertions remain intact.
- `ac727127`: update design contract.

[Linux run 48205604832](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48205604832) pins `ac72712700ebf771e2509535beacaf6541866959`, with focused Schedule, Providers, Workspaces and contract jobs. All four jobs passed: Schedule 2/2 (34.2s), Workspaces 2/2 (18.9s), Providers 1/1 (11.3s), 78 guardrails across 256 changed paths with no findings/errors, app/E2E typecheck, canonical palette generation with no diff, and 16 palette tests (100 assertions). Artifacts 16237846996, 16238222372 and 16239421002 contain browser evidence; not yet manually reviewed. No new branch, full-matrix or merge claim. The commit total includes test, docs and CI commits, not just independent product improvements.

## CI inventory, Shortcuts and ENV compact craft

- `bb0030d4`, `a3062e34` and `d557ef17`: retain CI inventory loading/read errors while filtering; show one empty result only when both inventories are known; restore input focus when clearing and contain source rows and actions. No execution or pipeline contract change.
- `19a51c8d` + `381f61b6`: restore shortcut search focus; use full-width command identity and a separate compact keycap/Edit row.
- `ddf76a6f` + `7c1776f2`: clear ENV key filters with focus recovery; retain full identity row above equal compact action targets. No change to key-only filtering, value masking, local storage or data access.
- `d80c9082`, `e0a7c559`, `e93d6cce`: extend existing synthetic browser journeys with 390px geometry, search recovery, CI failure visibility and existing privacy/no-write checks.
- `f0c02ecd`: update design contract.

[Linux run 48206603482](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48206603482) pins `f0c02ecdee7f6f362b113284888c273443731bdd` for focused CI inventory, Shortcuts, ENV and contract jobs. All four jobs passed: CI inventory 2/2 (25.7s), Shortcuts 1/1 (13.4s), ENV 2/2 (16.7s), app/E2E typecheck, 78 guardrails across 259 changed paths with zero findings/errors, canonical palette generation with no diff, and 16 palette tests (100 assertions). Artifacts 16237853104, 16238243648 and 16238298424 hold fixture browser evidence. Temporary workflow removed in `08f37f9e` after the owner changed the validation cadence. No new branch or merge.

## Consolidated craft cadence — 1,000 refinements

Owner direction: do not dispatch CI on every refinement round. Accumulate 1,000 independent product refinements, then qualify the consolidated candidate. Continue on this branch. The last focused qualified product anchor is `f0c02ecdee7f6f362b113284888c273443731bdd`; start a separate refinement ledger for the new cadence. Count a coherent user-visible improvement once, irrespective of the number of files/commits it needs. Do not count tests, documentation, CI housekeeping, refactors with no user-visible effect, or individual CSS declarations. Implemented does not mean qualified. Keep the exact scope, commit and pending verification recorded; no merge or visual acceptance yet.

### Round 1 — Home, Lean and Integrations

| ID | Product refinement | Evidence commits |
| --- | --- | --- |
| C0001 | Session title identity, full hover title, two-line compact title and live status separation | `bc13fba0`, `e31066fe` |
| C0002 | Home session expansion control references its controlled list | `bc13fba0` |
| C0003 | Model identifier direction isolation and long label containment | `bc13fba0`, `e31066fe` |
| C0004 | Home compact KPI foot, period controls, retry and first-run text containment | `e31066fe` |
| C0005 | Lean category/search reset restores input focus without modifying metrics or settings | `2499a6de` |
| C0006 | Lean history command direction, bounded reading width and inset table focus | `a67c4130`, `3c2a1f66` |
| C0007 | Integration account/target display identity separated from exact technical reference | `038317a2`, `b1cccaa6` |
| C0008 | Integration authorization and compact action groups use balanced reachable controls | `038317a2`, `b1cccaa6` |
| C0009 | Integration dialog header and recovery-message containment | `b1cccaa6` |

Tests added/extended, not run: Home compact session journey `f90e9839`; Lean DOM filter recovery `49b20ef5`; Integrations DOM identity/selection `dfe37d61`. CSS cleanup `c3c16dd2` and design contract `bbdd82cb` excluded from the count. Palette parity and full visual/functional acceptance remain pending until the consolidated gate. No changes to Lean metrics, integration credentials, account selection semantics or Home activity calculations.

**New cadence progress: 9 / 1,000 implemented, 0 / 1,000 qualified.**

### Block 1 (250) — continued implementation checkpoint

Owner checkpoints: 250, 500, 750 and 1,000. No CI dispatch before the consolidated 1,000 gate. This checkpoint is an **incomplete first block**, not a claim that a 250 block passed. The ledger records discrete user-facing changes per surface; follow-up corrections, tests, generated assets and docs are not counted again.

| ID | Product refinement | Evidence commit |
| --- | --- | --- |
| C0010 | Kanban issue and epic identities preserve full authored titles and text direction | `7a611069` |
| C0011 | Work-row primary and secondary identities preserve their authored direction and exact titles | `7a611069` |
| C0012 | Project heading isolates authored project identity | `7a611069` |
| C0013 | Compact issue list stacks metadata and permits a two-line issue title | `7a611069` |
| C0014 | Timeline epic and issue identities remain readable with exact hover titles and inset focus | `7a611069` |
| C0015 | Empty timeline announces its state | `7a611069` |
| C0016 | Overview project identity retains full title and natural direction | `7a611069` |
| C0017 | Overview distinguishes archived failure and empty states for assistive reading | `7a611069` |
| C0018 | Epic reader preserves authored headings, dependency names and question text | `7a611069` |
| C0019 | Intake rows retain authored title and full body identity | `2285ed57` |
| C0020 | Compact intake actions wrap and retain usable targets | `2285ed57` |
| C0021 | Pull-request trail preserves authored title direction and wrapping | `2285ed57` |
| C0022 | Commit trail exposes the complete commit message on hover | `2285ed57` |
| C0023 | Discussion records and reader isolate author identities | `2285ed57` |
| C0024 | Discussion reader Back control and nested document scrolling remain contained | `2285ed57` |
| C0025 | Issue detail heading isolates authored issue identity | `2285ed57` |
| C0026 | Cost card retains its full authored title | `2285ed57` |
| C0027 | Lane heading wraps instead of displacing the count | `2285ed57` |
| C0028 | Issue metadata wraps without pushing row actions away | `2285ed57` |
| C0029 | Replay timeline retains focused content without fade clipping | `2285ed57` |
| C0030 | Meeting search can be cleared with focus returned to the search field | `ac2248da` |
| C0031 | Meeting title and participant identity remain readable across scripts | `ac2248da` |
| C0032 | Compact meeting inventory replaces horizontal overflow with labelled duration and answer fields | `ac2248da` |
| C0033 | Review item prose and asserter identity preserve natural reading direction | `ac2248da` |
| C0034 | Quote text wraps while its timestamp stays visible | `ac2248da` |
| C0035 | Compact transcript moves utterance text below its metadata | `ac2248da` |
| C0036 | Selected microphone and model labels isolate authored identity | `ac2248da` |
| C0037 | Audio meter heading wraps instead of displacing readings | `ac2248da` |
| C0038 | Settings switch retains its control size while labels wrap | `ac2248da` |
| C0039 | Receipt reads as a single label/value column in narrow layouts | `ac2248da` |
| C0040 | Compact review-item controls move below content and retain readable targets | `ac2248da` |
| C0041 | Consent and permission dialog controls wrap within the modal | `ac2248da` |
| C0042 | Recovery actions use balanced compact targets | `ac2248da` |
| C0043 | Source path input and inventory directory identities remain precise | `70864cff` |
| C0044 | RAG empty and unavailable evidence states are announced | `70864cff` |
| C0045 | Question and passage text preserve authored direction | `70864cff` |
| C0046 | Result heading reserves space for the readable title | `70864cff` |
| C0047 | Compact source removal has a dedicated row and reachable target | `70864cff` |
| C0048 | Compact RAG forms preserve submit targets | `70864cff` |
| C0049 | Trace disclosures retain keyboard focus and target size | `70864cff` |
| C0050 | Source reader preserves scroll containment and inset focus | `70864cff` |
| C0051 | Maintenance source identities and segmented actions remain readable | `70864cff` |
| C0052 | Finding rows expose exact identities and messages | `d55ddaca` |
| C0053 | Finding excerpts retain keyboard access and visible focus | `d55ddaca` |
| C0054 | Rule filter clearing restores search focus | `d55ddaca` |
| C0055 | Rule catalogue identities and messages preserve full authored text | `d55ddaca` |
| C0056 | Finding file path can shrink within its row without losing access to full identity | `d55ddaca` |
| C0057 | Compact Guardrails filters wrap within the surface | `d55ddaca` |
| C0058 | Verdict and recovery controls remain reachable in compact rows | `d55ddaca` |
| C0059 | Rule review text uses logical reading alignment | `d55ddaca` |
| C0060 | Atlas Home search respects authored query direction | `12f89456` |
| C0061 | Recent queries expose full titles and exact saved identifiers | `12f89456` |
| C0062 | Fact rows preserve authored claims and full source paths | `12f89456` |
| C0063 | Memory task list preserves task identity and authored summaries | `12f89456` |
| C0064 | Memory detail and checkpoint references preserve exact identity | `12f89456` |
| C0065 | Memory PR history separates authored prose from technical IDs and announces empty history | `12f89456` |
| C0066 | Remembered rules preserve authored direction and scope identity | `12f89456` |
| C0067 | Orientation evidence preserves readable labels and exact event references | `12f89456` |
| C0068 | Activity member and technical task/session filters preserve readable direction | `12f89456` |
| C0069 | Activity events separate authored reason/outcome from technical evidence references | `12f89456` |
| C0070 | Commit change rows preserve complete subject and SHA identity | `12f89456` |
| C0071 | Fact filter clearing is reachable beside the search field rather than inside a collapsed disclosure | `12f89456` |
| C0072 | Partial projection notice announces its state | `12f89456` |
| C0073 | Proposal starter, draft and saved list preserve full authored identity and empty state | `e315f7cd` |
| C0074 | Proposal element reader preserves headings, intent, criteria and relation direction | `e315f7cd` |
| C0075 | Proposal mapping exposes exact object identity | `e315f7cd` |
| C0076 | Saved query list and rename field preserve authored identity | `e315f7cd` |
| C0077 | Query model picker preserves authored labels | `e315f7cd` |
| C0078 | Impact subject groups preserve scope and exact reference identity | `e315f7cd` |
| C0079 | Empty impact history announces its state | `e315f7cd` |
| C0080 | Impact patch reader retains keyboard access, exact direction and visible focus | `e315f7cd` |
| C0081 | Saved screen mapping identities and rename field preserve full authored identity | `e315f7cd` |
| C0082 | Empty screen mapping inventory announces its state | `e315f7cd` |
| C0083 | Screen source/capture reading retains keyboard focus and exact path identity | `e315f7cd` |
| C0084 | Review's applied commit retains its complete reference | `e315f7cd` |
| C0085 | Ownership child navigation preserves titles and full paths | `1353bc3b` |
| C0086 | Ownership scope and context target preserve exact identity | `1353bc3b` |
| C0087 | Ownership document separates authored summary/rules from technical identifiers | `1353bc3b` |
| C0088 | Owner and policy labels isolate authored identities | `1353bc3b` |
| C0089 | Source inspector preserves full path/title, contained code reading and inset focus | `1353bc3b` |
| C0090 | Fact detail preserves authored claim, anchor and source SHA identity | `1353bc3b` |
| C0091 | Fact patch can receive keyboard focus | `1353bc3b` |
| C0092 | Exploration path identity preserves authored name and hover title | `1353bc3b` |
| C0093 | Relationship endpoints retain exact readable identities | `1353bc3b` |
| C0094 | Related object rows preserve title and path identity | `1353bc3b` |
| C0095 | Read context preserves authored coverage/claims and exact source identity | `1353bc3b` |
| C0096 | Compact Home recent queries retain visible artifact metadata instead of hiding it | `8bb599c5` |
| C0097 | Compact PR history keeps title and technical ID on separate aligned tracks | `8bb599c5` |
| C0098 | Proposal horizontal element list preserves focus visibility while scrolling | `8bb599c5` |
| C0099 | Proposal mapping origin disclosure retains a larger target and native marker | `8bb599c5` |
| C0100 | Query result action group wraps without displacing readable context | `8bb599c5` |
| C0101 | Screen coverage and code disclosures retain usable targets and wrap their labels | `8bb599c5` |
| C0102 | Atlas unavailable-state recovery buttons remain within narrow readers | `124b835d` |
| C0103 | Impact history disclosure retains inset keyboard focus | `124b835d` |
| C0104 | Impact filter controls shrink within the toolbar | `124b835d` |
| C0105 | Saved query actions stretch into a reachable compact row | `124b835d` |
| C0106 | Actions library and run filters respect authored search and option direction | `124b835d` |
| C0107 | Workflow source path exposes exact identity on hover | `124b835d` |
| C0108 | Actions run list exposes full title and commit identity | `124b835d` |
| C0109 | Run detail exposes complete commit reference beside abbreviated SHA | `124b835d` |
| C0110 | Job step rows retain complete authored title | `124b835d` |
| C0111 | Actions settings provider choices preserve authored label direction | `124b835d` |
| C0112 | Native settings JSON reader retains keyboard access and inset scroll focus | `124b835d` |
| C0113 | Compact Actions settings controls use balanced wrapped targets | `124b835d` |

Follow-up containment, native disclosure marker and filter de-duplication corrections in `8bb599c5`, `124b835d` and `8aec1fd8` also complete C0061/C0065/C0071/C0080/C0083/C0089/C0099; these corrections are not additional entries. Regression assertions extended in `145a605b` (Atlas fact filter recovery at desktop/390px, Board exact list/timeline identity and Actions path identity). Static source/context checks and atomic branch updates completed; no CI or local tests were run. Rendered dark/light, compact/RTL, keyboard and interaction acceptance, app typecheck, guardrails, canonical palette generation/parity, and the consolidated regression gate remain pending. Preserve the branch and verify the integrated candidate at the owner cadence.

**New cadence progress: 113 / 1,000 implemented, 0 / 1,000 qualified; block 1: 113 / 250.** 137 refinements remain before the first owner checkpoint.

### Block 1 — continuation: command palette and workspace dialogs

| ID | Product refinement | Evidence commit |
| --- | --- | --- |
| C0114 | Palette search respects the direction of the authored query | `21290083` |
| C0115 | File result paths retain the technical left-to-right order in mixed-direction interfaces | `21290083` |
| C0116 | Palette command and session title/description preserve authored direction | `21290083` |
| C0117 | Palette search displays a visible inset focus ring instead of suppressing all focus indication | `0db1657c` |
| C0118 | Compact session result metadata wraps within its reading budget instead of being clipped | `0db1657c` |
| C0119 | Workspace dialog error text preserves authored direction | `427deff5` |
| C0120 | Workspace name input follows authored direction | `427deff5` |
| C0121 | Workspace dialog heading wraps and reserves room for its close action | `710adb81` |
| C0122 | Workspace dialog form controls remain bounded within narrow readers | `710adb81` |
| C0123 | Workspace dialog long confirmation and error text wrap without horizontal overflow | `710adb81` |
| C0124 | Workspace dialog footer wraps with balanced reachable compact action targets | `710adb81` |

Source-level changes committed to the existing branch; no CI dispatched, no tests executed, no rendered acceptance asserted. Pending typecheck, palette parity, compact/RTL and keyboard regression coverage at the consolidated gate. Existing commands, workspace operations, confirmation semantics, and data flows were not changed.

**New cadence progress: 124 / 1,000 implemented, 0 / 1,000 qualified; block 1: 124 / 250.** 126 refinements remain before the first owner checkpoint.

### Block 1 — continuation: Activity Monitor

| ID | Product refinement | Evidence commit |
| --- | --- | --- |
| C0125 | Coverage disclosure gets a bounded, wrapped reading and interaction area | `62b5e840` |
| C0126 | Table disclosure focus stays inside its visible boundary | `62b5e840` |
| C0127 | Worktree evidence has distinct term/value hierarchy and separated evidence groups | `62b5e840` |
| C0128 | Compact Docker provenance reads in a single label/value column | `62b5e840` |
| C0129 | Compact Docker action controls wrap into balanced reachable targets | `62b5e840` |
| C0130 | Compact empty/error recovery controls use full-width targets | `62b5e840` |
| C0131 | Short viewport navigation no longer reserves excessive sticky space, with corresponding panel scroll offset | `62b5e840` |

Static source review only; no runtime or visual acceptance, no CI dispatch, no merge. Changes affect presentation and responsive geometry, not Activity Monitor data or action behavior. Qualification remains pending at the consolidated 1,000 gate.

**New cadence progress: 131 / 1,000 implemented, 0 / 1,000 qualified; block 1: 131 / 250.** 119 refinements remain before the first owner checkpoint.

### Block 1 — continuation: CI/CD, ENV, Shortcuts, Schedule, Providers, Plugins, MCP and Skills

| ID | Product refinement | Evidence commit |
| --- | --- | --- |
| C0132 | CI/CD pipeline failure messages respect authored direction | `0e17de86` |
| C0133 | Workflow paths retain technical direction and full hover identity | `0e17de86` |
| C0134 | Pipeline action area receives a distinct divider and compact balanced controls | `6df988de` |
| C0135 | Compact workflow source/retry rows keep a full-width action target | `6df988de` |
| C0136 | CI source/log focus indicator remains inside the scroll boundary | `6df988de` |
| C0137 | Masked ENV source reader gains bounded keyboard-scrollable preview and inset focus | `62e2587e`, `347ea124` |
| C0138 | ENV visible value text wraps within its row; masking is unchanged | `347ea124` |
| C0139 | Very narrow ENV inventory stacks actions instead of squeezing three targets | `347ea124` |
| C0140 | ENV editor footer maintains balanced compact targets | `347ea124` |
| C0141 | Shortcut command identity respects authored direction and retains full hover text | `1f67fba4` |
| C0142 | Shortcut key combinations retain technical ordering and capture input uses mono typography | `1f67fba4`, `7d78312d` |
| C0143 | Very narrow shortcut rows stack Edit below the key combination | `7d78312d` |
| C0144 | Shortcut editor footer maintains balanced compact targets | `7d78312d` |
| C0145 | Schedule task name and prompt editor follow the direction of authored input | `0733f765` |
| C0146 | Schedule timezone identifier is isolated from surrounding localized metadata | `0733f765` |
| C0147 | Failed schedule run log becomes bounded and keyboard scrollable | `0733f765`, `f4adff1f` |
| C0148 | Failed run disclosure and log have visible inset focus | `f4adff1f` |
| C0149 | Schedule card run/edit actions retain reachable compact sizes | `f4adff1f` |
| C0150 | Schedule editor footer maintains balanced compact targets | `f4adff1f` |
| C0151 | Provider card and popular row preserve full name and authored note direction | `b674f6e2` |
| C0152 | Empty popular provider inventory announces its state | `b674f6e2` |
| C0153 | Provider cards retain compact grouped actions with a clear footer separator | `cdb51f78` |
| C0154 | Popular provider rows reserve identity room and stack compact Connect target | `cdb51f78` |
| C0155 | Provider disconnect dialog footer maintains balanced compact targets | `cdb51f78` |
| C0156 | Empty plugin inventory announces its state | `5dc9e853` |
| C0157 | Plugin card configure action remains distinct from toggle and reachable in compact cards | `1b6fc76b` |
| C0158 | Plugin application retry uses a full-width compact target | `1b6fc76b` |
| C0159 | Plugin editor footer maintains balanced compact targets | `1b6fc76b` |
| C0160 | MCP technical endpoint preserves left-to-right ordering | `89eaf7d9` |
| C0161 | MCP action error respects authored direction | `89eaf7d9` |
| C0162 | MCP card configuration/tools and retry actions remain reachable at compact widths | `ca341c51` |
| C0163 | MCP authentication cancellation has a dedicated compact target | `ca341c51` |
| C0164 | MCP dialog footer maintains balanced compact targets | `ca341c51` |
| C0165 | Skill catalog exposes busy state on the exact skill being opened | `b4114582` |
| C0166 | Skill cards retain a distinct action region and compact reading targets | `3e3c6be8` |
| C0167 | Skill reader toolbar bounds and wraps long control labels | `3e3c6be8` |
| C0168 | Skill source filter adapts to a single column at very narrow catalog widths | `3e3c6be8` |
| C0169 | Skill opening status and retry remain visible in compact cards | `3e3c6be8` |
| C0170 | Skill editor footer and source input retain compact reading room | `3e3c6be8` |

Source-level implementation only; no manual CI dispatch, no executed tests or rendered acceptance. Existing command execution, secret masking, authentication, schedule writes, and provider/skill operations remain unchanged. Hover-only follow-through and redundant declarations do not count independently. Pending compact/RTL keyboard checks, guardrails, typecheck and canonical palette regeneration/parity at the consolidated gate.

**New cadence progress: 170 / 1,000 implemented, 0 / 1,000 qualified; block 1: 170 / 250.** 80 refinements remain before the first owner checkpoint.

### Block 1 — continuation: directory picker and Settings

| ID | Product refinement | Evidence commit |
| --- | --- | --- |
| C0171 | Directory tree restores a visible keyboard focus ring previously suppressed by shadow-tree style overrides | `159070fd` |
| C0172 | Directory path entry, suggestions and resolved path keep consistent technical reading direction | `159070fd`, `2807517f` |
| C0173 | Selected path gains a distinct bounded reading surface | `2807517f` |
| C0174 | Compact directory navigation controls balance across the available width | `2807517f` |
| C0175 | Compact directory suggestion rows retain larger pointer targets | `2807517f` |
| C0176 | Model provider groups and model row identities isolate authored direction | `7532af3b` |
| C0177 | Model and server no-match messages preserve the direction of the exact search text | `7532af3b`, `d2da54ba` |
| C0178 | Server default-status error remains visible even when filtering yields no rows | `d2da54ba` |
| C0179 | Server version identity preserves technical ordering beside authored names | `d2da54ba` |
| C0180 | Server editor error follows authored direction and URL input keeps technical ordering | `27f95956`, `56bfaf95` |
| C0181 | Collapsed model group chevron follows the navigation direction in RTL | `56bfaf95` |
| C0182 | Model empty-catalog recovery action wraps within the available width | `56bfaf95` |
| C0183 | Very narrow Settings model rows reserve reading width and preserve default action targets | `56bfaf95` |
| C0184 | Very narrow server inventory reduces inset and row spacing to prioritize identity | `56bfaf95` |
| C0185 | Compact server dialog header and footer retain reading room and balanced action targets | `56bfaf95` |

Source-level implementation only. No manual CI dispatch, no executed tests, no rendered acceptance. Directory selection, connection validation, credential fields, server actions and model visibility semantics remain unchanged; default-status failure is no longer hidden by the filtered inventory. Pending compact/RTL keyboard, directory shadow-tree focus, typecheck, guardrails, and canonical palette regeneration/parity at consolidated qualification.

**New cadence progress: 185 / 1,000 implemented, 0 / 1,000 qualified; block 1: 185 / 250.** 65 refinements remain before the first owner checkpoint.

### Block 1 — continuation: Inbox

| ID | Product refinement | Evidence commit |
| --- | --- | --- |
| C0186 | Inbox search preserves authored text direction | `2b14531a` |
| C0187 | Inbox connection fields preserve technical reading direction without altering password masking | `05b65d7b` |
| C0188 | Reader context label wraps without shrinking its semantic icon | `a8aea579` |
| C0189 | Source directory keyboard focus ring stays inside the clipped scroll area | `a8aea579` |
| C0190 | Source catalog arrow follows the reading direction | `a8aea579` |
| C0191 | Very narrow source directory stacks account status below identity and reduces form inset | `a8aea579` |
| C0192 | Very narrow Inbox filter layout reserves a separate status row | `a8aea579` |
| C0193 | Very narrow reply confirmation renders each recipient/thread label and value in sequence | `a8aea579` |
| C0194 | Very narrow inbox rows prioritize sender identity above type and unread status | `a8aea579` |
| C0195 | Short reader viewport releases sticky toolbar space for message content | `a8aea579` |

Source-level implementation only. No manual CI dispatch, executed tests, rendered acceptance, or real provider writes. Existing Inbox triage, composer confirmation, connection and credential masking behavior preserved. Pending compact/RTL keyboard journeys, app typecheck, guardrails and palette parity at consolidated qualification.

**New cadence progress: 195 / 1,000 implemented, 0 / 1,000 qualified; block 1: 195 / 250.** 55 refinements remain before the first owner checkpoint.

### Block 1 — continuation: Atlas memory, proposals, queries, screens, impact and review

Evidence: the ten-file cumulative candidate `9208c45c853e59b2eec3f387615700f353e2c9ed` was checked against the previous ledger anchor; individual follow-up commits `33bf5c2c`, `68958023`, `127d9c0b` cover review, source inspector and ownership respectively. The file-level entries below refer to the pinned cumulative tree `127d9c0b92e36ba19c7468f48a9e46edaf14226d` under `packages/app-shell/src/orchestra/chapters/atlas/v2/`.

| ID | Product refinement | Evidence files |
| --- | --- | --- |
| C0196 | Memory task search can be cleared while matching rows are still visible; focus returns to the input | `memory-workspace.tsx`, `knowledge-memory.css` |
| C0197 | Memory read error text follows its authored direction | `memory-workspace.tsx` |
| C0198 | Checkpoint reader preserves the reading direction of stopped, attempted, failed and lesson text | `memory-workspace.tsx` |
| C0199 | Memory checkpoint disclosure keeps its chevron visible beside long labels | `knowledge-memory.css` |
| C0200 | Checkpoint cards keep keyboard focus inside their boundary | `knowledge-memory.css` |
| C0201 | Compact memory resume and proposal review actions use balanced reachable controls | `knowledge-memory.css` |
| C0202 | Proposal import editor preserves JSON ordering and uses a bounded monospaced reading surface | `proposal-workspace.tsx`, `proposal.css` |
| C0203 | Proposal import error follows authored direction | `proposal-workspace.tsx` |
| C0204 | Proposal association input and mapping provenance retain exact technical direction | `proposal-workspace.tsx` |
| C0205 | Missing proposal correspondences announce their empty state | `proposal-workspace.tsx` |
| C0206 | Proposal navigation chevron follows RTL direction | `proposal.css` |
| C0207 | Expanded mapping provenance is separated from its surrounding action area | `proposal.css` |
| C0208 | Compact proposal element cards fit their scrolling reading width | `proposal.css` |
| C0209 | Compact proposal source association keeps a reachable suggestion action | `proposal.css` |
| C0210 | Query question editor follows the direction of authored input and bounds long drafts | `query-workspace.tsx`, `query-workspace.css` |
| C0211 | Query plan action group announces the planning busy state | `query-workspace.tsx` |
| C0212 | Compact query model selection receives its own full-width row | `query-workspace.css` |
| C0213 | Compact query plan and result actions maintain balanced reachable targets | `query-workspace.css` |
| C0214 | Compact empty query reader reduces excessive inset | `query-workspace.css` |
| C0215 | Saved screen inventory failure is announced distinctly | `screen-workspace.tsx` |
| C0216 | Screen catalog search follows authored text direction | `screen-workspace.tsx` |
| C0217 | Compact screen source strip reserves a full-width provenance label without shrinking its icon | `screen-workspace.css` |
| C0218 | Compact screen component and saved-map reading panels retain more usable content width | `screen-workspace.css` |
| C0219 | Compact screen coverage and evidence distinguish consecutive label/value groups | `screen-workspace.css` |
| C0220 | Impact comparison revision and scope inputs preserve technical direction | `impact-workspace.tsx` |
| C0221 | Impact comparison failure and reason retain authored direction | `impact-workspace.tsx` |
| C0222 | Impact revision comparison output retains exact technical reading order | `impact-workspace.tsx` |
| C0223 | Impact search follows authored direction and filtered result count announces changes | `impact-workspace.tsx` |
| C0224 | Impact error and witness identity disclosures have reachable targets and inset focus | `impact.css` |
| C0225 | Compact impact witness records stack labels above values | `impact.css` |
| C0226 | Compact impact witness source action uses a full-width target | `impact.css` |
| C0227 | Compact impact summary distributes numeric values across balanced tracks | `impact.css` |
| C0228 | Ratification cards preserve author identity and direction of fact claim and decision reason | `review-workspace.tsx` |
| C0229 | Native manifest JSON reader preserves technical left-to-right ordering | `source-inspector.tsx` |
| C0230 | Unlinked ownership claims and territory names preserve authored reading direction | `ownership-document.tsx` |

Source-level implementation only. No CI dispatch, no executed tests or rendered acceptance. Follow-through to previous authored rule identity and already recorded screen identity is not counted again. Pending integrated typecheck, palette regeneration/parity, guardrails and responsive/RTL keyboard validation. No merge or branch creation.

**New cadence progress: 230 / 1,000 implemented, 0 / 1,000 qualified; block 1: 230 / 250.** 20 refinements remain before the first owner checkpoint.

### Block 1 — completion: Atlas Home, Discovery, Relay and Session

| ID | Product refinement | Evidence commit |
| --- | --- | --- |
| C0231 | Atlas Home recent-query load failure and empty inventory are announced distinctly | `b5fdef93` |
| C0232 | Atlas Home search submit has its own keyboard focus indication | `0708bad9` |
| C0233 | Atlas Home reading action retains both icons beside long localized text | `0708bad9` |
| C0234 | Atlas Home recent-query failure recovery wraps and keeps a full-width compact retry | `0708bad9` |
| C0235 | Atlas Home compact destination controls and intent cards retain balanced reading and action geometry | `0708bad9` |
| C0236 | Genesis provenance disclosure retains inset keyboard focus | `c710a168` |
| C0237 | Discovery suggestion disclosure keeps its icon from shrinking beside long text | `c710a168` |
| C0238 | Compact discovery question options become a readable single-column set of targets | `c710a168` |
| C0239 | Compact discovery introduction, review and question actions wrap into reachable control areas | `c710a168` |
| C0240 | Relay authored step prose, phase brief and context text isolate natural reading direction | `25c6d6ee` |
| C0241 | Relay file context preserves technical path ordering independently from surrounding prose | `25c6d6ee` |
| C0242 | Very narrow Relay step header and detail reader reduce inset to preserve content room | `25c6d6ee` |
| C0243 | Very narrow Relay phase title receives its own row and phase settings retain target size | `25c6d6ee` |
| C0244 | Very narrow Relay context rows align the text with the glyph without displacing the trailing affordance | `25c6d6ee` |
| C0245 | Very narrow Hook event editor moves fields beneath its event identity tile | `25c6d6ee` |
| C0246 | Relay step card and hook action transitions respect reduced-motion preference | `25c6d6ee` |
| C0247 | Session overflow menu stays within the viewport with wrapped labels and readable target height | `262f875e` |
| C0248 | Session permission pattern presentation wraps exact long text without hiding it | `262f875e` |
| C0249 | Session composer controls retain a visible inset keyboard focus indicator | `262f875e` |
| C0250 | Session review rail open-file and file-list controls retain inset keyboard focus | `262f875e` |

**First implementation checkpoint reached: 250 / 250.** This is a source-level ledger checkpoint, not a visual or functional qualification. No CI was manually dispatched in this continuation; no tests were executed and no rendered screenshots inspected. No merge, new branch, runtime behavior or permissions changes. Responsive/RTL, keyboard, reduced-motion, session geometry, palette regeneration/parity, typecheck and guardrails remain pending for the owner-directed 1,000-refinement qualification. The next block starts at C0251. Tests, follow-through adjustments, docs and CI lifecycle changes are excluded from the count.

**New cadence progress: 250 / 1,000 implemented, 0 / 1,000 qualified; block 1: 250 / 250.**

### Block 2 (250) — agent directory, profile, tools, toolkit, skill tree and dialogs

| ID | Product refinement | Evidence commit |
| --- | --- | --- |
| C0251 | Agent directory clear-filters restores focus to the search input | `6975f4f9` |
| C0252 | Agent directory shows the current result range visibly instead of hiding it in assistive text only | `6975f4f9`, `d48c0b56` |
| C0253 | Agent roster row keyboard focus remains inside the rounded row boundary | `d48c0b56` |
| C0254 | Agent roster filter buttons balance across three columns, stacking at very narrow widths | `d48c0b56` |
| C0255 | Agent roster pagination retains balanced reachable targets and non-shrinking icons | `d48c0b56` |
| C0256 | Agent profile working/idle transition is announced to assistive technology | `5bdfe452` |
| C0257 | Agent profile errors respect authored direction | `5bdfe452` |
| C0258 | Agent profile configuration-file loading state is announced | `5bdfe452` |
| C0259 | Agent profile unsaved state is announced when its savebar appears | `5bdfe452` |
| C0260 | Agent model availability issue follows authored direction | `7db0bd84` |
| C0261 | Agent memory empty and loading states are distinguishable in assistive reading | `1481a336` |
| C0262 | Agent memory record scope preserves technical direction and full identity | `1481a336` |
| C0263 | Agent profile section heading and edit link remain readable beside long labels | `0ba6c9ba` |
| C0264 | Agent profile disclosures retain their chevron and inset focus | `0ba6c9ba` |
| C0265 | Agent system prompt editor bounds long content within its reading surface | `0ba6c9ba` |
| C0266 | Agent prompt size and reset action retain distinct compact reading tracks | `7db0bd84`, `0ba6c9ba` |
| C0267 | Agent compact save/discard and leave confirmation controls retain balanced targets | `0ba6c9ba` |
| C0268 | Agent compact configuration actions wrap without shrinking long confirmation labels | `0ba6c9ba` |
| C0269 | Agent compact memory counts have a balanced grid with distinct label/value hierarchy | `0ba6c9ba` |
| C0270 | Agent short viewport releases sticky save/leave space to the scrolling reader | `0ba6c9ba` |
| C0271 | Agent model choices preserve authored label direction | `c7db924d` |
| C0272 | Agent numeric step editor retains technical numeric direction | `c7db924d` |
| C0273 | Agent edit dialog isolates its authored title and error direction | `2071fad9` |
| C0274 | Agent edit dialog file-loading state announces its progress | `2071fad9` |
| C0275 | Agent dialog system prompt follows authored direction with a bounded monospaced editor | `2071fad9`, `e9bdd311` |
| C0276 | Agent dialog avatar grid preserves keyboard focus inside its scroll boundary | `e9bdd311` |
| C0277 | Agent dialog compact load recovery action receives a full-width reachable target | `e9bdd311` |
| C0278 | Agent tools and engine search editors follow authored query direction | `dcdabf87` |
| C0279 | Agent tools and engine catalog technical identifiers preserve exact direction and hover identity | `dcdabf87` |
| C0280 | Agent expanded tool descriptions have a distinct boundary from their card heading | `6efc7d6d` |
| C0281 | Agent engine facts separate version, license and source details from the engine summary | `6efc7d6d` |
| C0282 | Agent compact tool/engine search recovery uses a dedicated action row | `6efc7d6d` |
| C0283 | Agent toolkit role filters balance across two compact columns and stack in very narrow panels | `6efc7d6d` |
| C0284 | Agent skill tree search respects authored direction | `493fc79f` |
| C0285 | Agent skill tree announces empty and filtered-empty inventory states | `493fc79f` |
| C0286 | Agent skill source location preserves exact technical reading direction | `493fc79f` |
| C0287 | Agent expanded skill provenance is separated from its instructions with a distinct label hierarchy | `52220d96` |
| C0288 | Agent skill tree compact clear/collapse/retry controls maintain reachable full-width targets | `52220d96` |
| C0289 | Agent skill condition reader retains content width on very narrow panels | `52220d96` |
| C0290 | Agent skill disclosure chevron respects reduced-motion preference | `52220d96` |

Source-level implementation only. Agent configuration values, permission choices, catalog contents, and runtime operations are unchanged. No manual CI dispatch, tests executed, rendered acceptance, new branch or merge. Pending responsive/RTL and keyboard journeys, typecheck, guardrails and palette regeneration/parity at the consolidated gate. The second block is incomplete.

**New cadence progress: 290 / 1,000 implemented, 0 / 1,000 qualified; block 2: 40 / 250.** 210 refinements remain before the second owner checkpoint.

### Block 2 — continuation: Dock, Maestro conversation directory and application shell

| ID | Product refinement | Evidence commit | Evidence files (basename) |
| --- | --- | --- | --- |
| C0291 | Dock profile selection and creation preserve authored label direction | `ef8e0485` | `apps-panel.tsx` |
| C0292 | Dock browser errors preserve authored text direction | `ef8e0485` | `apps-panel.tsx` |
| C0293 | Dock unavailable native browser and empty page states are announced distinctly | `ef8e0485` | `apps-panel.tsx` |
| C0294 | Dock library keyboard trap keeps focus on the dialog when no result actions exist, with visible focus | `ef8e0485` | `apps-panel-library.tsx`, `apps-panel.css` |
| C0295 | Dock history and bookmark rows preserve authored titles and technical host identity | `ef8e0485` | `apps-panel-library.tsx` |
| C0296 | Dock empty history/bookmark and download states announce their availability | `ef8e0485` | `apps-panel-library.tsx` |
| C0297 | Dock find input follows authored search direction | `ef8e0485` | `apps-panel-library.tsx` |
| C0298 | Dock find result counter announces current match and total | `ef8e0485` | `apps-panel-library.tsx` |
| C0299 | Dock vertical browser tabs support up/down keyboard navigation alongside horizontal arrows | `ef8e0485` | `apps-panel-tab-button.tsx` |
| C0300 | Dock collapsed browser tabs retain an accessible full title and loading/pinned identity | `ef8e0485` | `apps-panel-tab-button.tsx` |
| C0301 | Dock native window selector preserves full selected title and authored option direction | `ef8e0485` | `apps-panel-linux.tsx` |
| C0302 | Dock Linux catalog empty state announces its availability | `ef8e0485` | `linux-menu.tsx` |
| C0303 | Dock library and find overlays anchor to the logical end in RTL | `ef8e0485` | `apps-panel.css` |
| C0304 | Dock compact bookmark/history rows stack host metadata beneath the title | `ef8e0485` | `apps-panel.css` |
| C0305 | Dock download rows separate files and preserve full filename, progress and action targets | `ef8e0485` | `apps-panel-library.tsx`, `apps-panel.css` |
| C0306 | Dock crash recovery message wraps while retaining the recovery button | `ef8e0485` | `apps-panel.css` |
| C0307 | Dock library and tab context menu provide readable touch and keyboard targets | `ef8e0485` | `apps-panel.css` |
| C0308 | Dock browser/Linux mode controls wrap long localized labels without shrinking their icons | `ef8e0485` | `apps-panel.css` |
| C0309 | Dock compact native toolbar preserves window picker reading room | `ef8e0485` | `apps-panel.css` |
| C0310 | Dock mode transitions respect reduced-motion preference | `ef8e0485` | `apps-panel.css` |
| C0311 | Dock Linux catalog header actions wrap within its sidebar | `ef8e0485` | `linux-menu.css` |
| C0312 | Dock Linux error presentation follows authored direction and has a distinct failure surface | `ef8e0485` | `linux-menu.tsx`, `linux-menu.css` |
| C0313 | Maestro conversation search can be cleared with focus restored to the search field | `536dc7bd` | `maestro-entry.tsx`, `maestro-entry.css` |
| C0314 | Maestro conversation search follows authored direction | `536dc7bd` | `maestro-entry.tsx` |
| C0315 | Maestro conversation titles, directory fallback and current scope retain full hover identity | `536dc7bd` | `maestro-entry.tsx` |
| C0316 | Maestro compact header actions use balanced reachable targets | `536dc7bd` | `maestro-entry.css` |
| C0317 | Maestro conversation timestamps wrap within their reading column | `536dc7bd` | `maestro-entry.css` |
| C0318 | Maestro compact conversation directory retains more reading room through reduced inset | `536dc7bd` | `maestro-entry.css` |
| C0319 | Maestro team navigation footer preserves the icon and dedicated compact action target | `536dc7bd` | `maestro-entry.css` |
| C0320 | Connection recovery form preserves authored name and technical URL field direction | `536dc7bd` | `connection-recovery.tsx` |
| C0321 | Connection recovery errors follow authored direction | `536dc7bd` | `connection-recovery.tsx` |
| C0322 | Connection recovery form announces busy validation and disconnected screen announces retries | `536dc7bd` | `connection-recovery.tsx`, `connection-error.tsx` |
| C0323 | Connection recovery inputs and form remain contained at narrow widths | `536dc7bd` | `connection-recovery.css` |
| C0324 | Connection recovery compact cancel/save actions retain balanced reachable targets | `536dc7bd` | `connection-recovery.css` |
| C0325 | Connection alternate-server rows wrap long server identities and maintain accessible target height | `536dc7bd` | `connection-error.tsx`, `connection-recovery.css` |
| C0326 | Session tab preview isolates authored session/project/server labels from technical path reading direction | `536dc7bd` | `titlebar-tab-popover.tsx` |
| C0327 | Session tab preview separates technical path from header identity and gives it monospaced typography | `536dc7bd` | `titlebar-tab-popover.css` |
| C0328 | Inactive titlebar tabs reveal their close action under keyboard focus rather than pointer hover alone | `536dc7bd` | `titlebar-tab-nav.css` |
| C0329 | Titlebar tab rename field retains its own visible inset keyboard focus | `536dc7bd` | `titlebar-tab-nav.css` |
| C0330 | Global profile picker shows complete project name rather than relying on a clipped one-line label | `536dc7bd` | `sidebar.tsx`, `shell.css` |
| C0331 | Global profile picker preserves readable menu target height, including touch | `536dc7bd` | `shell.css` |
| C0332 | Mobile navigation retains a reachable last menu row and more reading room in short viewports | `536dc7bd` | `mobile-navigation.css` |

Both product commits were applied as atomic fast-forwards to the existing campaign branch. These are source-level changes, not qualification. No manual CI dispatch, executed tests, screenshots inspected, new branch or merge. Existing native browser overlays and backend operations, browser permission decisions, server connection behavior and profile selection contracts are preserved; keyboard navigation and presentation changed only. Pending native Dock visual/keyboard regression, compact/RTL, typecheck, guardrails, and canonical palette regeneration/parity at consolidated qualification.

**New cadence progress: 332 / 1,000 implemented, 0 / 1,000 qualified; block 2: 82 / 250.** 168 refinements remain before the second owner checkpoint.

### Block 2 — continuation: everyday dialogs and legacy selectors

| ID | Product refinement | Evidence commit | Evidence file |
| --- | --- | --- | --- |
| C0333 | Archived sessions list bounds vertical scrolling to the dialog | `2c461b23` | `dialog-archived-sessions.tsx` |
| C0334 | Archived sessions give restore actions and session labels separate wrapping row space | `2c461b23` | `dialog-archived-sessions.tsx` |
| C0335 | Archived session names remain readable in full with authored direction | `2c461b23` | `dialog-archived-sessions.tsx` |
| C0336 | Project edit dialog adapts scrolling to dynamic viewport height | `2c461b23` | `dialog-edit-project-v2.tsx` |
| C0337 | Project name editor follows authored input direction | `2c461b23` | `dialog-edit-project-v2.tsx` |
| C0338 | Project avatar edit overlay reveals on keyboard focus as well as pointer hover | `2c461b23` | `dialog-edit-project-v2.tsx` |
| C0339 | Project avatar guidance wraps with readable line spacing beside the preview | `2c461b23` | `dialog-edit-project-v2.tsx` |
| C0340 | Project color choices wrap without clipping at narrow widths | `2c461b23` | `dialog-edit-project-v2.tsx` |
| C0341 | Fork message selection preserves authored direction and full hover text | `2c461b23` | `dialog-fork.tsx` |
| C0342 | Fork timestamps retain bounded width and tabular numeric alignment | `2c461b23` | `dialog-fork.tsx` |
| C0343 | Legacy file picker preserves technical path direction while prioritizing filenames over long directories | `2c461b23` | `dialog-select-file.tsx` |
| C0344 | Legacy command picker keeps title and description contained with full hover identity | `2c461b23` | `dialog-select-file.tsx` |
| C0345 | Legacy session picker preserves authored title and bounded timestamp metadata | `2c461b23` | `dialog-select-file.tsx` |
| C0346 | Unpaid model dialog adapts viewport height and contains overscroll | `2c461b23` | `dialog-select-model-unpaid-v2.tsx` |
| C0347 | Unpaid model provider labels wrap with authored direction | `2c461b23` | `dialog-select-model-unpaid-v2.tsx` |
| C0348 | Unpaid model choices and provider expansion expose visible keyboard focus | `2c461b23` | `dialog-select-model-unpaid-v2.tsx` |
| C0349 | Manage models search reserves clear-button space and restores input focus after clearing | `2c461b23` | `dialog-manage-models.tsx` |
| C0350 | Manage models loading and empty states expose status semantics | `2c461b23` | `dialog-manage-models.tsx` |
| C0351 | Manage models empty search state isolates the authored search term | `2c461b23` | `dialog-manage-models.tsx` |
| C0352 | Manage models provider and model titles preserve authored label direction | `2c461b23` | `dialog-manage-models.tsx` |
| C0353 | MCP selector name and status can wrap while keeping the toggle reachable | `2c461b23` | `dialog-select-mcp.tsx` |
| C0354 | MCP selector error details preserve authored direction and full hover text | `2c461b23` | `dialog-select-mcp.tsx` |
| C0355 | Model selector popover is bounded by the viewport | `2c461b23` | `dialog-select-model.tsx` |
| C0356 | Model selector search provides visible inset focus, an accessible label and authored query direction | `2c461b23` | `dialog-select-model.tsx` |
| C0357 | Model selector clear action exposes keyboard focus and restores it to the input | `2c461b23` | `dialog-select-model.tsx` |
| C0358 | Model selector no-results state announces status and accommodates longer translated text | `2c461b23` | `dialog-select-model.tsx` |
| C0359 | Model selector provider and model rows preserve authored direction and full hover identity | `2c461b23` | `dialog-select-model.tsx` |
| C0360 | Model selector unavailable-model identity and refusal text remain inspectable with logical alignment | `2c461b23` | `dialog-select-model.tsx` |
| C0361 | Legacy model list unavailable technical model identifier preserves exact reading direction | `2c461b23` | `dialog-select-model-list.tsx` |
| C0362 | Legacy model list names and refusal metadata preserve hover identity and logical alignment | `2c461b23` | `dialog-select-model-list.tsx` |

Source-level implementation only. Existing restore, project edit, fork, file selection, model selection and MCP toggle operations are unchanged. Fixed-height virtualized model rows retain their geometry. No manual CI dispatch, tests executed, rendered acceptance, new branch or merge. Pending responsive/RTL, keyboard and selector regression journeys, typecheck, guardrails and canonical palette regeneration/parity at the consolidated gate.

**New cadence progress: 362 / 1,000 implemented, 0 / 1,000 qualified; block 2: 112 / 250.** 138 refinements remain before the second owner checkpoint.

### Block 2 — continuation: Board, Flight Engineer, Lean and Integrations

| ID | Product refinement | Evidence commit | Evidence files (basename or relative path) |
| --- | --- | --- | --- |
| C0363 | Decision directory distinguishes empty inventory from loading in assistive reading | `0d3ba77f` | `decision-panel.tsx` |
| C0364 | Decision question, options, selected answer and outcome preserve authored reading direction | `0d3ba77f` | `decision-panel.tsx` |
| C0365 | Decision reversal reason and failure text preserve authored direction | `0d3ba77f` | `decision-panel.tsx` |
| C0366 | Decision reversal radio options have distinct label and consequence tracks, selected state and keyboard focus | `0d3ba77f` | `decision-panel.tsx`, `money.css` |
| C0367 | Decision option chips wrap long labels and recommendations without overflowing their surface | `0d3ba77f` | `money.css` |
| C0368 | Money sheet header reserves space for its close control and compact action groups remain reachable | `0d3ba77f` | `money.css` |
| C0369 | Execution reader announces missing receipts and empty attempt history distinctly | `0d3ba77f` | `executions.tsx` |
| C0370 | Execution attempt and participant identities preserve technical session, branch and model ordering | `0d3ba77f` | `executions.tsx` |
| C0371 | Execution failure cause receives its own bounded, naturally directed reading surface | `0d3ba77f` | `executions.tsx`, `executions.css` |
| C0372 | Execution metric values use a balanced grid of label/value blocks | `0d3ba77f` | `executions.css` |
| C0373 | Execution model billing rows are separated by consistent rules | `0d3ba77f` | `executions.css` |
| C0374 | Compact execution load recovery has a full-width retry action | `0d3ba77f` | `executions.css` |
| C0375 | Board question inbox announces load failure, loading and empty states distinctly | `0d3ba77f` | `inbox.tsx` |
| C0376 | Board question cards preserve authored project, question, cost, and option text direction | `0d3ba77f` | `inbox.tsx` |
| C0377 | Board question reply editor follows authored input direction | `0d3ba77f` | `inbox.tsx` |
| C0378 | Answered questions isolate technical project keys from authored question text | `0d3ba77f` | `inbox.tsx` |
| C0379 | Issue history announces an empty activity stream and preserves actor/reason direction | `0d3ba77f` | `history.tsx` |
| C0380 | Issue property epic and seat names follow authored direction | `0d3ba77f` | `properties.tsx` |
| C0381 | Issue property branch, dependencies and creation session preserve technical identity | `0d3ba77f` | `properties.tsx` |
| C0382 | Board text inputs retain a visible inset keyboard focus indicator | `0d3ba77f` | `board.css` |
| C0383 | Board question answer controls wrap and retain reachable target height and stable shortcut keys | `0d3ba77f` | `board.css` |
| C0384 | Answered question disclosure retains a clear focus indication | `0d3ba77f` | `board.css` |
| C0385 | Board activity timestamps and actions wrap instead of displacing the event text | `0d3ba77f` | `board.css` |
| C0386 | Compact question reply draft and navigation action receive separate reading room | `0d3ba77f` | `board.css` |
| C0387 | Compact replay slider can occupy the full available track width | `0d3ba77f` | `board.css` |
| C0388 | Short Board inbox viewport releases sticky sidebar space | `0d3ba77f` | `board.css` |
| C0389 | Issue tab arrow-key movement follows the interface direction in RTL | `0d3ba77f` | `issue-tabs.tsx` |
| C0390 | Board rendered document headings wrap within their reading surface | `0d3ba77f` | `discussion.css` |
| C0391 | Board rendered tables distinguish their column headings from values | `0d3ba77f` | `discussion.css` |
| C0392 | Board rendered document links and disclosures have clear keyboard focus and disclosure affordance | `0d3ba77f` | `discussion.css` |
| C0393 | Meeting detail and live-session title editors preserve authored direction | `7e381d85` | `flight-engineer/detail.tsx`, `flight-engineer/session.tsx` |
| C0394 | Meeting review distinguishes an inventory with all items hidden | `7e381d85` | `flight-engineer/detail.tsx` |
| C0395 | Meeting summary preserves natural direction, paragraph breaks and readable line width | `7e381d85` | `flight-engineer/detail.tsx`, `flight-engineer/flight-engineer.css` |
| C0396 | Flight Engineer readiness loading state is announced | `7e381d85` | `flight-engineer/session.tsx` |
| C0397 | Flight Engineer key form announces pending validation without altering key masking | `7e381d85` | `flight-engineer/settings.tsx` |
| C0398 | Flight Engineer model input preserves technical identifier direction | `7e381d85` | `flight-engineer/settings.tsx` |
| C0399 | Meeting recovery inventory and confirmation titles preserve authored direction and empty state is announced | `7e381d85` | `flight-engineer/recovery.tsx` |
| C0400 | Flight Engineer current meeting home title preserves authored direction | `7e381d85` | `flight-engineer/entry.tsx` |
| C0401 | Meeting detail heading and rename action contain long authored titles | `7e381d85` | `flight-engineer/flight-engineer.css` |
| C0402 | Flight Engineer settings heading and reset confirmation wrap within their card | `7e381d85` | `flight-engineer/flight-engineer.css` |
| C0403 | Flight Engineer key form input stays bounded with visible focus and balanced compact action targets | `7e381d85` | `flight-engineer/flight-engineer.css` |
| C0404 | Meeting commitment state controls use balanced compact tracks and wrap long labels | `7e381d85` | `flight-engineer/flight-engineer.css` |
| C0405 | Meeting detail header and load-more action remain usable in narrow panels | `7e381d85` | `flight-engineer/flight-engineer.css` |
| C0406 | Meeting recovery confirmation has a separate bordered reading surface and visible status hierarchy | `7e381d85` | `flight-engineer/recovery.css` |
| C0407 | Flight Engineer home last-meeting link wraps with visible keyboard focus | `7e381d85` | `flight-engineer/host.css` |
| C0408 | Flight Engineer home action group uses balanced compact targets | `7e381d85` | `flight-engineer/host.css` |
| C0409 | Flight Engineer consent choice retains focus inside its card and dialog close keeps its target size | `7e381d85` | `flight-engineer/host.css` |
| C0410 | Lean summary and history expose their busy states | `7e381d85` | `lean-view.tsx`, `lean-detail.tsx` |
| C0411 | Lean search and error prose preserve authored direction | `7e381d85` | `lean-view.tsx`, `lean-detail.tsx` |
| C0412 | Lean partial history availability is announced | `7e381d85` | `lean-detail.tsx` |
| C0413 | Lean summary separates metric groups with responsive separators and readable coverage notes | `7e381d85` | `lean.css` |
| C0414 | Lean execution command has a distinct technical reading surface with full available hover identity | `7e381d85` | `lean-detail.tsx`, `lean.css` |
| C0415 | Lean history timestamps use tabular numerals and session controls wrap | `7e381d85` | `lean.css` |
| C0416 | Lean history bytes and tokens use consistent label/value blocks that stack at very narrow widths | `7e381d85` | `lean.css` |
| C0417 | Lean compact filter-clear and history retry controls retain full-width targets | `7e381d85` | `lean.css` |
| C0418 | Integration binding cards distinguish the bound session identity from its action list | `197162ea` | `integrations-screen.tsx`, `integrations.css` |
| C0419 | Integration confirmation dialog displays exact affected identity in a separate bounded reading surface | `197162ea` | `integrations-dialogs.tsx`, `integrations.css` |
| C0420 | Integration credential/action fields reference conditional hints only when present | `197162ea` | `integrations-dialogs.tsx` |
| C0421 | Integration resource and session validation messages are associated with their invalid inputs | `197162ea` | `integrations-dialogs.tsx` |
| C0422 | Integration technical resource/action editors bound long content in a scrollable reader | `197162ea` | `integrations.css` |
| C0423 | Integration account and target selectors retain inset keyboard focus | `197162ea` | `integrations.css` |
| C0424 | Integration binding and section actions use reachable full-width compact targets | `197162ea` | `integrations.css` |
| C0425 | Integration compact confirmation footer retains balanced action targets | `197162ea` | `integrations.css` |

Source-level implementation only. The Board decision-option CSS was further scoped to the decision reader in `7e381d85` as a follow-through and is not counted again. Three atomic fast-forward product commits on the campaign branch. No manual CI dispatch, tests executed, screenshots inspected, branch creation or merge. Existing business decisions, execution and savings calculations, capture settings/consent decisions, credential handling, integration authorization and bindings remain unchanged; presentation, keyboard navigation and accessibility metadata were refined. Pending visual, responsive/RTL, keyboard and functional regression qualification, typecheck, guardrails and canonical palette regeneration/parity at the consolidated gate. These are implementation claims, not acceptance evidence.

**New cadence progress: 425 / 1,000 implemented, 0 / 1,000 qualified; block 2: 175 / 250.** 75 refinements remain before the second owner checkpoint.

### Block 2 — completion: Session, Actions, Dock documentation and RAG Studio

| ID | Product refinement | Evidence commit | Evidence files (basename or relative path) |
| --- | --- | --- | --- |
| C0426 | Artifact inventory and detail preserve full authored artifact names and technical MIME identity | `e75a7207` | `artifacts-panel.tsx` |
| C0427 | Artifact preview failure is announced distinctly | `e75a7207` | `artifacts-panel.tsx` |
| C0428 | Artifact spreadsheet preview is a named keyboard-scrollable region with inset focus | `e75a7207` | `artifacts-panel.tsx`, `capabilities.css` |
| C0429 | Artifact spreadsheet cells wrap and expose their complete values rather than clipping them | `e75a7207` | `artifacts-panel.tsx`, `capabilities.css` |
| C0430 | Artifact spreadsheet uses alternating row surfaces to improve horizontal reading | `e75a7207` | `capabilities.css` |
| C0431 | Artifact verification disclosure has its own visible keyboard focus indication | `e75a7207` | `capabilities.css` |
| C0432 | Artifact action labels wrap and destructive action placement follows the logical reading direction | `e75a7207` | `capabilities.css` |
| C0433 | Artifact action outcome rows retain readable text without shrinking their status icons | `e75a7207` | `capabilities.css` |
| C0434 | Artifact share target inventory bounds scrolling to the dialog and respects dynamic viewport height | `e75a7207` | `capabilities.css` |
| C0435 | Artifact share selection rows reveal keyboard focus within their reading surface | `e75a7207` | `capabilities.css` |
| C0436 | Artifact share target names preserve authored direction and empty inventory is announced | `e75a7207` | `artifacts-panel.tsx` |
| C0437 | Artifact share footer uses balanced compact action targets | `e75a7207` | `capabilities.css` |
| C0438 | Compact artifact inventory wraps MIME, size and timestamp metadata | `e75a7207` | `capabilities.css` |
| C0439 | Compact artifact pagination provides a reachable load-more target | `e75a7207` | `capabilities.css` |
| C0440 | Header process inventory bounds its scrolling to the available viewport | `e75a7207` | `capabilities.css` |
| C0441 | Header process command text retains complete technical ordering and wraps instead of clipping | `e75a7207` | `capability-processes.tsx`, `capabilities.css` |
| C0442 | Running process metadata wraps PID and descendant information | `e75a7207` | `processes-panel.tsx` |
| C0443 | Process stop failure and retry action wrap within their row | `e75a7207` | `processes-panel.tsx` |
| C0444 | Process output has a bounded technical reader with visible keyboard focus | `e75a7207` | `processes-panel.tsx` |
| C0445 | Process no-output state is announced | `e75a7207` | `processes-panel.tsx` |
| C0446 | Task headline and metadata remain readable rather than clipping important identity and state | `e75a7207` | `tasks-panel.tsx` |
| C0447 | Task stop failure and retry action wrap within the task card | `e75a7207` | `tasks-panel.tsx` |
| C0448 | Expanded task statistics use a responsive grid of distinct label/value blocks | `e75a7207` | `tasks-panel.tsx` |
| C0449 | Task full-panel empty state distinguishes loading from an empty inventory and removes excessive bottom inset | `e75a7207` | `tasks-panel.tsx` |
| C0450 | Maestro record directory exposes the complete record title on hover | `e75a7207` | `maestro-record-browser.tsx` |
| C0451 | Maestro governance and findings empty states announce their availability | `e75a7207` | `governance-records.tsx` |
| C0452 | Maestro retained output becomes a named bounded keyboard-scrollable reader | `e75a7207` | `governance-records.tsx`, `maestro-record-reader.css` |
| C0453 | Maestro evidence disclosures retain a stable chevron and reachable summary height | `e75a7207` | `maestro-record-reader.css` |
| C0454 | Maestro governance provenance separates consecutive fact groups with a consistent reading rhythm | `e75a7207` | `maestro-record-reader.css` |
| C0455 | Compact Maestro record source action retains its target height and logical alignment | `e75a7207` | `maestro-record-reader.css` |
| C0456 | Compact Maestro record directory reduces excessive row inset and wraps metadata | `e75a7207` | `orchestra-governance.css` |
| C0457 | Maestro record navigation chevron follows RTL reading direction | `e75a7207` | `orchestra-governance.css` |
| C0458 | PR title, description and result headings preserve authored direction while the result URL retains technical order | `e75a7207` | `orchestra-pull-request.tsx` |
| C0459 | PR fallback content and description editor have bounded reading/editing surfaces with keyboard focus | `e75a7207` | `orchestra-pull-request.tsx`, `review.css` |
| C0460 | PR modal contains long headings and compact branch fields and footer actions remain reachable | `e75a7207` | `review.css` |
| C0461 | Actions log query follows authored input direction | `4d7da3ba` | `output-views.tsx` |
| C0462 | Actions log reader exposes its named region for keyboard and assistive navigation | `4d7da3ba` | `output-views.tsx` |
| C0463 | Actions artifact inventory announces changing result counts and exposes full artifact identity | `4d7da3ba` | `output-views.tsx` |
| C0464 | Actions run tab selected state agrees with the default keyboard tab when the route has no explicit tab | `4d7da3ba` | `detail.tsx` |
| C0465 | Actions job empty step inventory announces its state | `4d7da3ba` | `detail.tsx` |
| C0466 | Actions numeric run-attempt editor retains technical direction | `4d7da3ba` | `detail.tsx` |
| C0467 | Actions horizontal log reader keeps line numbers fixed beside the corresponding source lines | `4d7da3ba` | `actions-run.css` |
| C0468 | Compact Actions log toolbar reserves a full-width search row and balances refresh/download targets | `4d7da3ba` | `actions-run.css` |
| C0469 | Compact Actions log gutter uses narrower spacing without changing retained lines | `4d7da3ba` | `actions-run.css` |
| C0470 | Actions job and artifact row actions retain dedicated compact control space | `4d7da3ba` | `actions-run.css` |
| C0471 | Actions source editor highlights the unpublished draft state distinctly and announces it | `4d7da3ba` | `source-view.tsx`, `actions-source.css` |
| C0472 | Actions source discard confirmation wraps explanatory text separately from decision controls | `4d7da3ba` | `source-view.tsx`, `actions-source.css` |
| C0473 | Actions immutable source revision exposes the complete reference on hover | `4d7da3ba` | `source-view.tsx` |
| C0474 | Actions source editor bounds its vertical resize and isolates scrolling | `4d7da3ba` | `actions-source.css` |
| C0475 | Actions source diagnostics retain separate readable list rows | `4d7da3ba` | `actions-source.css` |
| C0476 | Actions compact source toolbar and confirmation buttons use balanced reachable targets | `4d7da3ba` | `actions-source.css` |
| C0477 | Actions connection, capability and policy settings announce loading/empty inventory states | `4d7da3ba` | `settings.tsx` |
| C0478 | Actions resource dialog title follows authored text direction | `4d7da3ba` | `resource-dialogs.tsx` |
| C0479 | Actions native policy definition in the resource dialog has a named keyboard-scrollable reader and clear disclosure focus | `4d7da3ba` | `resource-dialogs.tsx`, `actions-dialogs.css` |
| C0480 | Actions resource review context is visually distinct from editable fields | `4d7da3ba` | `actions-dialogs.css` |
| C0481 | Actions compact resource-dialog footer maintains a dedicated balanced action row | `4d7da3ba` | `actions-dialogs.css` |
| C0482 | Actions expanded connection details receive a distinct visual boundary | `4d7da3ba` | `actions-settings.css` |
| C0483 | Actions compact settings facts stack labels and values and distinguish consecutive facts | `4d7da3ba` | `actions-settings.css` |
| C0484 | Actions compact settings action group occupies the available width | `4d7da3ba` | `actions-settings.css` |
| C0485 | Dock document and folder names preserve full path hover identity and technical direction | `4d7da3ba` | `orchestra-evidence-docs.tsx` |
| C0486 | Dock document, file and terminal errors preserve authored reading direction | `4d7da3ba` | `orchestra-evidence-docs.tsx`, `orchestra-evidence-files.tsx`, `orchestra-evidence-terminal.tsx` |
| C0487 | Dock binary document unavailable-preview state is announced | `4d7da3ba` | `orchestra-evidence-docs.tsx` |
| C0488 | Dock raw document reader preserves exact text in a bounded, named keyboard-scrollable surface | `4d7da3ba` | `orchestra-evidence-docs.tsx`, `orchestra-dock.css` |
| C0489 | Dock documentation tree uses a consistent hierarchy rule and wraps long technical names without shrinking icons | `4d7da3ba` | `orchestra-dock.css` |
| C0490 | Dock compact pane tabs, full paths, navigation and retry actions retain readable layout and accessible targets | `4d7da3ba` | `orchestra-dock.css` |
| C0491 | RAG source admission and question forms expose their busy states | `e9ea4c9a` | `rag-studio/files.tsx`, `rag-studio/question.tsx` |
| C0492 | RAG cuts reader exposes loading and distinguishes missing recorded content | `e9ea4c9a` | `rag-studio/files.tsx` |
| C0493 | RAG diagnosis trace exposes full source identity, exact revision ordering and a named prompt reader | `e9ea4c9a` | `rag-studio/question.tsx` |
| C0494 | RAG maintenance pass and comparison sections announce pending work and empty comparison results | `e9ea4c9a` | `rag-studio/maintain.tsx` |
| C0495 | RAG pipeline numeric and model identifier fields retain technical reading direction | `e9ea4c9a` | `rag-studio/maintain.tsx` |
| C0496 | RAG diagnosis expanded trace and omitted passage list retain distinct reading boundaries | `e9ea4c9a` | `rag-studio/studio.css` |
| C0497 | RAG maintenance comparison distinguishes changed result rows with a restrained edge marker and wrapping label | `e9ea4c9a` | `rag-studio/studio.css` |
| C0498 | RAG compact evidence reader error recovery receives a dedicated retry target | `e9ea4c9a` | `rag-studio/studio.css` |
| C0499 | RAG compact question result retains a dedicated save action and readable question heading | `e9ea4c9a` | `rag-studio/studio.css` |
| C0500 | RAG compact maintenance pass and compare actions retain balanced reachable controls | `e9ea4c9a` | `rag-studio/studio.css` |

Source-level implementation checkpoint only. Three atomic product commits were applied to the existing craft branch. The follow-through correction in `e9ea4c9a` confines the separate Dock path row to the compact pane and is not counted again. Grouped declarations supporting the same user-facing refinement count once; counts are implementation entries rather than a test or visual acceptance count. No manual CI dispatch, executed tests, rendered screenshots, new branch or merge. Functional logic for artifact and process operations, PR creation, provider actions, source publication, and RAG storage and pipeline settings remains unchanged. The second implementation block is complete; qualification, including typecheck, palette parity, guardrails, compact/RTL, keyboard and visual regression checks, remains pending for the owner-directed consolidated gate.

**New cadence progress: 500 / 1,000 implemented, 0 / 1,000 qualified; block 2: 250 / 250.** Block 3 starts at C0501.

### Block 3 — continuation: Composer docks, recovery, provider onboarding and selectors

| ID | Product refinement | Evidence commit | Evidence files (basename) |
| --- | --- | --- | --- |
| C0501 | Follow-up dock exposes one keyboard-operable disclosure instead of nested interactive controls | `2614945e` | `session-followup-dock.tsx` |
| C0502 | Collapsed follow-up preview preserves authored direction and full hover identity | `2614945e` | `session-followup-dock.tsx` |
| C0503 | Follow-up inventory has bounded scrolling and readable scroll affordance | `2614945e` | `session-followup-dock.tsx` |
| C0504 | Queued follow-up rows wrap the full message and retain separated action space | `2614945e` | `session-followup-dock.tsx` |
| C0505 | Follow-up sending state identifies the affected message and inventory | `2614945e` | `session-followup-dock.tsx` |
| C0506 | Revert dock exposes one keyboard-operable disclosure instead of nested interactive controls | `2614945e` | `session-revert-dock.tsx` |
| C0507 | Collapsed restore preview preserves authored direction and full hover identity | `2614945e` | `session-revert-dock.tsx` |
| C0508 | Restore inventory preserves full message text, wraps actions and separates rows | `2614945e` | `session-revert-dock.tsx` |
| C0509 | Restore inventory contains scrolling and exposes the active restore state | `2614945e` | `session-revert-dock.tsx` |
| C0510 | Todo dock exposes a single keyboard-operable disclosure with expanded-state semantics | `2614945e` | `session-todo-dock.tsx` |
| C0511 | Todo dock preview preserves authored direction and complete hover text | `2614945e` | `session-todo-dock.tsx` |
| C0512 | Todo inventory retains scroll affordance and contains scrolling | `2614945e` | `session-todo-dock.tsx` |
| C0513 | Agent question text and option descriptions preserve authored reading direction | `2614945e` | `session-question-dock.tsx` |
| C0514 | Agent question progress exposes the current step to assistive reading | `2614945e` | `session-question-dock.tsx` |
| C0515 | Agent question dock exposes the collapsed/expanded and submitting states | `2614945e` | `session-question-dock.tsx` |
| C0516 | Custom question answer editor has a named field and authored reading direction | `2614945e` | `session-question-dock.tsx` |
| C0517 | Custom question answer editing does not submit Enter while an IME composition is active | `2614945e` | `session-question-dock.tsx` |
| C0518 | Permission reply controls expose the responding state without changing grant decisions | `2614945e` | `session-permission-dock.tsx` |
| C0519 | Permission hook prose and exact requested pattern identities retain appropriate reading direction | `2614945e` | `session-permission-dock.tsx` |
| C0520 | Execution recovery card contains long content and exposes pending recovery state | `2614945e` | `execution-recovery-notice.tsx` |
| C0521 | Execution recovery load failure and retry wrap without pushing controls outside the card | `2614945e` | `execution-recovery-notice.tsx` |
| C0522 | Execution recovery attempt disclosure retains visible keyboard focus and a separate exact identifier surface | `2614945e` | `execution-recovery-notice.tsx` |
| C0523 | Execution recovery tool receipts distinguish tool identity, call reference and readable evidence | `2614945e` | `execution-recovery-notice.tsx` |
| C0524 | Execution recovery evidence and note inputs preserve authored direction and visible focus | `2614945e` | `execution-recovery-notice.tsx` |
| C0525 | Execution recovery resolution actions wrap and retain keyboard focus and target height | `2614945e` | `execution-recovery-notice.tsx` |
| C0526 | Reviewed execution records separate the note and consecutive tool receipts | `2614945e` | `execution-recovery-notice.tsx` |
| C0527 | Session history recovery distinguishes failure from ongoing recovery and retains a reachable retry | `2614945e` | `history-recovery-notice.tsx` |
| C0528 | Timeline error cards preserve paragraph breaks and wrap long text and recovery action labels | `2614945e` | `timeline-error-row.tsx` |
| C0529 | Timeline diff expansion controls reference the actual controlled list | `2614945e` | `timeline-diff-summary-row.tsx` |
| C0530 | Timeline diff filenames and directories preserve exact technical ordering and full hover identity | `2614945e` | `timeline-diff-summary-row.tsx` |
| C0531 | Shared confirmation footer accommodates long action labels at compact widths | `2614945e` | `dialog-confirm-choice.tsx` |
| C0532 | Provider picker keyboard navigation scrolls the focused result into view | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0533 | Provider picker Enter respects composition and pending state and does not duplicate native button activation | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0534 | Provider picker search field has a named input and authored direction | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0535 | Provider inventory contains scrolling with a visible scrollbar | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0536 | Provider inventory rows wrap complete provider names and expose a distinct keyboard focus ring | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0537 | Provider group headings and empty inventory remain readable and the empty state is announced | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0538 | Provider authentication method choices distinguish title from hint and retain visible focus | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0539 | Provider key form exposes its pending submission state | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0540 | Provider connection label and authorization-code inputs preserve appropriate authored and technical direction | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0541 | Provider connection failures wrap and retain authored direction | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0542 | Provider sign-in waiting and progress states are announced | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0543 | Provider connection content scrolls within the available dialog height and accommodates a wrapping heading | `9eab31a8` | `dialog-connect-provider.tsx` |
| C0544 | Custom provider form contains scrolling within the dynamic viewport | `9eab31a8` | `dialog-custom-provider.tsx` |
| C0545 | Custom provider form exposes pending save state | `9eab31a8` | `dialog-custom-provider.tsx` |
| C0546 | Custom provider ID, model ID, URL and header name preserve technical reading direction | `9eab31a8` | `dialog-custom-provider.tsx` |
| C0547 | Custom provider and model display-name editors preserve authored reading direction | `9eab31a8` | `dialog-custom-provider.tsx` |
| C0548 | Custom provider model and header entries use bounded wrapping rows with distinct visual boundaries | `9eab31a8` | `dialog-custom-provider.tsx` |
| C0549 | Custom provider submit action remains reachable at compact widths | `9eab31a8` | `dialog-custom-provider.tsx` |
| C0550 | Model tooltip displays complete values in an aligned responsive label/value grid | `9eab31a8` | `model-tooltip.tsx` |
| C0551 | Legacy model tooltip wraps long content within the viewport | `9eab31a8` | `model-tooltip.tsx` |
| C0552 | Model tooltip context limit uses the active locale for number formatting | `9eab31a8` | `model-tooltip.tsx` |
| C0553 | Prompt project picker bounds its menu and list scrolling to the available viewport | `9eab31a8` | `prompt-project-selector.tsx` |
| C0554 | Prompt project search and clear controls expose their keyboard focus and search identity | `9eab31a8` | `prompt-project-selector.tsx` |
| C0555 | Prompt project server headings and selected project labels preserve readable authored identity | `9eab31a8` | `prompt-project-selector.tsx` |
| C0556 | Prompt workspace picker bounds its existing-workspace submenu and exposes complete workspace paths | `9eab31a8` | `prompt-workspace-selector.tsx` |
| C0557 | Prompt Git status retains exact branch reading direction and hover identity | `9eab31a8` | `prompt-workspace-selector.tsx` |
| C0558 | Server edit form preserves appropriate technical URL and authored label direction | `9eab31a8` | `dialog-select-server.tsx` |
| C0559 | Server form credential fields wrap into available columns without changing their masking | `9eab31a8` | `dialog-select-server.tsx` |
| C0560 | Server list action column reserves less space while retaining its target | `9eab31a8` | `dialog-select-server.tsx` |
| C0561 | Subagent model picker preserves full provider/model identity and wraps availability explanations | `9eab31a8` | `subagent-model-picker.tsx` |

Source-level implementation only. Two atomic product commits were applied to the existing campaign branch. Related declarations implementing one user-facing behavior are grouped, not counted separately. No manual CI dispatch, tests executed, rendered screenshots, new branch or merge. No changes to credential masking, authorization policies, grant/deny decisions, session recovery decisions or backend contracts. Keyboard interaction, authored reading direction, disclosure structure and presentation were refined. Regression qualification remains pending, including the changed disclosure hit targets, keyboard/focus behavior, provider form geometry, IME, typecheck, guardrails and visual/palette parity. This is a partial implementation checkpoint, not acceptance evidence.

**New cadence progress: 561 / 1,000 implemented, 0 / 1,000 qualified; block 3: 61 / 250.**

### Block 3 — continuation: file review, session context, general settings, Relay and Hooks

| ID | Product refinement | Evidence commit | Evidence files (basename) |
| --- | --- | --- | --- |
| C0562 | File-search keyboard selection ignores composition and modified keystrokes instead of opening a file unexpectedly | `a52fd950` | `session-file-list-v2.tsx` |
| C0563 | File search results preserve technical directory and filename direction | `a52fd950` | `session-file-list-v2.tsx` |
| C0564 | File browser hides placeholder results during a new query and prevents stale keyboard selection | `a52fd950` | `session-file-browser-tab.tsx` |
| C0565 | File browser distinguishes search failure from an empty result and offers retry | `a52fd950` | `session-file-browser-tab.tsx` |
| C0566 | File browser project title preserves authored identity and full hover text | `a52fd950` | `session-file-browser-tab.tsx` |
| C0567 | File browser empty preview announces its open-file guidance | `a52fd950` | `session-file-browser-tab.tsx` |
| C0568 | Review search supports Escape to clear and associates the highlighted result with the filter input | `a52fd950` | `review-panel-v2.tsx` |
| C0569 | Review sidebar distinguishes loading and empty search results in assistive navigation | `a52fd950` | `review-panel-v2.tsx` |
| C0570 | Review detail loading is announced and failure text wraps within the reader | `a52fd950` | `review-panel-v2.tsx` |
| C0571 | Session context statistics use a responsive grid with distinct label/value surfaces and readable numbers | `a52fd950` | `session-context-tab.tsx` |
| C0572 | Session raw-message disclosure separates message role, technical ID and time without clipping the identity | `a52fd950` | `session-context-tab.tsx` |
| C0573 | Session context breakdown uses a readable aligned legend with numeric values alongside the visual bar | `a52fd950` | `session-context-tab.tsx` |
| C0574 | Session context breakdown exposes its existing estimation note rather than hiding it | `a52fd950` | `session-context-tab.tsx` |
| C0575 | Session context system-prompt reader contains long content and preserves authored direction | `a52fd950` | `session-context-tab.tsx` |
| C0576 | Session export heading and action wrap into the available reading width | `a52fd950` | `session-context-tab.tsx` |
| C0577 | Open-in-app controls expose pending state and keep the app menu within the viewport with readable labels | `a52fd950` | `open-in-app-v2.tsx` |
| C0578 | General live-key form fits narrow settings panels with balanced action targets and unchanged masking | `a52fd950` | `general.tsx`, `settings-v2.css` |
| C0579 | Pinch-zoom settings distinguish pending state and present failure feedback within the row | `a52fd950` | `general.tsx`, `settings-v2.css` |
| C0580 | Compact shell error retry retains an accessible action target | `a52fd950` | `settings-v2.css` |
| C0581 | New-session composition adapts to short viewports without clipping the project controls | `a52fd950` | `new-session-view.tsx` |
| C0582 | New-session project/workspace metadata wraps within the available header width | `a52fd950` | `new-session-view.tsx` |
| C0583 | New-session provider guidance and dismiss control wrap within the viewport and expose visible keyboard focus | `a52fd950` | `new-session-view.tsx` |
| C0584 | Relay execution list supports arrow, Home and End navigation with a single keyboard entry point | `8f800848` | `executions.tsx` |
| C0585 | Relay execution list exposes full run identity and wraps authored run metadata | `8f800848` | `executions.tsx`, `relay.css` |
| C0586 | Relay execution inventory and missing receipt states announce their availability | `8f800848` | `executions.tsx` |
| C0587 | Relay execution selection indicator follows RTL reading direction | `8f800848` | `relay.css` |
| C0588 | Relay receipt overflow menu exposes its expanded state | `8f800848` | `receipt.tsx` |
| C0589 | Relay parked receipt preserves technical failing-check identifiers | `8f800848` | `receipt.tsx` |
| C0590 | Relay failure and escalation notices expose appropriate alert/status semantics and preserve authored reason text | `8f800848` | `receipt.tsx`, `details-workflow.tsx` |
| C0591 | Relay phase cards preserve full phase names and wrap long headings | `8f800848` | `receipt.tsx`, `relay.css` |
| C0592 | Relay step reader separates technical step identifier from authored note | `8f800848` | `receipt.tsx` |
| C0593 | Relay check evidence uses a bounded named keyboard-scrollable reader with separate technical ID and output surface | `8f800848` | `receipt.tsx`, `details-workflow.tsx`, `relay.css` |
| C0594 | Relay audit distinguishes loading, missing and failed evidence and announces pending refresh | `8f800848` | `receipt.tsx` |
| C0595 | Relay ledger export exposes pending state and announces export errors | `8f800848` | `receipt.tsx` |
| C0596 | Relay step detail raw JSON has named keyboard-scrollable technical reader | `8f800848` | `details.tsx`, `relay.css` |
| C0597 | Relay recorded sent input has a named keyboard-scrollable authored reader | `8f800848` | `details-workflow.tsx`, `relay.css` |
| C0598 | Relay empty step detail announces its state | `8f800848` | `details.tsx` |
| C0599 | Relay node rename preserves authored input direction and avoids blur during IME composition | `8f800848` | `details.tsx` |
| C0600 | Relay waiting and failure icons retain their geometry next to long explanations | `8f800848` | `relay.css` |
| C0601 | Relay compact execution filters and receipt actions use balanced reachable targets | `8f800848` | `relay.css` |
| C0602 | Relay compact audit facts stack label above value while retaining the full step comparison table | `8f800848` | `relay.css` |
| C0603 | Hook activity filter and names preserve authored direction without changing existing subject redaction | `8f800848` | `hook-activity.tsx` |
| C0604 | Hook sample fields retain technical direction and result messages preserve authored direction | `8f800848` | `hook-activity.tsx` |
| C0605 | Hook activity session action wraps, and navigation glyphs follow RTL reading direction | `8f800848` | `relay-hooks-refinement.css` |
| C0606 | Hook activity compact filters and rows retain readable control space | `8f800848` | `relay-hooks-refinement.css` |

Source-level implementation only. Two atomic product commits were applied to the existing campaign branch. Related declarations implementing one user-facing behavior are grouped. No manual CI dispatch, tests executed, screenshots inspected, branch creation or merge. Changes are confined to UI presentation, search state and keyboard navigation; no backend contracts, run verdicts, receipt data, grant decisions, credential masking, hook execution or subject redaction were changed. Pending qualification includes search error and stale-result journeys, virtualized keyboard selection, IME, compact layout, RTL, receipt evidence, typecheck, palette parity and guardrails. This remains an implementation checkpoint, not acceptance evidence.

**New cadence progress: 606 / 1,000 implemented, 0 / 1,000 qualified; block 3: 106 / 250.** 144 refinements remain before the third owner checkpoint.

### Block 3 — continuation: shared session readers, routed settings and status popovers

| ID | Product refinement | Evidence commit | Evidence files (basename) |
| --- | --- | --- | --- |
| C0607 | Clickable attachment cards expose keyboard activation and an actual focus target | `7735d790` | `attachment-card-v2.tsx` |
| C0608 | Attachment titles preserve authored reading direction and full hover identity | `7735d790` | `attachment-card-v2.tsx` |
| C0609 | Attachment cards expose pressed feedback and contain long subtitle text | `7735d790` | `attachment-card-v2.css` |
| C0610 | Comment attachments expose exact source path and line identity with technical reading direction | `7735d790` | `comment-card-v2.tsx` |
| C0611 | Comment attachment tooltips contain long content within the viewport | `7735d790` | `comment-card-v2.tsx` |
| C0612 | File search control is bounded by the viewport and allows the search field to shrink | `7735d790` | `file-search.tsx` |
| C0613 | File search input has an accessible name, authored direction and visible keyboard focus | `7735d790` | `file-search.tsx` |
| C0614 | File search does not forward keystrokes during IME composition | `7735d790` | `file-search.tsx` |
| C0615 | File search match count is announced and uses a compact numeric gutter | `7735d790` | `file-search.tsx` |
| C0616 | File search previous, next and close buttons retain visible keyboard focus | `7735d790` | `file-search.tsx` |
| C0617 | Session retry replaces a hover-only truncated message with an expandable bounded reader | `7735d790` | `session-retry.tsx` |
| C0618 | Session retry icon and countdown retain stable reading geometry alongside long explanations | `7735d790` | `session-retry.tsx` |
| C0619 | Read inspection source, baseline, representation and Git evidence retain technical reading direction | `7735d790` | `read-inspection-card.tsx` |
| C0620 | Read inspection expanded source and range disclosures distinguish technical details from their headings | `7735d790` | `read-inspection.css` |
| C0621 | Read inspection raw output retains its visible inset keyboard focus | `7735d790` | `read-inspection.css` |
| C0622 | Read inspection delivery status has a distinct evidence surface with verified-complete indication | `7735d790` | `read-inspection-card.tsx`, `read-inspection.css` |
| C0623 | Read inspection continuation/replay commands occupy separate bounded rows from their copy actions | `7735d790` | `read-inspection-card.tsx`, `read-inspection.css` |
| C0624 | Compact read inspection facts retain a consistent label/value boundary and reachable copy targets | `7735d790` | `read-inspection.css` |
| C0625 | Review empty changes state is announced | `7735d790` | `session-review-empty-changes-v2.tsx` |
| C0626 | Review initialization action exposes its pending state | `7735d790` | `session-review-empty-no-git-v2.tsx` |
| C0627 | Review empty screens retain reachable content and actions in short viewports | `7735d790` | `session-review-v2.css` |
| C0628 | Tool error cards preserve authored reading direction and wrap full title/subtitle instead of clipping | `7735d790` | `tool-error-card-v2.tsx`, `tool-error-card-v2.css` |
| C0629 | Tool error expanded evidence occupies a distinct readable bordered surface | `7735d790` | `tool-error-card-v2.css` |
| C0630 | Tool error disclosure chevron follows RTL reading direction | `7735d790` | `tool-error-card-v2.css` |
| C0631 | Routed settings sections have named regions associated with their headings | `81384588` | `settings-sec.tsx` |
| C0632 | Saved permission resources retain exact technical identity within a distinct bounded surface | `81384588` | `saved-permissions-section.tsx`, `settings-view.css` |
| C0633 | Saved permission removal shows which row is pending and prevents concurrent removal from obscuring it | `81384588` | `saved-permissions-section.tsx` |
| C0634 | Trusted project paths retain exact technical identity and wrap within their row | `81384588` | `trust-section.tsx`, `settings-view.css` |
| C0635 | Trusted project revoke action exposes the affected pending row and refreshing inventory | `81384588` | `trust-section.tsx` |
| C0636 | Routed model catalog distinguishes loading/empty/filter-empty states | `81384588` | `settings-view.tsx` |
| C0637 | Routed model search follows authored direction and complete model identity is available on hover | `81384588` | `settings-view.tsx` |
| C0638 | Routed model catalog rows retain readable identity and wrapping default-model actions | `81384588` | `settings-view.tsx`, `settings-view.css` |
| C0639 | Routed agent catalog keeps agent names and descriptions inspectable and preserves model identity | `81384588` | `capabilities-section.tsx`, `settings-view.css` |
| C0640 | Routed agent and MCP catalog empty/loading states are announced | `81384588` | `capabilities-section.tsx` |
| C0641 | Routed agent open-chat action exposes its pending state | `81384588` | `capabilities-section.tsx` |
| C0642 | Routed MCP cards preserve endpoint/error direction and full service name | `81384588` | `capabilities-section.tsx` |
| C0643 | Routed MCP card exposes pending connection state | `81384588` | `capabilities-section.tsx` |
| C0644 | Routed agent and MCP cards wrap status metadata and retain balanced compact footer actions | `81384588` | `settings-view.css` |
| C0645 | Compact settings navigation uses balanced tracks, stacking at ultra-narrow widths | `81384588` | `settings-view.css` |
| C0646 | Compact permission selectors retain equal-width reachable targets separate from their descriptions | `81384588` | `settings-view.css` |
| C0647 | Compact saved permission and trust rows retain full-width action targets | `81384588` | `settings-view.css` |
| C0648 | Short settings viewports release sticky navigation to preserve reading room | `81384588` | `settings-view.css` |
| C0649 | Service status popovers fit their bounded viewport and their inventories contain scrolling | `7b4301d4` | `status-popover-body.tsx`, `status-popover.tsx` |
| C0650 | Server status rows retain keyboard focus indication and identify the active server | `7b4301d4` | `status-popover-body.tsx` |
| C0651 | Server status management action accommodates long labels | `7b4301d4` | `status-popover-body.tsx` |
| C0652 | MCP and LSP status inventories announce empty states | `7b4301d4` | `status-popover-body.tsx` |
| C0653 | MCP status row exposes a single named switch rather than nesting a switch in a button | `7b4301d4` | `status-popover-body.tsx` |
| C0654 | MCP status inventory exposes pending service state and disables unavailable concurrent toggles | `7b4301d4` | `status-popover-body.tsx` |
| C0655 | MCP and LSP status names and authentication guidance wrap without obscuring the controls | `7b4301d4` | `status-popover-body.tsx` |
| C0656 | Shared server tooltip bounds long server identity and version within the viewport | `7b4301d4` | `server-row.tsx` |
| C0657 | Shared server rows preserve authored name and technical version direction | `7b4301d4` | `server-row.tsx` |
| C0658 | Server credential summary wraps username text without changing password masking | `7b4301d4` | `server-row.tsx` |
| C0659 | Retained research result distinguishes terminal and unverified states from answer prose | `7b4301d4` | `research-result.tsx` |
| C0660 | Retained research limitations have a distinct reading treatment without changing their content | `7b4301d4` | `research-result.tsx` |
| C0661 | Research document choices retain reachable targets and identify the pending selection | `7b4301d4` | `research-result.tsx` |
| C0662 | Research selected document has a bounded-width reading surface and distinct heading | `7b4301d4` | `research-result.tsx` |

Source-level implementation checkpoint. Three atomic fast-forward product commits were applied to the existing campaign branch. Related declarations supporting the same user-facing outcome are grouped. The follow-through correction in `7b4301d4` keeps the read-inspection copy live region mounted and is not counted separately. No manual CI dispatch, tests executed, rendered screenshots, new branch or merge. Existing backend contracts, read receipt verification, research provenance, credential masking, permission semantics and authorization rules remain unchanged. UI activation and pending-state handling changed in attachment cards, file search, saved permission removal and the MCP status switch. Pending qualification includes shared session components, virtualized retry disclosures, keyboard/IME, compact/RTL, provider and service status, responsive settings, typecheck, palette parity and guardrails. Counts describe implemented refinements, not acceptance evidence.

**New cadence progress: 662 / 1,000 implemented, 0 / 1,000 qualified; block 3: 162 / 250.** 88 refinements remain before the third owner checkpoint.

### Block 3 — continuation: shared controls, line comments and Review navigation

| ID | Product refinement | Evidence commit | Evidence files (basename) |
| --- | --- | --- | --- |
| C0663 | Line comment text and selection metadata preserve authored reading direction | `dcbd9434` | `line-comment-v2.tsx` |
| C0664 | Line comment editor associates its visible label with its text area | `dcbd9434` | `line-comment-v2.tsx` |
| C0665 | Line comment mention inventory renders the navigable result set rather than hiding options beyond the first ten | `dcbd9434` | `line-comment-v2.tsx` |
| C0666 | Line comment mention keyboard navigation keeps the active result in its own scroll viewport | `dcbd9434` | `line-comment-v2.tsx` |
| C0667 | Line comment mention list exposes the active option to assistive technology | `dcbd9434` | `line-comment-v2.tsx` |
| C0668 | Line comment mention paths preserve technical directory and filename ordering | `dcbd9434` | `line-comment-v2.tsx` |
| C0669 | Line comment editor and mention inventory remain bounded in short viewports | `dcbd9434` | `line-comment-v2.css` |
| C0670 | Line comment display separates source selection metadata from the authored comment | `dcbd9434` | `line-comment-v2.css` |
| C0671 | Compact line comment footer separates selection context from reachable actions | `dcbd9434` | `line-comment-v2.css` |
| C0672 | Shared select supplies an explicit empty-selection placeholder fallback | `dcbd9434` | `select-v2.tsx` |
| C0673 | Shared select exposes full option identity and isolates authored labels in both value and menu | `dcbd9434` | `select-v2.tsx`, `select-v2.css` |
| C0674 | Shared select exposes invalid state on its trigger | `dcbd9434` | `select-v2.tsx` |
| C0675 | Shared select menu options retain larger targets on coarse-pointer devices | `dcbd9434` | `select-v2.css` |
| C0676 | Segmented control keyboard navigation wraps across enabled options | `dcbd9434` | `segmented-control-v2.tsx` |
| C0677 | Segmented control ignores composition and modified navigation shortcuts | `dcbd9434` | `segmented-control-v2.tsx` |
| C0678 | Segmented control group exposes its disabled state | `dcbd9434` | `segmented-control-v2.tsx` |
| C0679 | Segmented controls accommodate long localized labels in their equal-height tracks | `dcbd9434` | `segmented-control-v2.tsx`, `segmented-control-v2.css` |
| C0680 | Segmented controls retain larger targets on coarse-pointer devices | `dcbd9434` | `segmented-control-v2.css` |
| C0681 | Standalone text input and textarea preserve explicit caller-provided accessibility validation state | `dcbd9434` | `text-input-v2.tsx`, `textarea-v2.tsx` |
| C0682 | Dialog autofocus skips disabled targets and scrolls the requested focus target into view | `dcbd9434` | `dialog-v2.tsx` |
| C0683 | Compact dialog footers accommodate long action labels with balanced targets | `dcbd9434` | `dialog-v2.css` |
| C0684 | Dialog close action has a larger touch target without altering desktop geometry | `dcbd9434` | `dialog-v2.css` |
| C0685 | Toast messages preserve authored direction and allow users to select the displayed text | `dcbd9434` | `toast-v2.tsx`, `toast-v2.css` |
| C0686 | Compact toast actions retain balanced space and reachable targets | `dcbd9434` | `toast-v2.css` |
| C0687 | Shared tab close control supports Enter and Space activation while respecting disabled state | `5a7197b7` | `tabs-v2.tsx` |
| C0688 | Settings tabs wrap labels and keep their icons visible instead of losing content to clipping | `5a7197b7` | `tabs-v2.tsx`, `tabs-v2.css` |
| C0689 | Tab panel scrolling stays contained within its own reading surface | `5a7197b7` | `tabs-v2.css` |
| C0690 | Settings tabs retain larger touch targets on coarse-pointer devices | `5a7197b7` | `tabs-v2.css` |
| C0691 | Inline input exposes the complete prefix label and authored reading direction | `5a7197b7` | `inline-input-v2.tsx` |
| C0692 | Inline input preserves explicit caller-provided accessibility validation state | `5a7197b7` | `inline-input-v2.tsx` |
| C0693 | Review sidebar filter uses authored direction and returns focus to the search field when cleared | `5a7197b7` | `session-review-v2.tsx` |
| C0694 | Review sidebar resize separator exposes its current width and supports keyboard adjustment within existing bounds | `5a7197b7` | `session-review-v2.tsx` |
| C0695 | Review sidebar resize handle retains its full hit area and visible keyboard focus | `5a7197b7` | `session-review-v2.css` |
| C0696 | Review navigation disables redundant previous and next actions for a single file while retaining its position | `5a7197b7` | `session-review-v2.tsx` |
| C0697 | Review global file-cycle shortcuts no longer intercept composition or focused menus, lists, dialog and other control navigation | `5a7197b7` | `session-review-v2.tsx` |
| C0698 | Review previous and next icons follow the already localized direction of their shortcuts | `5a7197b7` | `session-review-v2.tsx` |
| C0699 | Review diff header preserves complete file identity and truncates the directory before obscuring the filename | `5a7197b7` | `session-review-file-preview-v2.tsx`, `session-review-v2.css` |
| C0700 | Review binary-file fallback announces its display state | `5a7197b7` | `session-review-file-preview-v2.tsx` |
| C0701 | Compact Review toolbar and diff header keep navigation, file identity and change statistics on reachable rows | `5a7197b7` | `session-review-v2.css` |
| C0702 | Sortable file tab exposes its exact source path and preserves technical filename direction | `5a7197b7` | `session-sortable-tab.tsx` |
| C0703 | Terminal tab exposes the full title and preserves authored reading direction | `5a7197b7` | `session-sortable-terminal-tab-v2.tsx` |
| C0704 | Terminal title editor preserves composition and exposes a named input with visible focus | `5a7197b7` | `session-sortable-terminal-tab-v2.tsx` |

Source-level implementation checkpoint. Two atomic fast-forward product commits were applied to the existing craft branch. Related declarations supporting one user-facing outcome are grouped. No manual CI dispatch, executed tests, rendered screenshots, branch creation or merge. Existing backend contracts and model/authorization decisions remain unchanged. Shared control keyboard behavior, focus, ARIA associations and compact geometry changed; these are expressly pending regression qualification alongside line-comment async mention results, Review sidebar geometry, RTL, touch, theme/token parity, typecheck and guardrails. The select change makes the empty-value fallback explicit; its rendered placeholder behavior remains to be checked. This is an implementation checkpoint, not acceptance evidence.

**New cadence progress: 704 / 1,000 implemented, 0 / 1,000 qualified; block 3: 204 / 250.** 46 refinements remain before the third owner checkpoint.

### Block 3 — completion: chat evidence, file/media recovery and cockpit activity

| ID | Product refinement | Evidence commit | Evidence files (basename or relative path) |
| --- | --- | --- | --- |
| C0705 | Chat image attachments expose keyboard activation and visible focus | `71fec868` | `user.tsx`, `message-part.css` |
| C0706 | Chat file attachments preserve complete technical filename identity | `71fec868` | `user.tsx` |
| C0707 | Chat message author/model metadata wraps and retains its full authored identity | `71fec868` | `user.tsx`, `message-part.css` |
| C0708 | Chat message timestamps expose machine-readable time alongside the localized label | `71fec868` | `user.tsx` |
| C0709 | Composer comment attachments without an open handler no longer advertise a nonexistent action | `71fec868` | `prompt-input/index.tsx` |
| C0710 | Composer image previews expose keyboard activation and visible focus | `71fec868` | `prompt-input/index.tsx` |
| C0711 | Composer attachment removal controls identify the specific comment or file | `71fec868` | `prompt-input/index.tsx` |
| C0712 | Research result URLs wrap, expose their full destination and retain visible keyboard focus | `71fec868` | `assistant.tsx`, `message-part.css` |
| C0713 | Context gathering disclosure exposes its pending state | `71fec868` | `assistant.tsx` |
| C0714 | Context gathering summary wraps counts and labels rather than losing them to truncation | `71fec868` | `assistant.tsx` |
| C0715 | Context tool rows retain full subtitle and argument identity | `71fec868` | `assistant.tsx` |
| C0716 | Context tool rows separate consecutive evidence entries | `71fec868` | `message-part.css` |
| C0717 | Loaded-file evidence preserves the exact technical path and accommodates long filenames | `71fec868` | `tools-browse.tsx`, `message-part.css` |
| C0718 | List, glob and grep output readers preserve technical reading direction | `71fec868` | `tools-browse.tsx` |
| C0719 | Subagent task activation ignores composition and repeated keyboard activation | `71fec868` | `tools-browse.tsx` |
| C0720 | Subagent task card exposes the pending execution state | `71fec868` | `tools-browse.tsx` |
| C0721 | Subagent task card exposes full authored title and subtitle | `71fec868` | `tools-browse.tsx` |
| C0722 | Shell output reader exposes the running state | `71fec868` | `tools-browse.tsx` |
| C0723 | Shell output reader bounds scrolling to the available viewport and exposes visible focus | `71fec868` | `message-part.css` |
| C0724 | Shell copy action reserves space so it does not cover command output | `71fec868` | `message-part.css` |
| C0725 | Write and patch evidence preserve exact path identity, filename priority and compact change metadata | `71fec868` | `tools-edit.tsx`, `message-part.css` |
| C0726 | Recorded agent questions and answers use distinct readable cards preserving authored direction | `71fec868` | `tools-edit.tsx`, `message-part.css` |
| C0727 | File reader exposes loading state with a distinct status indicator | `ed6882ed` | `file-tabs.tsx` |
| C0728 | File reader distinguishes load failure and offers retry within the affected tab | `ed6882ed` | `file-tabs.tsx` |
| C0729 | Missing-session and load-failed screens retain readable content in short scrollable viewports | `ed6882ed` | `session-fallback.tsx` |
| C0730 | Missing-session screen announces the error and separates server and exact session identity | `ed6882ed` | `session-fallback.tsx` |
| C0731 | Session load failure presents complete authored diagnostic text in its own surface | `ed6882ed` | `session-fallback.tsx` |
| C0732 | Session recovery actions accommodate long labels and maintain reachable targets | `ed6882ed` | `session-fallback.tsx` |
| C0733 | Session loading indicator accommodates narrow layouts without shrinking its spinner | `ed6882ed` | `session-fallback.tsx` |
| C0734 | Terminal panel and placeholder expose their readiness state | `ed6882ed` | `terminal-panel-v2.tsx` |
| C0735 | Terminal handoff strip retains full title identity and horizontal access to saved tabs | `ed6882ed` | `terminal-panel-v2.tsx` |
| C0736 | Terminal new-tab action retains its reserved space alongside scrolling tabs | `ed6882ed` | `terminal-panel-v2.tsx` |
| C0737 | File media preview differentiates removed, loading, error and unavailable states with appropriate status feedback | `ed6882ed` | `file-media.tsx` |
| C0738 | Image and SVG preview adapt to short dynamic viewport height and compact horizontal insets | `ed6882ed` | `file-media.tsx` |
| C0739 | Audio preview exposes a named player and fits its containing pane | `ed6882ed` | `file-media.tsx` |
| C0740 | Binary file fallback announces its state and preserves the full path without clipping | `ed6882ed` | `file-media.tsx` |
| C0741 | Cockpit Activity exposes pending inventory state | `618e8d8f` | `orchestra-activity.tsx` |
| C0742 | Compact Activity rows retain source identity and distinguish scope from state without clipping their titles | `618e8d8f` | `orchestra-activity.tsx`, `orchestra-cockpit.css` |
| C0743 | Virtualized cockpit navigation resolves pending focus by current row identity after reordering and removal | `618e8d8f` | `orchestra-cockpit-list.tsx` |
| C0744 | Virtualized cockpit focus restoration skips disabled controls and preserves reachable fallback rows | `618e8d8f` | `orchestra-cockpit-list.tsx` |
| C0745 | Virtualized cockpit navigation does not consume modified or composing keys or focused editor/menu navigation | `618e8d8f` | `orchestra-cockpit-list.tsx` |
| C0746 | Cockpit list scroll regions adapt to short viewport height | `618e8d8f` | `orchestra-cockpit.css` |
| C0747 | Compact cockpit card headers and activity filters wrap into reachable action targets | `618e8d8f` | `orchestra-cockpit.css` |
| C0748 | Terminal resize separator exposes its current size and keyboard adjustment with visible focus | `618e8d8f` | `terminal-panel-v2.tsx`, `session.css` |
| C0749 | Diagnostic entries preserve exact line/column direction, full authored explanations and separate consecutive failures | `618e8d8f` | `support.tsx`, `message-part.css` |
| C0750 | Collapsed shell command summary retains its complete command hover identity | `618e8d8f` | `support.tsx` |

Source-level implementation checkpoint. Three atomic fast-forward product commits were applied to the existing craft branch. Related declarations supporting one user-facing outcome are grouped; the timestamp attribute spelling correction in `ed6882ed` is not counted separately. No manual CI dispatch, executed tests, rendered screenshots, branch creation or merge. The changes are confined to presentation, keyboard interaction, focus, status semantics and existing file retry and terminal resize operations. Backend contracts, process execution, receipt verification, permission decisions, and native-browser Dock geometry remain unchanged. Pending qualification includes virtualized chat/cockpit rows, attachment keyboard activation, technical output direction, compact file/media states, terminal resize and title handling, palette parity, typecheck and guardrails. This is an implementation checkpoint, not acceptance evidence.

**New cadence progress: 750 / 1,000 implemented, 0 / 1,000 qualified; block 3: 250 / 250.** Block 4 starts at C0751. The final 250 refinements precede the owner-directed consolidated qualification gate.

### Block 4 — implementation: Atlas retained evidence and Inbox reader/source configuration

| ID | Product refinement | Evidence commit | Evidence files (relative to chapters) |
| --- | --- | --- | --- |
| C0751 | Atlas activity error and unavailable receipt notices retain authored direction and distinct status feedback | `acea071a` | `atlas/v2/activity-workspace.tsx` |
| C0752 | Atlas task and session filters preserve technical identifier input without spellchecking or autocomplete | `acea071a` | `atlas/v2/activity-workspace.tsx` |
| C0753 | Atlas native history explicitly announces partial or unavailable recorded memory | `acea071a` | `atlas/v2/activity-history.tsx` |
| C0754 | Atlas history preserves authored member titles, record prose and delivery narrative direction | `acea071a` | `atlas/v2/activity-history.tsx` |
| C0755 | Atlas history scope, task and reference identities retain exact technical ordering | `acea071a` | `atlas/v2/activity-history.tsx` |
| C0756 | Atlas receipt inventory exposes its busy and unavailable states | `acea071a` | `atlas/v2/activity-receipts.tsx` |
| C0757 | Atlas receipt explanations preserve authored reading direction | `acea071a` | `atlas/v2/activity-receipts.tsx` |
| C0758 | Atlas health workspace exposes pending reading state without hiding retained values | `acea071a` | `atlas/v2/operations-workspace.tsx` |
| C0759 | Atlas access facts preserve actor identity, exact revision ordering and authored advisory direction | `acea071a` | `atlas/v2/operations-workspace.tsx` |
| C0760 | Atlas CAS issue paths retain technical reading direction | `acea071a` | `atlas/v2/operations-workspace.tsx` |
| C0761 | Atlas index diagnostics announce unavailable and unconfigured states | `acea071a` | `atlas/v2/operations-workspace.tsx` |
| C0762 | Atlas indexer rows distinguish technical tool/version identity and readable numerical file counts | `acea071a` | `atlas/v2/operations-workspace.tsx`, `atlas/v2/knowledge-operations.css` |
| C0763 | Atlas history evidence disclosures and task actions have distinct inset keyboard focus | `acea071a` | `atlas/v2/knowledge-operations.css` |
| C0764 | Atlas history task navigation retains its icon geometry and mirrors the directional arrow in RTL | `acea071a` | `atlas/v2/knowledge-operations.css` |
| C0765 | Atlas operation receipt file lists distinguish consecutive paths and preserve each full identity | `acea071a` | `atlas/v2/knowledge-operations.css` |
| C0766 | Atlas event context separates consecutive label/value entries and reference values | `acea071a` | `atlas/v2/knowledge-operations.css` |
| C0767 | Atlas compact activity filters retain balanced reachable targets | `acea071a` | `atlas/v2/knowledge-operations.css` |
| C0768 | Atlas compact receipt actions and load-more controls retain reachable wrapping labels | `acea071a` | `atlas/v2/knowledge-operations.css` |
| C0769 | Atlas compact health panels and maintenance/error actions reduce inset while preserving readable controls | `acea071a` | `atlas/v2/knowledge-operations.css` |
| C0770 | Atlas activity card motion respects reduced-motion preference | `acea071a` | `atlas/v2/knowledge-operations.css` |
| C0771 | Atlas fact provenance preserves authored claim and technical source direction | `acea071a` | `atlas/v2/fact-detail.tsx` |
| C0772 | Atlas changed-fact commit evidence uses distinct wrapping rows with full revision and subject identity | `acea071a` | `atlas/v2/fact-detail.tsx`, `atlas/v2/knowledge-detail.css` |
| C0773 | Atlas changed-fact hunks expose a named keyboard-scrollable technical reader | `acea071a` | `atlas/v2/fact-detail.tsx`, `atlas/v2/knowledge-detail.css` |
| C0774 | Atlas reasoning panel exposes pending and absent reasoning states | `acea071a` | `atlas/v2/fact-reasoning.tsx` |
| C0775 | Atlas reasoning prose retains authored direction and a readable measure | `acea071a` | `atlas/v2/fact-reasoning.tsx`, `atlas/v2/knowledge-detail.css` |
| C0776 | Atlas fact help opens into a distinct bounded reading surface | `acea071a` | `atlas/v2/knowledge-detail.css` |
| C0777 | Atlas provenance keeps status at its intrinsic width and allows full evidence identities to wrap | `acea071a` | `atlas/v2/knowledge-detail.css` |
| C0778 | Atlas compact related-fact links and reasoning recovery maintain accessible action targets | `acea071a` | `atlas/v2/knowledge-detail.css` |
| C0779 | Atlas change-intent association indicates its pending state | `acea071a` | `atlas/v2/change-intent.tsx` |
| C0780 | Atlas declared intent, work-package titles and prose preserve authored direction and paragraphs | `acea071a` | `atlas/v2/change-intent.tsx`, `atlas/v2/change-intent.css` |
| C0781 | Atlas change-intent contract revision, source digest and work-package/object identifiers preserve technical direction | `acea071a` | `atlas/v2/change-intent.tsx` |
| C0782 | Atlas change-intent evidence disclosures expose focus and a separate source-provenance boundary | `acea071a` | `atlas/v2/change-intent.css` |
| C0783 | Atlas change-intent object entries distinguish consecutive objects and retain compact evidence and diff actions | `acea071a` | `atlas/v2/change-intent.css` |
| C0784 | Atlas screen detail preserves exact registered screen, implementation and shared component identities | `acea071a` | `atlas/v2/screen-detail.tsx` |
| C0785 | Atlas captured screen source has a named keyboard-accessible reader | `acea071a` | `atlas/v2/screen-detail.tsx` |
| C0786 | Atlas screen investigation announces missing components and empty dependency states | `acea071a` | `atlas/v2/screen-detail.tsx` |
| C0787 | Atlas screen dependency labels isolate authored names while directional glyphs follow reading direction | `acea071a` | `atlas/v2/screen-detail.tsx`, `atlas/v2/screen-workspace.css` |
| C0788 | Atlas screen section exposes loading and preserves authored project identity | `acea071a` | `atlas/v2/screen-section-panel.tsx` |
| C0789 | Atlas section renderer and adapter paths, import chain and digest evidence retain exact technical ordering | `acea071a` | `atlas/v2/screen-section-panel.tsx` |
| C0790 | Atlas section captured-source reader has a named scrollable technical region with a distinct surface | `acea071a` | `atlas/v2/screen-section-panel.tsx`, `atlas/v2/screen-workspace.css` |
| C0791 | Atlas screen section import chain and unresolved evidence entries retain separate reading boundaries | `acea071a` | `atlas/v2/screen-workspace.css` |
| C0792 | Atlas compact screen evidence and investigation actions remain reachable with wrapping labels | `acea071a` | `atlas/v2/screen-workspace.css` |
| C0793 | Atlas flow library announces missing guide and saved-flow states | `acea071a` | `atlas/v2/flow-workspace.tsx` |
| C0794 | Atlas flow cards preserve authored labels and full saved-artifact identity | `acea071a` | `atlas/v2/flow-workspace.tsx` |
| C0795 | Atlas flow reader preserves authored title, step explanation paragraphs and export error direction | `acea071a` | `atlas/v2/flow-workspace.tsx`, `atlas/v2/narrative.css` |
| C0796 | Atlas flow object and manifest evidence retain technical ordering | `acea071a` | `atlas/v2/flow-workspace.tsx` |
| C0797 | Atlas flow navigation preserves ordinal and icon geometry, mirrors its direction in RTL and retains scroll padding | `acea071a` | `atlas/v2/narrative.css` |
| C0798 | Atlas flow expanded origin and compact reader controls retain distinct boundaries and reachable action targets | `acea071a` | `atlas/v2/narrative.css` |
| C0799 | Inbox exposes filter removal when matching items remain, restores search focus and supports Escape to clear search | `41cc1191` | `inbox/inbox.tsx`, `inbox/inbox.css` |
| C0800 | Inbox compact reader restores focus to its original row or search when the row is no longer visible | `41cc1191` | `inbox/inbox.tsx` |
| C0801 | Inbox list exposes localized changing result counts and announces reader selection guidance | `41cc1191` | `inbox/inbox.tsx` |
| C0802 | Inbox item list supports arrow and Home/End focus navigation without triggering triage or send | `41cc1191` | `inbox/inbox.tsx` |
| C0803 | Inbox selected item and reply composer expose pending action state | `41cc1191` | `inbox/inbox-detail.tsx` |
| C0804 | Inbox reader title and message preserve authored reading direction and a less restrictive title measure | `41cc1191` | `inbox/inbox-detail.tsx`, `inbox/inbox.css` |
| C0805 | Inbox reply confirmation contains long draft previews in a named keyboard-scrollable region | `41cc1191` | `inbox/inbox-detail.tsx`, `inbox/inbox.css` |
| C0806 | Inbox reply editor bounds its resize to the available viewport and retains scroll affordance | `41cc1191` | `inbox/inbox.css` |
| C0807 | Inbox reader and list maintain scroll padding for focused content | `41cc1191` | `inbox/inbox.css` |
| C0808 | Inbox connection form exposes pending state and technical email/URL editing without spellchecking | `41cc1191` | `inbox/controls.tsx` |
| C0809 | Inbox feed setup preserves technical URL and authored feed-name direction | `41cc1191` | `inbox/feeds.tsx` |
| C0810 | Inbox feed inventory exposes pending state and separates individual feed cards with readable titles | `41cc1191` | `inbox/feeds.tsx`, `inbox/inbox.css` |
| C0811 | Inbox source retry times follow the active locale and feed retry time is announced | `41cc1191` | `inbox/feeds.tsx`, `inbox/slack-conversations.tsx`, `inbox/work.tsx` |
| C0812 | Inbox Slack scope exposes pending state and preserves conversation names | `41cc1191` | `inbox/slack-conversations.tsx` |
| C0813 | Inbox Slack scope actions occupy a distinct wrapping action group | `41cc1191` | `inbox/slack-conversations.tsx`, `inbox/inbox.css` |
| C0814 | Inbox work-source configuration exposes pending state | `41cc1191` | `inbox/work.tsx` |
| C0815 | Inbox work-source repository, project and environment fields retain technical direction without spellchecking | `41cc1191` | `inbox/work.tsx` |
| C0816 | Inbox communication and calendar scope lists isolate technical IDs and authored names | `41cc1191` | `inbox/work.tsx` |
| C0817 | Inbox source scope inventories bound scrolling to the viewport and retain readable labels beside checkboxes | `41cc1191` | `inbox/inbox.css` |
| C0818 | Inbox source scope rows expose keyboard focus within the selection surface | `41cc1191` | `inbox/inbox.css` |
| C0819 | Inbox source error messages retain a distinct readable boundary | `41cc1191` | `inbox/inbox.css` |
| C0820 | Inbox compact source actions use balanced reachable targets | `41cc1191` | `inbox/inbox.css` |

Source-level implementation checkpoint. Two atomic fast-forward product commits were applied to the existing craft branch. Related declarations supporting the same user-facing behavior are grouped; no-op substitutions are not counted. No manual CI dispatch, executed tests, rendered screenshots, branch creation or merge. Changes address evidence and reader presentation, focus and filter navigation, loading/error semantics, authored and technical text direction, and compact action geometry. No changes to Atlas knowledge generation, proof/receipt semantics, Inbox account acquisition, credential masking, reply confirmation, sending or triage rules. Pending qualification includes shared control regression checks, Atlas compact/RTL and recorded evidence rendering, Inbox keyboard/filter/reader journeys, source forms, palette parity, typecheck and guardrails. This is an implementation checkpoint, not acceptance evidence.

**New cadence progress: 820 / 1,000 implemented, 0 / 1,000 qualified; block 4: 70 / 250.** 180 refinements remain before the consolidated qualification gate.

### Block 4 — continuation: Relay editor and Board views

| ID | Product refinement | Evidence commit | Evidence files (relative paths) |
| --- | --- | --- | --- |
| C0821 | Relay add-step search matches category and existing availability explanation as well as name/description | `ca29274e` | `relay/add-panel.tsx` |
| C0822 | Relay add-step picker keeps its active index valid when the enabled inventory changes | `ca29274e` | `relay/add-panel.tsx` |
| C0823 | Relay add-step picker scrolls only its own list to keep the highlighted entry visible | `ca29274e` | `relay/add-panel.tsx` |
| C0824 | Relay add-step search uses a distinct list identity for its active-descendant relationship | `ca29274e` | `relay/add-panel.tsx` |
| C0825 | Relay add-step search preserves authored direction and supports Escape to clear an active search | `ca29274e` | `relay/add-panel.tsx` |
| C0826 | Relay add-step keyboard activation ignores composition, modified keys and repeated Enter | `ca29274e` | `relay/add-panel.tsx` |
| C0827 | Relay add-step empty inventory and unavailable options expose distinct accessible states | `ca29274e` | `relay/add-panel.tsx` |
| C0828 | Relay add-step categories have separate visual boundaries and option text preserves authored reading direction | `ca29274e` | `relay/add-panel.tsx`, `relay/relay.css` |
| C0829 | Relay add-step selected option has a directional inset marker in addition to its background | `ca29274e` | `relay/relay.css` |
| C0830 | Relay add-step drawer retains more inventory space in short windows and respects reduced motion | `ca29274e` | `relay/relay.css` |
| C0831 | Relay canvas context menu focuses the menu itself when no actions are enabled | `ca29274e` | `relay/canvas-menu.tsx` |
| C0832 | Relay canvas context menu supports Home/End and wraps keyboard movement through enabled choices without intercepting modified keys | `ca29274e` | `relay/canvas-menu.tsx` |
| C0833 | Relay canvas context menu wraps authored labels with a contained visible scrollbar and larger touch targets | `ca29274e` | `relay/canvas-menu.tsx`, `relay/relay-canvas-refinement.css` |
| C0834 | Relay node selection avoids repeated Space toggles and stops propagation of the handled key | `ca29274e` | `relay/canvas-node.tsx` |
| C0835 | Relay node output ports expose the complete label on hover | `ca29274e` | `relay/canvas-node.tsx` |
| C0836 | Relay phase rename avoids committing an unfinished IME composition | `ca29274e` | `relay/canvas-phase.tsx` |
| C0837 | Relay editor document rename preserves authored direction and avoids premature blur during composition | `ca29274e` | `relay/editor-head.tsx` |
| C0838 | Relay install switch vicinity exposes the pending install state | `ca29274e` | `relay/editor-head.tsx` |
| C0839 | Relay editor issues and overflow menus expose their expanded state | `ca29274e` | `relay/editor-head.tsx` |
| C0840 | Relay publish explanation uses a unique relationship to its disabled action | `ca29274e` | `relay/editor-head.tsx` |
| C0841 | Relay save recovery exposes pending action state and wraps authored failure details | `ca29274e` | `relay/editor-head.tsx`, `relay/relay.css` |
| C0842 | Relay save recovery links retain wrapping labels and reachable action targets | `ca29274e` | `relay/relay.css` |
| C0843 | Relay canvas test, run and install banners expose their status text separately from decorative dots | `ca29274e` | `relay/canvas-banner.tsx` |
| C0844 | Relay canvas banner retains full run summary identity and readable version metadata without shrinking status glyphs | `ca29274e` | `relay/canvas-banner.tsx`, `relay/relay-canvas-refinement.css` |
| C0845 | Relay step instructions preserve authored direction in a bounded editor | `ca29274e` | `relay/details-params.tsx`, `relay/relay.css` |
| C0846 | Relay selected skill description preserves authored direction | `ca29274e` | `relay/details-params.tsx` |
| C0847 | Relay step parameter technical service names and command text retain technical reading direction without changing their contents | `ca29274e` | `relay/details-params.tsx` |
| C0848 | Relay invalid checklist notice is announced without changing checklist validation | `ca29274e` | `relay/details-params.tsx` |
| C0849 | Relay compact context attachment buttons wrap into reachable targets | `ca29274e` | `relay/relay.css` |
| C0850 | Relay publish and other shared dialog confirmation actions expose pending state and authored error text | `ca29274e` | `relay/dialogs.tsx` |
| C0851 | Relay shortcut reference keeps shortcut glyph order and fits narrow dialogs | `ca29274e` | `relay/dialogs.tsx`, `relay/relay.css` |
| C0852 | Relay import definition has a bounded monospaced technical editor and associated readable validation error list | `ca29274e` | `relay/import-dialog.tsx`, `relay/relay.css` |
| C0853 | Board project inventory announces updated counts and archived-loading status | `df77204e` | `board/views/overview.tsx` |
| C0854 | Board project errors preserve authored direction | `df77204e` | `board/views/overview.tsx` |
| C0855 | Board project card exposes which row is pending a lifecycle operation | `df77204e` | `board/views/overview.tsx` |
| C0856 | Board project summary preserves exact project key and full authored goal identity | `df77204e` | `board/views/overview.tsx`, `board/views.css` |
| C0857 | Board project card focus and narrow lifecycle action labels remain visible and reachable | `df77204e` | `board/views.css` |
| C0858 | Board list filter text preserves authored identity and wraps long seat names | `df77204e` | `board/views/list-view.tsx`, `board/views.css` |
| C0859 | Board list announces an empty filtered result | `df77204e` | `board/views/list-view.tsx` |
| C0860 | Board epic group headings expose full titles and technical references | `df77204e` | `board/views/list-view.tsx` |
| C0861 | Board issue row exposes its current selection | `df77204e` | `board/views/rows.tsx` |
| C0862 | Board narrow issue rows retain issue reference and explicit stage even when desktop columns are hidden | `df77204e` | `board/views/rows.tsx`, `board/views.css` |
| C0863 | Board dependency and pull-request references retain technical reading direction | `df77204e` | `board/views/rows.tsx` |
| C0864 | Board row navigation respects composition, editing controls and handled events | `df77204e` | `board/views/shared.tsx` |
| C0865 | Board list and epic row navigation supports Home/End and skips disabled rows | `df77204e` | `board/views/shared.tsx` |
| C0866 | Board timeline preserves readable chart scale through a named horizontally scrollable region | `df77204e` | `board/views/timeline.tsx`, `board/views.css` |
| C0867 | Board timeline retains technical epic and issue references and full forecast range on hover | `df77204e` | `board/views/timeline.tsx` |
| C0868 | Board scope history announces absent records and preserves authored change descriptions | `df77204e` | `board/views/timeline.tsx` |
| C0869 | Board epic page preserves authored goal and technical dependency/epic identities, and announces an empty epic | `df77204e` | `board/views/epic-page.tsx` |
| C0870 | Board epic dependency and question items expose complete titles and wrap content within their rail | `df77204e` | `board/views/epic-page.tsx`, `board/views.css` |

Source-level implementation checkpoint. Two atomic fast-forward product commits were applied to the existing craft branch. Related declarations supporting one user-facing behavior are grouped. No manual CI dispatch, executed tests, rendered screenshots, branch creation or merge. Changes address search and focus behavior, presentation, status semantics, authored and technical text direction and compact control geometry. Graph positions, execution semantics, checklist validation, publish/permission rules, project lifecycle rules and forecast calculations were not changed. The timeline now uses a horizontal scroll surface with a minimum chart width of 760px; this is an explicit presentation choice for compact windows and requires visual qualification. Pending consolidated qualification includes Relay editor and menu keyboard paths, shared controls, Board narrow layouts, timeline and RTL, typecheck, visual/token parity and guardrails. This is an implementation checkpoint, not acceptance evidence.

**New cadence progress: 870 / 1,000 implemented, 0 / 1,000 qualified; block 4: 120 / 250.** 130 refinements remain before the consolidated qualification gate.

### Block 4 — continuation: Home, recovery, Claude mode and Board issue detail

| ID | Product refinement | Evidence commit | Evidence files (relative paths) |
| --- | --- | --- | --- |
| C0871 | Home first-run folder step has a distinct responsive setup card, named heading and readable trust guidance | `d6f0347f` | `chapters/home-start.tsx` |
| C0872 | Home first-run folder action is unavailable without a resolved server and explains that state | `d6f0347f` | `chapters/home-start.tsx` |
| C0873 | Home first-run provider navigation has a visible keyboard focus treatment and reachable target | `d6f0347f` | `chapters/home-start.tsx` |
| C0874 | Home project-selection fallback has a named section, announced guidance and reachable project action | `d6f0347f` | `chapters/kpis-home.tsx` |
| C0875 | Home KPI cards expose their metric names as headings | `d6f0347f` | `chapters/kpis.tsx`, `chapters/kpis.css` |
| C0876 | Home KPI read-error value exposes status semantics | `d6f0347f` | `chapters/kpis.tsx` |
| C0877 | Home KPI explanatory notes preserve authored direction and no longer have a two-line reading limit | `d6f0347f` | `chapters/kpis.tsx`, `chapters/kpis.css` |
| C0878 | Home session and model inventories show a distinct loading row when no data is available yet | `d6f0347f` | `chapters/kpis.tsx`, `chapters/kpis.css` |
| C0879 | Home session row metadata preserves authored reading direction | `d6f0347f` | `chapters/kpis.tsx` |
| C0880 | Home model usage retains full provider/model identity and technical reading direction | `d6f0347f` | `chapters/kpis.tsx` |
| C0881 | Home usage tracks are decorative alongside the numeric values | `d6f0347f` | `chapters/kpis.tsx` |
| C0882 | Home compact period selector retains balanced control widths | `d6f0347f` | `chapters/kpis.css` |
| C0883 | Home compact inventory headers retain readable actions and more space for their labels | `d6f0347f` | `chapters/kpis.css` |
| C0884 | Home dashboard footer wraps its export and configuration actions as a balanced compact group | `d6f0347f` | `chapters/kpis.tsx`, `chapters/kpis.css` |
| C0885 | Repository-required fallback preserves authored guidance, wraps long content and retains its folder action | `d6f0347f` | `chapters/no-repository.tsx` |
| C0886 | Claude engine selection and account check expose their respective pending states | `d6f0347f` | `chapters/claude-mode.tsx` |
| C0887 | Claude account status announces changes and preserves authored account identity | `d6f0347f` | `chapters/claude-mode.tsx` |
| C0888 | Claude sign-in form exposes pending submission and retains technical code input direction | `d6f0347f` | `chapters/claude-mode.tsx` |
| C0889 | Claude sign-in fallback has a distinct surface and wrapping browser action | `d6f0347f` | `chapters/providers.css` |
| C0890 | Claude provider failure preserves complete authored error text | `d6f0347f` | `chapters/claude-mode.tsx`, `chapters/providers.css` |
| C0891 | Claude provider account and engine rows stack in narrow panels with reachable action targets | `d6f0347f` | `chapters/providers.css` |
| C0892 | Fatal-error recovery fits short viewports using a scrollable surface and compact decorative mark | `d6f0347f` | `pages/error.tsx` |
| C0893 | Fatal-error detail reader has a bounded technical text area with visible scrollbar | `d6f0347f` | `pages/error.tsx` |
| C0894 | Fatal-error recovery action group uses wrapping labels within the available content width | `d6f0347f` | `pages/error.tsx` |
| C0895 | Fatal-error log export indicates pending state and avoids repeated simultaneous export requests | `d6f0347f` | `pages/error.tsx` |
| C0896 | Fatal-error update check exposes its existing busy state | `d6f0347f` | `pages/error.tsx` |
| C0897 | Fatal-error action failure has a distinct announced surface that preserves complete authored error text | `d6f0347f` | `pages/error.tsx` |
| C0898 | Server-unavailable recovery keeps its message and retry action accessible in short or narrow windows | `d6f0347f` | `components/server-unavailable.tsx` |
| C0899 | Board issue detail exposes pending operations | `e3a9549b` | `chapters/board/issue-detail.tsx` |
| C0900 | Board issue detail retains exact issue identity in technical reading order | `e3a9549b` | `chapters/board/issue-detail.tsx` |
| C0901 | Board issue action disclosure respects handled keys and IME composition | `e3a9549b` | `chapters/board/issue-detail.tsx` |
| C0902 | Board issue failure and unavailable execution evidence expose distinct authored feedback | `e3a9549b` | `chapters/board/issue-detail.tsx` |
| C0903 | Board issue questions, answer labels and consequences preserve authored reading direction | `e3a9549b` | `chapters/board/issue-detail.tsx` |
| C0904 | Board issue answer choices accommodate complete multiline consequences with reachable targets | `e3a9549b` | `chapters/board/issue-detail.css` |
| C0905 | Board issue answer draft and description fallback preserve authored direction | `e3a9549b` | `chapters/board/issue-detail.tsx` |
| C0906 | Board active plan step exposes current-step semantics and stronger visual hierarchy | `e3a9549b` | `chapters/board/issue-detail.tsx`, `chapters/board/issue-detail.css` |
| C0907 | Board plan titles and active-step commentary preserve authored direction and paragraph boundaries | `e3a9549b` | `chapters/board/issue-detail.tsx`, `chapters/board/issue-detail.css` |
| C0908 | Board issue attachments have separate compact surfaces retaining file label and kind identity | `e3a9549b` | `chapters/board/issue-detail.tsx`, `chapters/board/issue-detail.css` |
| C0909 | Board issue attachment form has a distinct reading surface and pending state without changing secret masking | `e3a9549b` | `chapters/board/issue-detail.tsx`, `chapters/board/issue-detail.css` |
| C0910 | Board conversation composer exposes pending state and uses a bounded resizable authored text editor | `e3a9549b` | `chapters/board/issue-detail.tsx`, `chapters/board/issue-detail.css` |
| C0911 | Board issue detail compact attachment and composer actions have balanced wrapping targets | `e3a9549b` | `chapters/board/issue-detail.css` |
| C0912 | Board issue action popup uses the available compact width and retains a reachable action target | `e3a9549b` | `chapters/board/issue-detail.css` |
| C0913 | Board keyboard navigation respects composing or previously handled keys and focused menu/list controls | `e3a9549b` | `chapters/board/board.tsx` |
| C0914 | Board intake exposes pending operations and localized changing inventory counts | `e3a9549b` | `chapters/board/intake.tsx` |
| C0915 | Board intake theme controls preserve authored labels and retain visible keyboard focus and compact geometry | `e3a9549b` | `chapters/board/intake.tsx`, `chapters/board/board.css` |
| C0916 | Board intake card grid no longer enforces a minimum track wider than the viewport | `e3a9549b` | `chapters/board/board.css` |
| C0917 | Board intake card excerpt retains an additional readable line and wrapping long words | `e3a9549b` | `chapters/board/board.css` |
| C0918 | Board compact intake actions and policy explanation occupy readable rows | `e3a9549b` | `chapters/board/board.css` |
| C0919 | Board Git trail distinguishes unavailable and failed states and preserves diagnostic paragraphs | `e3a9549b` | `chapters/board/trail.tsx`, `chapters/board/board.css` |
| C0920 | Board Git trail exposes exact PR, branch and revision identity including complete hover hashes | `e3a9549b` | `chapters/board/trail.tsx` |
| C0921 | Board Git trail facts and commit entries wrap without displacing their evidence labels | `e3a9549b` | `chapters/board/board.css` |
| C0922 | Board discussion announces absent records and preserves authored author direction | `e3a9549b` | `chapters/board/discussion.tsx` |
| C0923 | Board discussion reader Escape respects handled events and composition | `e3a9549b` | `chapters/board/discussion.tsx` |
| C0924 | Board rendered document and plain-text fallback preserve authored reading direction without changing sanitization | `e3a9549b` | `chapters/board/document.tsx` |
| C0925 | Board write failure notice preserves technical issue identity and authored error direction | `e3a9549b` | `chapters/board/write-status.tsx` |
| C0926 | Board sheet restores focus to the opener when dismissal otherwise drops it onto the page | `e3a9549b` | `chapters/board/sheet.tsx` |

Source-level implementation checkpoint. Three atomic fast-forward product commits were applied to the existing campaign branch. Related declarations supporting the same user-facing outcome are grouped. The corrective commit `13ec1dd1` is deliberately not counted: it prevents stale asynchronous mention and file-search selection and hardens an existing Board Escape target check. No manual CI dispatch, executed tests, rendered screenshots, branch creation or merge. Changes address setup/recovery presentation, status and focus, compact layouts, and Board detail/reading surfaces. Backend contracts, permission rules, credential masking, document sanitization, task decisions, and actual forecast calculations were not changed. The first-run card styling and error page layout are presentation choices requiring visual qualification. Pending consolidated qualification includes shared component typecheck, keyboard/IME, responsive dark/light and RTL, Dashboard and Claude sign-in journey, error recovery, Board focus/reader/forms, and guardrails. This remains an implementation checkpoint, not acceptance evidence.

**New cadence progress: 926 / 1,000 implemented, 0 / 1,000 qualified; block 4: 176 / 250.** 74 refinements remain before the consolidated qualification gate.

### Block 4 — completion: configuration catalogs and operations readers

| ID | Product refinement | Evidence commit(s) | Evidence files (relative to chapters) |
| --- | --- | --- | --- |
| C0927 | Schedule search uses the active locale and supports Escape to clear the query without closing the surrounding surface | `c29bdf44`, `0564b398` | `schedule.tsx` |
| C0928 | Schedule task cards preserve complete task identity and expose full prompts through bounded keyboard-scrollable readers | `c29bdf44`, `0564b398` | `schedule.tsx`, `schedule.css` |
| C0929 | Schedule source errors preserve authored direction | `c29bdf44`, `0564b398` | `schedule.tsx` |
| C0930 | Schedule task execution exposes its pending state | `c29bdf44`, `0564b398` | `schedule.tsx` |
| C0931 | Schedule missed-run and prior-session evidence occupy distinct readable surfaces with reachable session actions | `c29bdf44`, `0564b398` | `schedule.tsx`, `schedule.css` |
| C0932 | Schedule failed-run log has a named keyboard-readable region | `c29bdf44`, `0564b398` | `schedule.tsx` |
| C0933 | Schedule prompt editor preserves a useful bounded resizable writing area | `c29bdf44`, `0564b398` | `schedule.tsx`, `schedule.css` |
| C0934 | Schedule dialog exposes pending submission and retains complete validation errors | `c29bdf44`, `0564b398` | `schedule.tsx`, `schedule.css` |
| C0935 | Schedule modal Escape does not close during IME composition | `c29bdf44`, `0564b398` | `schedule.tsx` |
| C0936 | Workspace catalog exposes its loading state | `c29bdf44`, `0564b398` | `workspaces.tsx` |
| C0937 | Workspace cards present a distinct technical path surface with complete workspace and branch identity | `c29bdf44`, `0564b398` | `workspaces.tsx`, `workspaces.css` |
| C0938 | Workspace active card distinguishes its primary open-chat action | `c29bdf44`, `0564b398` | `workspaces.tsx` |
| C0939 | Workspace failure recovery uses a reachable retry button | `c29bdf44`, `0564b398` | `workspaces.tsx`, `workspaces.css` |
| C0940 | Workspace card metadata wraps and its action footer retains a separate visual boundary | `c29bdf44`, `0564b398` | `workspaces.css` |
| C0941 | Plugins catalog search preserves authored direction and supports Escape to clear it | `c29bdf44`, `0564b398` | `plugins.tsx` |
| C0942 | Plugins catalog no longer presents an earlier application receipt as current while a new settings set is being applied | `c29bdf44`, `0564b398` | `plugins.tsx` |
| C0943 | Plugins cards expose complete descriptions in bounded keyboard-scrollable reading surfaces | `c29bdf44`, `0564b398` | `plugins.tsx`, `plugins.css` |
| C0944 | Plugins configuration fields and dialog headings preserve authored direction | `c29bdf44`, `0564b398` | `plugins-dialog.tsx` |
| C0945 | Plugins instructions editor retains a bounded resizable multiline editing area | `c29bdf44`, `0564b398` | `plugins-dialog.tsx`, `plugins.css` |
| C0946 | Skills catalog supports clearing active filters even with matching results and Escape clears the search query | `c29bdf44`, `0564b398` | `skills.tsx`, `skills.css` |
| C0947 | Skills inventory exposes refresh progress on its controls and retained result list | `c29bdf44`, `0564b398` | `skills.tsx` |
| C0948 | Skills cards expose complete descriptions in bounded keyboard-scrollable readers | `c29bdf44`, `0564b398` | `skills.tsx`, `skills.css` |
| C0949 | Skills reader and editor expose pending preview preparation and writes | `c29bdf44`, `0564b398` | `skills-dialog.tsx` |
| C0950 | Skills editor preserves authored field direction and does not dismiss during IME composition | `c29bdf44`, `0564b398` | `skills-dialog.tsx` |
| C0951 | Skills instructions editor preserves a useful minimum height and bounded multiline editing | `c29bdf44`, `0564b398` | `skills-dialog.tsx`, `skills.css` |
| C0952 | Skills reader separates the authored summary from source content and preserves its reading direction | `c29bdf44`, `0564b398` | `skills-dialog.tsx`, `skills.css` |
| C0953 | Skills exact-source reader retains a bounded scrollable area and visible scrollbar | `c29bdf44`, `0564b398` | `skills.css` |
| C0954 | Lean search supports Escape without dismissing the surrounding history surface | `c29bdf44`, `0564b398` | `lean-view.tsx` |
| C0955 | Lean table announces pending metrics refresh | `c29bdf44`, `0564b398` | `lean-view.tsx` |
| C0956 | Lean expanded history retains visible selected-row hierarchy and full label identity | `c29bdf44`, `0564b398` | `lean-view.tsx`, `lean.css` |
| C0957 | Lean long command evidence uses a bounded keyboard-scrollable reader and history Escape respects composition | `c29bdf44`, `0564b398` | `lean-detail.tsx`, `lean.css` |
| C0958 | Flight Engineer meeting inventory rejects stale search and pagination results and prevents selection of previous-query records | `99fc8a6f`, `0564b398` | `flight-engineer/meetings.tsx` |
| C0959 | Flight Engineer pagination preserves loaded meetings after a page failure and remains available when a local view has no matches | `99fc8a6f`, `0564b398` | `flight-engineer/meetings.tsx` |
| C0960 | Flight Engineer person filter retains the selected identity when the current page lacks that person | `99fc8a6f`, `0564b398` | `flight-engineer/meetings.tsx` |
| C0961 | Flight Engineer meeting search preserves authored input direction and supports Escape to clear it | `99fc8a6f`, `0564b398` | `flight-engineer/meetings.tsx` |
| C0962 | Flight Engineer initial meeting inventory failure offers explicit retry | `99fc8a6f`, `0564b398` | `flight-engineer/meetings.tsx`, `flight-engineer/flight-engineer.css` |
| C0963 | Flight Engineer meeting list supports arrow and Home/End keyboard navigation | `99fc8a6f`, `0564b398` | `flight-engineer/meetings.tsx` |
| C0964 | Flight Engineer meeting metadata exposes machine-readable timestamps and full participant labels | `99fc8a6f`, `0564b398` | `flight-engineer/meetings.tsx` |
| C0965 | Flight Engineer compact meeting rows preserve status labels and numeric metadata without clipping | `99fc8a6f`, `0564b398` | `flight-engineer/flight-engineer.css` |
| C0966 | Activity Monitor filters preserve authored input direction and support Escape to clear the current tab filter | `99fc8a6f`, `0564b398` | `activity/page.tsx` |
| C0967 | Activity Monitor disk table exposes a named keyboard-scrollable region | `99fc8a6f`, `0564b398` | `activity/disk.tsx` |
| C0968 | Activity Monitor disk measurement paths preserve exact technical identity and wrap within the table | `99fc8a6f`, `0564b398` | `activity/disk.tsx`, `activity/activity.css` |
| C0969 | Activity Monitor disk measurement issues use separate readable path/reason entries | `99fc8a6f`, `0564b398` | `activity/disk.tsx`, `activity/activity.css` |
| C0970 | Activity Monitor external-cache table exposes a named keyboard-scrollable region | `99fc8a6f`, `0564b398` | `activity/external-caches.tsx` |
| C0971 | Activity Monitor external-cache names and owners preserve authored identity | `99fc8a6f`, `0564b398` | `activity/external-caches.tsx` |
| C0972 | Activity Monitor table headers wrap instead of forcing unnecessarily wide tracks | `99fc8a6f`, `0564b398` | `activity/activity.css` |
| C0973 | RAG Studio retained source readers have context-specific accessible names | `99fc8a6f`, `0564b398` | `rag-studio/source-text.tsx`, `rag-studio/files.tsx`, `rag-studio/question.tsx` |
| C0974 | RAG Studio source and trace readers adapt their height to short viewports | `99fc8a6f`, `0564b398` | `rag-studio/studio.css` |
| C0975 | RAG Studio releases sticky navigation space in short windows | `99fc8a6f`, `0564b398` | `rag-studio/studio.css` |
| C0976 | CI inventory search preserves authored input direction and supports Escape to clear the query | `bc5f6ae1` | `cicd.tsx` |
| C0977 | CI pipeline card exposes pending stop state without changing execution behavior | `bc5f6ae1` | `cicd.tsx` |
| C0978 | CI pipeline command preview preserves complete multiline text in a bounded keyboard-readable technical surface | `bc5f6ae1` | `cicd.tsx`, `cicd.css` |
| C0979 | CI workflow inventory announces pending refresh | `bc5f6ae1` | `cicd.tsx` |
| C0980 | CI workflow source preview exposes its exact path as a named reading region | `bc5f6ae1` | `cicd.tsx` |
| C0981 | CI modal Escape respects IME composition | `bc5f6ae1` | `cicd-dialogs.tsx` |
| C0982 | CI dialog and pipeline rename retain authored text direction | `bc5f6ae1` | `cicd-dialogs.tsx` |
| C0983 | CI dialog errors preserve complete authored paragraphs | `bc5f6ae1` | `cicd-dialogs.tsx`, `cicd.css` |
| C0984 | CI command editor retains a bounded resizable monospaced editing surface | `bc5f6ae1` | `cicd-dialogs.tsx`, `cicd.css` |
| C0985 | CI live log follows output only while the reader remains at the tail and exposes a named scroll region | `bc5f6ae1` | `cicd-dialogs.tsx`, `cicd.css` |
| C0986 | MCP search preserves authored input direction and supports Escape to clear it | `bc5f6ae1` | `mcp.tsx` |
| C0987 | MCP inventory failure preserves complete authored diagnostic text | `bc5f6ae1` | `mcp.tsx`, `mcp.css` |
| C0988 | MCP inventory exposes pending refresh | `bc5f6ae1` | `mcp.tsx` |
| C0989 | MCP authentication pending message and existing cancel action occupy a distinct surface | `bc5f6ae1` | `mcp.tsx`, `mcp.css` |
| C0990 | MCP tool inventory exposes a bounded keyboard-scrollable region with full technical tool names | `bc5f6ae1` | `mcp-dialogs.tsx`, `mcp.css` |
| C0991 | Provider inventory search preserves authored input direction and supports Escape to clear it | `bc5f6ae1` | `providers-list.tsx` |
| C0992 | Provider confirmation dialog exposes pending submission and authored heading identity | `bc5f6ae1` | `providers-dialogs.tsx` |
| C0993 | Provider inventory and confirmation failure preserve readable authored paragraphs | `bc5f6ae1` | `providers-list.tsx`, `providers-dialogs.tsx`, `providers.css` |
| C0994 | Guardrails distinguishes idle, unavailable and unchecked state feedback | `bc5f6ae1` | `guardrails/guardrails.tsx` |
| C0995 | Guardrails failure evidence uses a bounded keyboard-scrollable reader | `bc5f6ae1` | `guardrails/guardrails.tsx`, `guardrails/guardrails.css` |
| C0996 | Guardrails finding excerpt and rule samples expose separately named keyboard-scrollable regions | `bc5f6ae1` | `guardrails/guardrails.tsx`, `guardrails/guardrails.css` |
| C0997 | Guardrails rule prose preserves authored direction and paragraphs | `bc5f6ae1` | `guardrails/guardrails.tsx`, `guardrails/guardrails.css` |
| C0998 | Guardrails active rule filters have an explicit reset and Escape clears the search | `bc5f6ae1` | `guardrails/guardrails.tsx`, `guardrails/guardrails.css` |
| C0999 | Guardrails navigation respects composing and modified keys and closing a compact rule restores search focus | `bc5f6ae1` | `guardrails/guardrails.tsx` |
| C1000 | Guardrails compact detail surfaces retain more readable content and reachable actions and release sticky space in short windows | `bc5f6ae1` | `guardrails/guardrails.css` |

Source-level implementation checkpoint. Four atomic product commits cover the previously unrecorded catalog/reader pass and its final operations refinement. Corrections to earlier changes in `0564b398` and the Lean status color restoration are not counted separately. No generated asset, documentation-only or CI change is counted. Backend contracts, execution policy, authorization, credential masking, and receipt/metric meanings are unchanged. Meeting list pagination and log-tail following are presentation/navigation behavior changes requiring regression qualification. The current source checkpoint has not yet passed typecheck, guardrails, palette generation or rendered visual checks.

**New cadence progress: 1,000 / 1,000 implemented, 0 / 1,000 qualified; block 4: 250 / 250.** The owner-directed consolidated qualification gate may now start. No merge or release acceptance is asserted.


## Consolidated qualification continuation — 2026-12-09

The ledger was verified to contain exactly 1,000 unique consecutive IDs C0001–C1000. Linux run [48234189110](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48234189110), on product candidate `59bde82b50174f8f02a5435f10d0359d636f3c5d`, passed the contracts, Relay and evidence-governance jobs. The palette tests passed after regeneration, but committed palette freshness failed. Six job groups were red at inspection: palettes, agents-navigation (37/38), settings-controls (38/41), shell-session (44/46), operations (34/40), and Atlas production (17 cases stopped at the bundle metadata gate because the wrong Playwright configuration was selected). Inbox/catalogs remained running. These observations are scoped, not acceptance of all 1,000 refinements.

- `d02111d8`: applied five exact generated palette blobs from the CI diff (each resulting blob prefix matched the generator output); preserved the approved single-line desktop ENV row while retaining wrapping in compact containers; kept the static Dock unavailable state distinguishable from a live status; avoided competing Claude sign-in live announcements.
- `5e7f8f34`: restored complete Activity action accessible names, CI search and command preview semantics, and unique RAG evidence regions while preserving keyboard-readable source groups.
- The focused retry uses the proven `e2e/playwright.production.config.ts` for Atlas. It pins `5e7f8f341849bc85167b1d22edbec6eb166e79bb` and rechecks contracts, palettes and the failed browser lanes. No product-test assertions were relaxed. No new refinement IDs are minted for these corrections; the original 1,000 entries are not a claim of qualification. The remaining original Inbox/catalogs job and all focused retry results must be inspected before further integration. The temporary workflow must be removed before merge, and the branch must be reconciled with current dev and validated without transferring evidence to changed product trees.


### Focused retry result and residual corrections

Run [48235395615](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48235395615) completed with six of seven jobs passing on `5e7f8f34`: contracts (78 rules, 462 changed paths, zero findings; 34 shared UI tests), canonical palette generation (no diff, 16 tests), operations, shell-session, agents-navigation and settings-controls. Atlas ran against the production bundle: 16 passed, one failed at the empty-result clear-filter action. The original Inbox/catalogs lane completed with 40 passed, six failed and one skipped, with the six failures at catalog textbox locators. This is not a full qualification of the next product tree.

Commit `d6432185de46e42aaa5abfe5d409fe438c9dcf7b` restores textbox semantics in Schedule, Plugins and Skills and places the single Atlas filter reset in the results panel when no rows match (retaining toolbar placement for nonempty results and search focus recovery). Existing regression assertions remain unchanged. Next targeted run includes contracts, palette freshness, full Inbox/catalogs and Atlas production; no new refinement IDs or acceptance claims. Integration with dev still requires separate validation. The first retry workflow definition error was corrected in `bbd4ef20` before execution.


### Atlas recovery contract reconciliation

Run [48237223900](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48237223900), pinned to `d6432185`, passed contracts and palette freshness. Atlas executed the actual production bundle: 15 passed, two visual-craft variants failed because they require the persistent toolbar reset; the Genesis filtered-empty result recovery passed. Both test contracts are retained. Product correction `1712b4ed52acd6304352dc5a834bb05200cbc79d` keeps the toolbar reset while filters are active and the contextual empty-result reset when no rows match. Both call the same clear-and-refocus function. Neither assertion is altered. The Atlas lane is being independently requalified; the Inbox/catalogs lane on the previous candidate remains in_progress at this checkpoint. No integration acceptance.

Sampled the actual screenshot artifacts from run 48235395615: Agents/Dock/command palette (15 PNGs, artifact 16250948919) and Settings/Env/MCP/Providers/Shortcuts (13 PNGs, artifact 16252232402) as contact sheets. The compact, RTL and light/dark variants are represented; this overview is not a per-pixel exhaustive acceptance or evidence for the later Atlas correction.


### Isolated qualification closed; integration candidate

Linux run [48237843601](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48237843601) qualified Atlas on product revision `1712b4ed52acd6304352dc5a834bb05200cbc79d`: 17/17 passed. Both clear-filter placements and focus recovery passed in the actual production bundle. The Inbox/catalogs lane from [48237223900](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48237223900), pinned to `d6432185`, completed 46 passed and one skipped; no failing tests. Contracts and palette freshness passed on that revision. These observations complete the previously red scoped lanes on their respective revisions; no claim that every refinement has individually executed coverage. Sampled actual Atlas production screenshots (37 primary PNGs, artifact 16253442684) and Inbox/catalogs (42 primary PNGs, artifact 16251704766), including Atlas filtered-empty, recovery and true-empty states, Genesis reading at desktop and 390px, 200% CSS magnification, Inbox light/dark list and reader, compact confirmation, and catalogs. The sample was reviewed for visual containment and reachability, not exhaustive pixel acceptance.

Merge preparation: preserve both parents `c14a33116397355ff285b365a87f80a3de4b2b4e` and `8a5e61a8f522f65f26165bf310a16da079474ad2` with common ancestor `40f57470e8e11c831d47afe42ebfbfceb477e501`. Exact recursive tree comparisons across the four shared subdirectories found 43 dev-side file changes with no overlapping divergent entries; dev-only subtrees are carried verbatim. Remove the transient qualification workflow from the product tree. The resulting integration candidate must be tested separately, with no automatic transfer of evidence from isolated candidate trees. No dev merge or release has been performed.


### Integrated Linux qualification — green

[Run 48239404389](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48239404389) executed the integrated product commit `15d4b8de82494998e294d5f583ada39a2b9b0223` (tree `bcb0614f46d2cfee4946551e6b9bca2fc0ac9a23`), with the temporary workflow on `11129e26d6952649ceecc2c458cf7d6885ec9abe`. All 10 jobs succeeded.

| Gate | Job ID | Result |
| --- | --- | --- |
| Contracts | 148082463180 | 78 guard rules, 461 changed paths, zero gate findings, warnings or errors; shared UI, session UI, app/E2E and desktop typechecks passed; 34 tests passed |
| Canonical palettes | 148082463426 | Regeneration clean, 16 tests passed |
| Session/cockpit | 148082462769 | 46 passed |
| Settings/providers | 148082463143 | 41 passed |
| Agents/navigation | 148082463171 | 39 passed, including the concurrent focus ownership regression |
| Inbox/catalogs | 148082463216 | 46 passed, one skipped |
| Relay | 148082463233 | 44 passed |
| Evidence/governance | 148082463298 | 54 passed |
| Operations | 148082463361 | 40 passed |
| Atlas production | 148082463458 | 17 passed |

Total: 377 passing test executions across these lanes, one skipped, zero failed. This is integrated scoped qualification, not a claim of exhaustive product testing, individual test coverage of each of the 1,000 ledger entries, or a release. The temporary workflow is removed in the cleanup commit; the only other difference from the tested product is this evidence-only ledger update. The PR and its required checks remain the final integration authority.
