---
name: http-handler-routing
description: Trace an existing HTTP route from the Server handler to Core when request context or HTTP error mapping is wrong.
---

# HTTP handlers

## Quick answer

`packages/server/src/handlers` maps domain outcomes onto the HTTP contract declared in Protocol. Core implements the domain operation. For a question about where the mapping lives, answer here and stop without another tool call.

## Only when asked to investigate the implementation

When investigating, confirm registration in `packages/server/src/handlers.ts`. Compare the handler's error mapping with the declared group and middleware. If the domain result itself is wrong, follow the invoked service. If the public contract changes, follow `api-route-contract` and regenerate the client.

[Genesis API boundaries](../../../modules/atlas/docs/genesis-maintenance/documents/s1/s1.api.boundaries.md). Only for current evidence: `{"action":"unit","unit":"packages/server"}`. A hold leaves the claim unverified.
