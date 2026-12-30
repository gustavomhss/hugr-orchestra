---
name: model-provider-adapters
description: Locate provider-specific request encoding, streamed response parsing and tool-call format differences across LLM providers.
---

# Provider adapters

When one provider requires a different wire format for the same typed request, handle the translation in `packages/llm`. Keep the shared Session runner independent of that provider's payload shape. For orientation, stop here.

When investigating, compare the typed request in `packages/llm/src/llm.ts` with the route, provider and protocol adapter selected for that model. Check the outgoing schema and incoming tool arguments separately. If the model returned an invalid value, preserve the tool's validation error rather than guessing the intended arguments.

[Genesis provider map](../../../modules/atlas/docs/genesis-maintenance/documents/s1/s1.runtime.llm_providers.l1.md). Only for current evidence: `{"action":"unit","unit":"packages/llm"}`. A hold leaves the claim unverified.
