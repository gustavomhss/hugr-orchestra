---
name: atlas-fact-freshness
description: Explain whether a FRESH Atlas fact is true and why a claim can lose HOLDS after its source changes.
---

# Freshness and truth

`FRESH` describes the source anchor. It does not prove the claim. The grounding gate can downgrade an unsupported `HOLDS` to `NA`; it cannot create a positive verdict. For orientation, answer here and stop.

For a particular discrepancy, compare the incoming status with the anchor and freshness checks in `modules/atlas/packages/grounding/src/gate.ts`. A missing basis for verification does not establish that a rule was broken.

[Genesis engine map](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-atlas-engine.md). Only for explicit project verification: `{"action":"unit","unit":"modules/atlas/packages/grounding"}`. If held, report the gap and stop.
