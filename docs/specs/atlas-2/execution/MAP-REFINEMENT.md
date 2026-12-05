# Atlas Map — refinement requested on 2026-12-05

Status: implementation and Linux qualification in progress.

## Request and starting point

Gustavo requested a substantial rework of Map after rejecting its clipping, bugs,
composition and finish. This is a new task after the completed integration of
[PR #1881](https://github.com/gustavomhss/hugr-orchestra/pull/1881), starting from
`dev` at `b1f2cac94eaba1b99db531561a30b359f8289fe9`. The previous 36 findings
retain their recorded resolution; this task does not reinterpret them as unfinished.

The existing captures show an inside object clipped in a three-object scope and
relation selection moving other objects out of the reading region. Source inspection
identified independent lane scrollports, unconditional top alignment and artificial
last-row padding. Repeated bars also consume a large part of the available height.

## Changes

- One scroll surface for consumer, scope and dependency groups, including the
  narrow horizontal layout. Complete node rectangles drive connector geometry.
- Minimum reveal for object selection; both relation endpoints are revealed when
  their union fits. Surviving connector identity and keyboard focus are retained.
- Cached horizontal/vertical reading anchors, pages and detail survive scope return.
  First entry and Frame expose the scope without rearranging objects.
- Complete wrapping names, solid node faces, restrained shared-token depth and a
  distinct scope group. Relation endpoints have an emphasis separate from selection.
- One toolbar for presentation, search, detail, relations and framing. The three
  detail levels use their existing localized labels in a select control.
- The redundant perspective row is omitted on Map; its destinations remain in Tools.
  Direction and coverage remain visible in a compact footer, with the longer guide
  in an upward disclosure that closes with Escape.

Scope, inspected object, relation and preparation target retain their independent
identities. Search, list, pagination, reading provenance and existing bounded graph
limits remain in force. No backend contract, historical performance gate or C05
work is reopened by this map refinement.

## Verification protocol

All product builds, tests, typechecks and palette generation run in GitHub Actions
Linux. The available checkout is a partial exact-source staging tree; the runner
snapshots are built through GitHub's tree API with the complete recorded base tree,
an explicit file delta and the existing validated `.ci-run.json` request. The
existing `test-ci` workflow and its controls are unchanged.

The baseline snapshot is `6340e8cea8038f059c4c32116c42e291aacf706a`, containing
only the new six-case map regression spec and the CI request over the starting
product. Its [run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47487017239)
is pending at this checkpoint. The spec captures actual initial positions before
geometry assertions; it never scrolls an object to improve a screenshot.

The same declared fixture and assertions cover 1440px light/dark, 1024px light and
390px light/dark. Focused scenarios cover selection, relation endpoints, responsive
containment, detail changes, scope return, keyboard use and CSS scale. Fixture data
is explicitly synthetic; it exercises the real production bundle, not the installed
Desktop or the user's live store. Final run results and image review will be
recorded here after execution.

## Acceptance boundary

Automated geometry and agent image review do not grant Gustavo's visual approval.
The new design remains reviewable by the owner. Historical C05, performance and
task-acceptance statuses retain their existing recorded limits. No release or
production deployment is part of this task.
