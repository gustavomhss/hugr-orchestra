---
name: atlas-mcp-routing
description: Locate missing Atlas MCP stdio tools and distinguish injected read providers from governed memory writes.
---

# MCP tool discovery

Check which read providers were supplied when the server started. An injected memory read can be available without granting memory emission. Reads go to the corresponding provider; `atlas-memory-emit` goes through the governed handler. For that distinction, stop here.

Compare advertisement and dispatch in `modules/atlas/packages/mcp-server/src/server.ts`, then follow `server-read-tools.ts` or `server-memory-tools.ts`. For evidence use `atlas_context` with `{"action":"unit","unit":"modules/atlas/packages/mcp-server"}`. If held, report the gap. [Genesis boundaries](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-host-boundaries.md).
