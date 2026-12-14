// Shared fallback, outside the parity-checked locale files like read-inspection.
export const PLANNING_COPY = {
  "ui.planning.raw": "Raw result",
  "ui.planning.scenario": "Scenario {{id}}",
  "ui.planning.choose": "Compare scenarios",
  "ui.planning.revision": "Revision comparison",
  "ui.planning.partial": "Partial projection",
  "ui.planning.complete": "Declared projection",
  "ui.planning.impact": "Direct: {{direct}} · Downstream: {{downstream}} · Unknown: {{unknown}}",
  "ui.planning.edge": "Dependency",
  "ui.planning.source": "Direct change",
  "ui.planning.proof": "Declared criteria: {{count}} · No execution evidence",
  "ui.planning.stale": "Stale artifact · Refresh before comparing",
  "ui.planning.unknown": "No reference digest · Check the source",
  "ui.planning.matched": "Supplied digest matches",
  "ui.planning.criterion": "Criterion {{id}} · Instruction: {{instruction}} · Check: {{oracle}}",
} as const
