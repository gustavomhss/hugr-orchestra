---
name: atlas-wire-stories
description: Reproduce Atlas CLI subprocess, exit-code and MCP stdio failures through the black-box harness.
---

# Executable and wire tests

Use `modules/atlas/packages/e2e-blackbox/src/harness.ts` when process startup, exit status or the MCP exchange matters. It drives built entry points. An in-process test can pass while a binary is missing or the wire response is wrong. For choosing a suite, stop here.

Verify the executable started before interpreting its output. Keep assertions on observable results in the story, without importing product internals into the harness. For current harness evidence use `atlas_context` with `{"action":"unit","unit":"modules/atlas/packages/e2e-blackbox"}`. If held, report the gap. [Genesis maintenance context](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L4-maintenance.md).
