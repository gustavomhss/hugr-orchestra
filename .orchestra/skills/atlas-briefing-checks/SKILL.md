---
name: atlas-briefing-checks
description: Diagnose why a generated Own skill is visible while its verified briefing is held or its source blobs no longer match.
---

# Verified briefings

Discovery proves the skill is visible. Verification separately checks project identity, catalog, snapshot, generated files and current source blobs. A held briefing does not prove that the code is missing. For orientation, stop here.

For an evidence mismatch, start with `verifyHostContext` in `modules/atlas/packages/retrieval/src/host-context.ts`. Compare the snapshot revision and the referenced files. Use the exact unit ID from the skill. A catalog entry alone cannot establish a rule.

[Genesis retrieval map](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-atlas-engine.md). Only for explicit project verification: `{"action":"unit","unit":"modules/atlas/packages/retrieval"}`. If held, report the gap and stop.
