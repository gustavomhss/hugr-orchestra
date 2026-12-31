---
name: atlas-write-verdicts
description: Diagnose a rejected Atlas write and distinguish malformed arguments, a policy refusal and an internal fault across CLI and MCP.
---

# Governed writes

Both transports use the governed handler. Check the verdict and guidance before retrying. Correct malformed input at the caller, resolve a refusal through its stated prerequisite, and investigate an internal fault at the handler. Switching transports does not grant write authority. For triage, stop here.

Compare the schema and dispatch in `modules/atlas/packages/tools/src/handler.ts` with attribution in `fault.ts`. For current evidence use `atlas_context` with `{"action":"unit","unit":"modules/atlas/packages/tools"}`. If held, report the gap. [Genesis boundaries](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-host-boundaries.md).
