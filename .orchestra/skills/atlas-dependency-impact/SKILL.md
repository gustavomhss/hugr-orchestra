---
name: atlas-dependency-impact
description: Trace downstream consumers in the Atlas index and interpret unresolved SCIP edges or incomplete impact results.
---

# Who could be affected?

Follow reverse dependencies to find consumers. Forward edges show what the selected unit uses. Unresolved references and dynamic calls can leave consumers out, so an empty reverse result alone cannot establish zero impact. Files changing together are a separate signal. For direction alone, stop here.

For a missing edge, inspect `modules/atlas/packages/index/src/build.ts` for the definition and reference, then `depgraph.ts` for traversal. For current index behavior use `atlas_context` with `{"action":"unit","unit":"modules/atlas/packages/index"}`. If held, leave coverage unverified. [Genesis index map](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-atlas-engine.md).
