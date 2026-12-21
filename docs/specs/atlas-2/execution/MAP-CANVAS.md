# Atlas Map: spatial canvas rework

Status: technically qualified by composed evidence. The product is frozen at
`cda1f22f9cac2e16f551a5a12a841e668805d8ac` (V7). Qualification source
`3aeb32b463e58a236a5016bc35cb2966367bc976` (V8) changes only a native E2E
interaction-count expectation and its explanatory comment. Agent visual review
passes for the documented scenes; owner visual acceptance has not been given.

The owner rejected the canvas delivered by PR #1883 as unusable. Its historical
passing tests do not establish acceptance of that composition or qualification of
this replacement in [PR #1884](https://github.com/gustavomhss/hugr-orchestra/pull/1884).

## Interaction and composition

The Map occupies the workspace beneath a combined scope/context header. Objects
have stable world coordinates derived from dependency direction. Connected
components reserve horizontal wire corridors, cycles retain their real return
edges, and objects without visible dependencies occupy a separate region. Only
dependency edges are painted; containment remains in scope navigation and Relations.

Blank-space drag and trackpad scrolling move a camera. Ctrl/Command scrolling and
explicit controls zoom around a stable point. Fit frames the whole current page;
Focus selection frames the selected object or relation endpoints. The `+` and `-`
keys zoom, and `1` fits the map. Initial entry to a dense scope retains readable
nodes and starts with a real connected component when one is present on that page.

Selecting an object highlights its dependencies. A specifically selected relation
has highlight priority. Inspection is an explicit eye action or the `I` key. The
inspector overlays the canvas and does not change object world coordinates. Scope
return retains camera, page, detail and selection. Search, List, provenance,
relation witnesses and preparation-target identity retain their existing contracts.
List keyboard movement follows displayed lane order and uses native scrolling;
Map keyboard focus reveals objects or relation endpoints through its camera.

Node names wrap, missing-purpose placeholders are omitted from the spatial map,
and directory navigation uses a compact action. Visible copy follows the existing
English and pt-BR Orchestra vocabulary.

The intermediate-width inspector uses 264 px with compact horizontal spacing,
without reducing text or control sizes. Automatic inspection can frame an object
and its direct dependency consumers when their actual bounds fit at a scale of at
least 65%. Entry through an object URL uses this same contextual calculation before
falling back to a single object. The explicit Focus selection contract is unchanged.
Opening an external fact panel no longer grows the canvas; returning restores focus
to the visible object inspector and retains a manually chosen zoom when reopening
the same object.

## Qualification and source boundaries

All product execution, types, tests and palette generation ran through the existing
GitHub Actions Linux `test-ci` workflow. Local work was limited to source editing
and evidence inspection. The complete remote base tree was preserved when composing
snapshots from the partial source staging directory. No local product runtime,
Desktop restart, release or production deployment is part of this work.

The UI evidence is composed across three source revisions. It is **not a single
74/74 run on the final commit**. Exact case IDs, first-attempt statuses, artifact
digests, source deltas and reuse boundaries are recorded in
[qualification.json](evidence/map-canvas/qualification.json).

| Contribution | Source and run | Current result | Unique contribution |
| --- | --- | --- | --- |
| Broader Atlas coverage outside the five affected Map specs | V6 `f79c8f6de2cabd63fb003569408007a57f6c383a`; [run 47540509744](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47540509744) | 45 passed, first attempt; no skips, retries or flaky cases | 45 |
| Affected Map coverage after the initialization fix | V7 `cda1f22f9cac2e16f551a5a12a841e668805d8ac`; [run 47542214607](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47542214607) | 28 passed; native case failed its final observation-count assertion | 28 |
| Capture spec after correcting that count | V8 `3aeb32b463e58a236a5016bc35cb2966367bc976`; [run 47543453022](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47543453022), snapshot `ec2115713ac0ba9a14593fb7ba14e0d306b6cba7` | 7 passed, first attempt; no skips, retries or flaky cases | One native case; six others overlap V7 passes |

The composed receipt now covers **74 distinct passing case IDs: 45 from V6, 28
from V7 and one from V8**. The latter two groups cover all 29 affected cases. The
29 affected case IDs in V6 and V7 match exactly. V6 ran all 74 cases and finished
**71 passed / 3 failed**; that negative full-run result remains recorded.

Reuse is based on the reviewed source delta. V6 to V7 changes the Map controller's
initial/contextual framing and three E2E files: `atlas-v2-capture.journeys.ts`,
`atlas-v2-capture.spec.ts` and `atlas-v2-map-refinement.spec.ts`. The shared panel-focus
fix and other workspace code remain at the V6 version. V7 to V8 changes only the
native test's final interaction inventory from 40 to 44 and adds its explanation.
The actual product is identical between V7 and V8. The corrected V8 UI snapshot
adds only `.ci-run.json` to its qualification source.

The V7 native case completed its four viewport/theme journeys before the final
count failed. Explicit inspection adds one recorded action per variant, producing
eleven observations for each of four variants. The two preceding inventory guards
passed: 12 captures and four layout cycles. The four HTTP/page-error guards after
the interaction count were **not reached** in V7. An independent audit of arrays
preserved in `finally` found 16 HTTP 200 responses, four known/allowed Genesis 501
responses, no unexpected HTTP responses and no browser `pageerror` events. This is
an audit of retained evidence, not an automated pass of those unreached guards or
a claim about every `console.error`. V7's native result remains a recorded failure.
The corrected V8 native case passed, including those unchanged post-count guards.

The first V8 dispatch, [run 47543117204](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47543117204),
was rejected by the request validator because it included unsupported `--grep`
arguments. It executed no product tests and contributes no test pass or failure.
The corrected request names the capture spec directly and passed all seven cases
with one worker, zero retries and one repetition. Its locally preserved job log has
SHA256 `91eab3a52c82ab676091b9edf1da9f3a08bea965e6d1875d61c076cd056795e6`.
Artifact `15943130687` is recorded with the GitHub/upload-log digest
`dca98ad482962793eee7404aef4feeb724c188367537bba49911a5adb86b8f9a`; its ZIP
was not downloaded or independently hashed locally. V7 image evidence was downloaded
and its ZIP digest verified, as recorded in the qualification receipt.

### Additional gates

| Gate | Receipt | Result and reuse boundary |
| --- | --- | --- |
| Schema/Core/Client/Server/app/session-ui/ui types | [V7 run 47542217764](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47542217764), snapshot `fa46549acb09c67cb59ed7a8c70b188a48aca92f` | PASS; V8 contains no product change |
| Focused units, i18n and palette tests | [V6 run 47540518859](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47540518859), snapshot `4ac93442b215e9df04cadabac2df82c56e2be055` | 67 tests passed, plus one generator-collector test; tested pure layout/data modules, translations and styles are unchanged |
| General guards | [V8 run 47543121487](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47543121487) | PASS |
| Atlas guard | [V8 run 47543121438](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47543121438) | PASS |

Seven generated palette outputs are byte-identical to the prior generated set.
The collector records the current stylesheet input digests in the qualification
receipt; no generated output was edited by hand.

## Retained negative iterations

[iterations.json](evidence/map-canvas/iterations.json) preserves unsuccessful rounds,
their evidence, and the distinction between product defects and test-contract
corrections. A later pass does not overwrite an earlier failed receipt.

| Round | UI result | Findings retained in the record |
| --- | --- | --- |
| V1 | 6/7 | Dense-menu interaction in the test; visual defects in initial framing, purpose text and canvas chrome; initial type errors |
| V2 | 64/74 | Small-graph clipping, mobile fact-panel height and relation-highlight priority, alongside selector and transformed-geometry expectations |
| V3 | 21/29 affected | Small-graph framing corrected; eight remaining failures retained |
| V4 | 26/29 affected | Mobile fact return focused behind the restored drawer; native external consumer clipped by about 59 px, initially masked by an exact intersection-ratio assertion |
| V5 | 25/29 affected | Expanded mobile first-use coverage exposed the same focus defect; desktop manual zoom and height preservation passed |
| V6 | 71/74 | Three remaining focus/precision expectations; visual review also found poor initial object-URL framing at 1024 px |
| V7 | 28/29 affected | Initial object-URL framing corrected and checked; final native interaction inventory still expected 40 rather than 44 |
| V8 | 7/7 capture | Corrected inventory count and remaining native guards passed; product unchanged from V7 |

Geometry checks retain complete cards, primary controls and names, clipping
ancestors and occlusion. A 0.01 CSS px tolerance replaces exact intersection-ratio
equality only for transformed objects. Focus guards require a visible return target.
The new URL-entry check reads all four contextual cards before corrective input;
height and manual-zoom checks remain in the existing first-use scenarios.

## Visual review and observed geometry

Root and visual-agent review of V7 product captures passed for the documented
scenes: direct object entry at 1024/light; native 1024/light and dark context;
the compact inspector's title, tabs, counts and actions; mobile search, cards,
inspector and external fact panel; and the initial 1440 layout. At 1024 px, the
selected native object and its present direct consumers are complete, including
the external consumer formerly cut at the left edge.

The V7 evidence review records the following geometry, with original attachment
paths and SHA256 digests retained in the qualification receipt:

| Observation | Recorded result |
| --- | --- |
| Direct object URL, 1024/light | Four complete cards and names without corrective input; camera `k=0.6546610169491526` |
| Native inspection, 1024/light and dark | External `agents.tsx` has zero clipping and 18.20 CSS px left clearance; selected `atlas-route.ts` is complete with 14.20 CSS px before the inspector; camera `k=0.65` |
| Mobile fact open/return, 390/dark | Canvas height remains 729 CSS px and camera `k=0.65` throughout; this case does not exercise manual zoom |
| Desktop fact open/return, 1440/light | Canvas height remains 705 CSS px; the explicitly increased zoom `k=0.8820895522388059` is retained on return |

Screenshots show the product state described by each scene. Initial native captures
have no camera corrections. Inspection, navigation, dense-scope return and mobile
Focus selection scenes include their declared user actions. Capture helpers do not
reposition content solely to make an image appear successful. The [gallery manifest](evidence/map-canvas/gallery.json) records the sources for
12 scenes and 16 byte-verified original PNGs. These captures use V7 product code,
identical to V8.
Agent review and automated qualification do not substitute for owner acceptance.

## Reading limits

The canvas lays out the loaded page, up to 36 objects per lane before deduplication,
and paints dependency edges whose endpoints are present. It prioritizes selected
relations and draws at most 64 wires. The Relationships count also includes
containment; it is not a promise that every relationship appears as a wire on the
current page. The 71-object fixture covers pagination and scope return, rather than
simultaneous readability of all 142 relationships.

Fit can provide an overview at a reduced scale. Larger regions require movement,
zoom or focused inspection to read fine details. Automatic large/context framing
keeps a 65% floor; metadata at that scale is smaller. The 264 px overlay leaves room
for the qualified context but can still cover more distant native branches.
Resizing and opening the inspector do not reorder the world. Page, content or
detail changes can alter layout because they change objects or their heights.
Viewport memory lasts for the mounted workspace rather than across app reloads.
