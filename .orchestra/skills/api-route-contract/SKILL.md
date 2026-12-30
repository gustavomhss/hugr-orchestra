---
name: api-route-contract
description: Decide where to declare a public /api endpoint, request shape, response schema, middleware requirement or typed error.
---

# HTTP contract

## Quick answer

Declare the endpoint and its typed errors in the relevant group under `packages/protocol/src/groups`. Protocol defines the public contract. Server supplies the handler. For a contract location question, answer here and stop without another tool call.

## Only when asked to change the implementation

Keep reusable domain shapes in Schema and avoid importing Core into Protocol.

When changing a route, check group composition in `packages/protocol/src/api.ts`, then follow `http-handler-routing`. After a public HttpApi change, run `bun run generate` from `packages/client` and review the generated diff.

[Genesis API boundaries](../../../modules/atlas/docs/genesis-maintenance/documents/s1/s1.api.boundaries.md). Only for current evidence: `{"action":"unit","unit":"packages/protocol"}`. A hold leaves the claim unverified.
