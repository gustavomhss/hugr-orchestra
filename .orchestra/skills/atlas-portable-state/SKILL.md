---
name: atlas-portable-state
description: Decide which Atlas data travels with a project and diagnose reconstruction from STORE, trailers, notes or PR attachments.
---

# Reconstructing portable state

Use STORE records and supported trailers for portable state. Notes are an overlay. A PR-only attachment cannot supply the canonical copy. For a placement question, stop here.

When an import differs, compare placement and projected data in `modules/atlas/packages/persist/src/source.ts`, then inspect `reconstruct.ts` and the scrub policy. Check the representation before attributing a changed address to data loss. For evidence use `atlas_context` with `{"action":"unit","unit":"modules/atlas/packages/persist"}`. If held, report the gap. [Genesis persistence map](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-atlas-engine.md).
