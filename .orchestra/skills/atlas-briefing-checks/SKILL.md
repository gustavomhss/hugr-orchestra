---
name: atlas-briefing-checks
description: Diagnose why a generated Own skill is visible while its verified briefing is held or its source blobs no longer match.
---

# Verified briefings

## Quick answer

`HOLD` means the briefing could not be verified. It does not prove that a source file disappeared. A skill can be visible even when its snapshot or source references fail verification. For a question about what `HOLD` means, answer here and stop without another tool call.

## Only when diagnosing a specific failure

For an evidence mismatch, start with `verifyHostContext` in `modules/atlas/packages/retrieval/src/host-context.ts`. Compare the snapshot revision and the referenced files. Use the exact unit ID from the skill. A catalog entry alone cannot establish a rule.

## Only for an explicit request for project evidence

[Genesis retrieval map](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-atlas-engine.md). Atlas request: `{"action":"unit","unit":"modules/atlas/packages/retrieval"}`. If held, report the gap and stop.
