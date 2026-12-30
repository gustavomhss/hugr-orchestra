---
name: atlas-fact-approval
description: Decide whether a staged Atlas candidate is approved, when advisory facts qualify for automatic acceptance, or who must ratify T0.
---

# Knowledge approval

Promoting a staged candidate always requires full ratification, even for T2. Only grounded, low-risk, uncontested T2 advisories outside that promotion path can qualify for automatic acceptance. A supplied provenance receipt must be trusted; missing receipts are treated as legacy data.

T0 requires human ratification. The local gate checks the `billy` marker, which alone cannot authenticate a human decision. For orientation, stop here.

To investigate a routing decision, inspect `modules/atlas/packages/knowledge/src/ratify/fastpath.ts` and `ratify.ts` in that directory. Distinguish eligibility for a route from evidence that publication occurred.

[Genesis knowledge map](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-atlas-engine.md). Only for explicit project verification: `{"action":"unit","unit":"modules/atlas/packages/knowledge"}`. If held, report the gap and stop.
