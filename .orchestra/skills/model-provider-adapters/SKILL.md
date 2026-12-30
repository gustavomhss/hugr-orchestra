---
name: model-provider-adapters
description: Locate provider-specific request encoding, streamed response parsing and tool-call format differences across LLM providers.
---

# Provider adapters

## Quick answer

Provider-specific tool argument formats belong in the adapter layer in `packages/llm`. Keep the shared Session runner independent of each provider's payload shape. For a question about which layer to change, answer here and stop without another tool call.

## Only when asked to investigate the implementation

When investigating, compare the typed request in `packages/llm/src/llm.ts` with the route, provider and protocol adapter selected for that model. Check the outgoing schema and incoming tool arguments separately. If the model returned an invalid value, preserve the tool's validation error rather than guessing the intended arguments.

## Only for an explicit request for evidence

[Genesis provider map](../../../modules/atlas/docs/genesis-maintenance/documents/s1/s1.runtime.llm_providers.l1.md). Atlas request: `{"action":"unit","unit":"packages/llm"}`. If held, report that verification is unavailable and stop. Do not infer that the code is missing.
