---
name: atlas-memory-scope
description: Explain which notes a seat receives at turn start and whether a remembered observation becomes shared project knowledge.
---

# Seat memory

## When asked what Atlas can prove or what is verified today

Call `atlas_context` with `{"action":"unit","unit":"modules/atlas/packages/memory"}`. If held, lead with what Atlas could not verify and stop the lookup. This skill gives guidance only. A general sharing rule cannot establish who received a particular note.

## Quick answer

Saving an observation in a specialist's memory neither publishes a project fact nor automatically shares it with every seat. The Atlas turn header combines shared awareness and orientation with the member's own project rules. For default visibility without a request for evidence, answer here and stop without another tool call.

## Only when investigating a specific note

For a missing note, check its owner and kind before investigating `modules/atlas/packages/memory/src/inject.ts`. For a proposed shared rule, follow the knowledge review process rather than copying private notes into other seats.

[Genesis memory map](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L1-atlas-engine.md).
