---
name: atlas-doctor-triage
description: Diagnose Atlas CLI mining that visits zero sites and distinguish doctor reground proposals from writes.
---

# Atlas CLI diagnostics

If mining visited zero sites, start with `atlas doctor index` to check the file tree and SCIP data. `atlas doctor reground` proposes a change. A successful diagnostic does not apply that change. For picking a diagnostic, stop here.

For dispatch failures inspect `modules/atlas/packages/cli/src/doctor.ts`; for index inputs follow `doctor-index.ts`. To verify CLI behavior use `atlas_context` with `{"action":"unit","unit":"modules/atlas/packages/cli"}`. If held, report the gap. [Genesis operational context](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L4-operational.md).
