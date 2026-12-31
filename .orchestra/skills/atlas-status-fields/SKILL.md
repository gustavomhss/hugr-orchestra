---
name: atlas-status-fields
description: Decode Atlas contract fields when a tier, freshness label and verdict appear to disagree.
---

# Reading a fact record

Read the fields independently. `T0`, `T1` and `T2` classify the rule. `FRESH`, `DRIFTED` and `STALE` describe its source anchor. Look at the verdict (`HOLDS`, `BROKEN`, `NA` or `advisory`) to see what the evaluator reported. A fresh source can expose a broken rule. For field meanings, stop here.

For a serialization mismatch compare the producer with `modules/atlas/packages/contracts/src/status.ts` and `tier.ts`. To verify the current contract use `atlas_context` with `{"action":"unit","unit":"modules/atlas/packages/contracts"}`. If held, report the gap. [Genesis field map](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-atlas-engine.md).
