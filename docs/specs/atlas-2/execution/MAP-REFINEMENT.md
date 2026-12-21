# Atlas Map — refinement requested on 2026-12-05

Status: implementation and scoped Linux qualification complete on
48d6e325d01eee0708061049aa24c161a3fdc1b0; integration tracked in PR #1883.
The owner subsequently rejected the delivered canvas as unusable. Its structural
replacement is tracked in [MAP-CANVAS.md](MAP-CANVAS.md) and PR #1884. The execution
receipts below remain historical evidence, not acceptance of that composition.

## Request and starting point

Gustavo requested a substantial rework of Map after rejecting its clipping, bugs,
composition and finish. This is a new task after the completed integration of
[PR #1881](https://github.com/gustavomhss/hugr-orchestra/pull/1881), starting from
dev at b1f2cac94eaba1b99db531561a30b359f8289fe9. The previous 36 findings
retain their recorded resolution; this task does not reinterpret them as unfinished.
The new work is in [PR #1883](https://github.com/gustavomhss/hugr-orchestra/pull/1883).

The baseline captures reproduce an inside object clipped in a three-object scope.
Source inspection identified independent lane scrollports, unconditional top
alignment and artificial last-row padding. Repeated bars also consumed a large
part of the available height. These were interaction and composition problems,
not missing data that could be repaired by inventing node descriptions.

## Implemented behavior

- One scroll surface contains consumer, scope and dependency groups. Complete
  node rectangles drive SVG geometry, including CSS scale and horizontal panning.
  External context follows the viewport vertically only when the entire frontier
  fits; larger frontiers remain part of ordinary shared scrolling.
- An already visible object stays in place. Selection reveals the minimum needed;
  a selected relation shows both complete endpoints when their union fits. An
  automatic vertical reveal or explicit relation reveal can settle at a nearby card gap while retaining the
  framed objects, avoiding unnamed tails where a safe position exists. The shared world has a 64px trailing gutter for this framing. Manual
  scrolling does not trigger automatic framing.
- Horizontal and vertical reading anchors, pages and detail survive scope return.
  The cache excludes pinned frontier context from its scrolling anchor and prefers
  the visible inspected card, preserving its position when the inspector changes
  the map width. Frame returns to the scope without changing object order. Window
  resize repeats the minimum reveal for the selected object or relation.
- Complete wrapping names, solid node faces, restrained shared-token depth and a
  distinct scope group establish the hierarchy. Related endpoints have emphasis
  separate from object selection. Repository paths and full detail remain available.
- The toolbar holds presentation, search, detail, relations and framing. The three
  existing localized detail levels replace the misleading plus/minus metaphor.
  Map omits the extra perspective row whose destinations remain in Tools. The
  compact footer retains direction, counts and coverage, with a longer reading
  guide in an upward disclosure. Narrow breadcrumbs retain every destination.
- Maps up to 716px wide use one inside column. Short desktop windows compact the
  inspector header and actions to retain reading space. At 390px, the selected
  object stays readable while the wider world remains available by horizontal pan;
  simultaneous visibility of all objects is not promised on a phone.
- Keyboard inspection and stacked pointer inspection reveal the heading and Close.
  Delayed automatic focus yields to a later explicit focus. Close returns to the
  connected source card, surviving relation or persistent toolbar control, including
  the search surface. Object, relation, scope and preparation-target identities
  remain independent.
- Curves obstructed by a third card try a bounded set of nearby clear channels with
  rounded corners. Connector identity survives remeasurement. Existing graph and
  pagination limits remain; the router retains its original curve if its bounded
  search cannot find a free channel.

## Execution and retained negative evidence

All product builds, tests, typechecks and palette generation run in GitHub Actions
Linux. The local checkout is a partial exact-source staging tree. Runner snapshots
use GitHub's tree API with a complete recorded base tree, explicit file deltas and
the existing validated .ci-run.json request. The test-ci workflow and controls
are unchanged. No local product runtime or tests were used.

| Round | Product source | UI result | Evidence |
| --- | --- | --- | --- |
| Baseline | b1f2cac | 3 passed / 3 failed | [run 47487017239](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47487017239), [receipt](evidence/map-refinement/baseline-ui.json) |
| V1 | 8c5b189 | 8 passed / 1 failed | [run 47487460474](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47487460474), [receipt](evidence/map-refinement/v1-ui.json) |
| V2 | 81ff803 | 62 passed / 5 failed | [run 47489026587](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47489026587), [receipt](evidence/map-refinement/v2-ui.json) |
| V3 | fa976d2 | 65 passed / 2 failed | [run 47491084850](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47491084850), [receipt](evidence/map-refinement/v3-ui.json) |
| V4 | 1fea2d1 | 21 passed / 1 failed, 22 affected cases | [run 47492481394](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47492481394), [receipt](evidence/map-refinement/v4-ui.json) |
| V5 | 95691fc | 21 passed / 1 failed, 22 affected cases | [run 47492823103](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47492823103), [receipt](evidence/map-refinement/v5-ui.json) |
| V6 final | 48d6e32 | 10 passed / 0 failed, Map refinement cases | [run 47493447733](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47493447733), [receipt](evidence/map-refinement/final-ui.json) |

The baseline failed both desktop complete-card checks and the selection scenario's
complete-card precondition. Its original images were captured before assertions.
V1 exposed an incorrect dense-scope target expectation; entering a scope sets the
scope target under the existing contract. V1's type run also found widened fixture
edge literals, corrected with literal types. Neither was hidden as a product pass.

V2 passed all ten new Map cases but failed five existing journeys: native external
context clipped vertically, the 1024px relation left an unnamed consumer fragment
in both themes, automatic mobile focus raced the target action, and the 600px
desktop inspector had zero reading-body height. V3 fixed the native boundary,
mobile target action and reading body. The two 1024px cases then exposed an unnamed
inside-card tail at the end of the canvas. V4 added shared trailing clearance and
kept the compact inspector target action visible. V5 additionally permits bounded
gap alignment for an explicit relation whose endpoints were already visible.
Both V4 and V5 passed 21 of 22 affected cases; their remaining failure was the dense
scope-return scenario. The cached anchor could refer to pinned frontier context
instead of the scrolling content. V6 excludes pinned frontiers and prefers the
visible inspected card as the anchor. All ten Map refinement cases then passed.
All failing assertions remain, with stronger checks for visible path and target
action in the short inspector. The strengthened shared-canvas name oracle still
rejects visible anonymous fragments; no screenshot helper scrolls or focuses to
improve the composition.

V2's [combined types](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47489029324)
and [59 unit/palette tests plus generator collector](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47489032542)
passed. V3 repeats [types](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47491087659)
and [units/palettes/generator](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47491091069)
and both passed. The final [V6 type run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47493450847)
passed the combined seven-package check on snapshot
cf99f6fd00b588763756719028e070ed7339d03f; the app check includes E2E types.
The [type receipt](evidence/map-refinement/types.json) records that execution.
[V4 units/palettes/generator](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47492487855)
passed 59 tests plus the collector: 60 tests, 1,509 assertions and seven unchanged
generated blobs. Its product source is 1fea2d142ba670e62a1eeb412327812c43b5107b.
The two subsequent DOM-only changes adjust the explicit relation reveal trigger
and cached reading anchor. The final CSS and unit-module inputs are identical to
that V4 qualification, which is reused explicitly in the
[palette and unit receipt](evidence/map-refinement/palette-and-unit.json).

## Review and integration boundary

The full V3 UI selection contains 67 cases across 24 specs: the previous 57 journeys
and ten new Map cases. They exercise the production bundle using declared
synthetic fixtures and an isolated indexed source corpus. Initial captures cover
1440px light/dark, 1024px light and 390px light/dark. The scenarios include relation
framing, resize, selection stability, keyboard/pointer return, search/list/detail
identity, dense pagination/scope return and CSS scale. The native inspector also
exercises short-window reading and separate body scrolling. The final
[qualification](evidence/map-refinement/qualification.json) covers those 67 cases
through explicitly attributed execution and reuse:

| Qualified selection | Cases | Source and execution |
| --- | --- | --- |
| Map refinement | 10 | V6, 48d6e325d01eee0708061049aa24c161a3fdc1b0; run 47493447733, snapshot e05d7eb097eb1d5071ffa3b64b5d548f64a7c7ee |
| Capture, first use and inspector, excluding Map refinement | 12 | Passing V5 cases reused from run 47492823103 |
| Remaining prior UI journeys | 45 | Passing V3 cases reused from run 47491084850 |
| Total qualified selection | 67 | 10 final-source executions + 12 V5 reuses + 45 V3 reuses |

V4 and V5 each executed 22 affected cases. The final V6 run reexecuted the ten Map
refinement cases after the cache-anchor fix. The
[scope comparison](evidence/map-refinement/final-scope.json) records the complete
source delta and reuse rationale; no full 67-case rerun on the final source is
claimed. Original image provenance and the sample inspected are recorded in the
[visual review](evidence/map-refinement/visual-review.md) and
[gallery manifest](evidence/map-refinement/gallery-manifest.json).

The source composition preserves concurrent dev commit
ef6f6a85939eb9158630f920b9b05bab1434d1bd, whose three Mac workflow files are
unrelated to the 13-path Atlas product delta. Source guards passed on final source
48d6e325d01eee0708061049aa24c161a3fdc1b0:
[guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47493433550)
and [Own](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47493433534).
Qualification is complete. PR #1883 records the final documentation head, its
guards and the actual integration result.

Automated geometry and agent image review do not grant Gustavo's visual approval.
Historical C05, performance and task-acceptance statuses retain their recorded
limits. This task does not certify the installed Desktop and includes no release
or production deployment.

