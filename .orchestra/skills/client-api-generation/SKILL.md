---
name: client-api-generation
description: Refresh stale SDK methods or types after an HttpApi change, or check whether the generated client can import Core or Server.
---

# Generated API clients

Run `bun run generate` from `packages/client` after a public Protocol or Server HttpApi change. Never hand-edit `src/generated` or `src/generated-effect`. Client runtime dependencies may include Schema and Protocol, never Core or Server. For orientation, stop here.

If a method is still missing, compare the Protocol group with `packages/client/src/contract.ts` and inspect both generated projections. Use `packages/sdk-next` when the application needs to compose the client with Core and Server.

[Genesis client boundaries](../../../modules/atlas/docs/genesis-maintenance/documents/s1/s1.api.boundaries.md). Only for current evidence: `{"action":"unit","unit":"packages/client"}`. A hold leaves the claim unverified.
