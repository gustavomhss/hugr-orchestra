---
name: atlas-fact-approval
description: Decide whether a staged Atlas candidate is approved, when advisory facts qualify for automatic acceptance, or who must ratify T0.
---

# Knowledge approval

Staging records a candidate for review. T0 requires human ratification. The automatic path is restricted to grounded, low-risk, uncontested T2 advisories. A high model confidence score cannot substitute for these conditions. For orientation, stop here.

To investigate a routing decision, inspect `modules/atlas/packages/knowledge/src/ratify/fastpath.ts` and `ratify.ts` in that directory. Distinguish eligibility for a route from evidence that publication occurred.

[Genesis knowledge map](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-atlas-engine.md). Only for explicit project verification: `{"action":"unit","unit":"modules/atlas/packages/knowledge"}`. If held, report the gap and stop.
