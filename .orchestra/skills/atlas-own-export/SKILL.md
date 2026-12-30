---
name: atlas-own-export
description: Explain how Atlas turns an Own export into project skills, why an export can fail, and where to refresh a generated briefing.
---

# From Own export to skill

`atlas own-export` builds a snapshot from unit packs and Git source references. Materialization takes that snapshot and writes the corresponding skills and coverage. Editing a generated skill by hand breaks the match. For orientation, stop here.

For a refused export, inspect `modules/atlas/packages/adapter-io/src/own-export.ts`. Check the exact repository-relative unit ID and tracked files at HEAD. Resolve stale facts before exporting again. Review the whole projection, including carried units, before publishing it.

[Genesis engine map](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-atlas-engine.md). Only for explicit project verification: `{"action":"unit","unit":"modules/atlas/packages/adapter-io"}`. If held, report the gap and stop.
