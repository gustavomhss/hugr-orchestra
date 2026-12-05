# Atlas Map: spatial canvas rework

Status: implementation under qualification. The owner rejected the canvas delivered
by PR #1883 as unusable. Its passing tests remain historical evidence; they do not
constitute acceptance of that composition or qualification of this replacement.

## Interaction and composition

The Map now occupies the workspace beneath a combined scope/context header. Its
objects have stable world coordinates derived from dependency direction. Connected
components reserve horizontal wire corridors, cycles retain their real return
edges, and objects without visible dependencies occupy a separate region. Only
dependency edges are painted; containment remains in scope navigation and Relations.

Blank-space drag and trackpad scrolling move a camera. Ctrl/Command scrolling and
explicit controls zoom around a stable point. Fit frames the whole current page;
Focus selection frames the selected object or relation endpoints. Initial entry to
a dense scope retains readable nodes instead of reducing the graph to tiny labels.

Selection highlights dependencies. Inspection is an explicit eye action or the I
key. The inspector overlays the canvas and never changes object world coordinates.
Scope return retains camera, page, detail and selection. Search, List, provenance,
relation witnesses and preparation-target identity keep their existing contracts.

Node names wrap, missing-purpose placeholders are omitted from the spatial map,
and directory navigation uses a compact action. EN/pt-BR copy follows existing
Orchestra terms, cross-checked against Mozilla and Microsoft localized shortcuts.

## Qualification boundary

All product execution, types, tests and palette generation run through the existing
GitHub Actions Linux test-ci workflow. Local work is limited to source editing and
evidence inspection. The complete remote base tree is preserved when composing a
snapshot from this partial source staging directory. No local product runtime,
Desktop restart, release or production deployment is part of this work.

New canvas journeys check useful viewport area, readable initial geometry, real
pan/zoom, pointer anchoring, stable world coordinates, dense scope return, keyboard
inspection and actual connector ports/corridors. Pure layout tests cover direction,
cycles, disconnected objects, tall cards and long connections. The existing affected
journeys are being updated to the new interaction contract while retaining their
clipping, focus, provenance, mobile and scope-return checks.

Screenshots must come from the actual product without camera adjustments during
capture. Agent review and automated checks do not substitute for owner visual
acceptance. Run receipts and the inspected capture set will be recorded here before
qualification is claimed complete.
