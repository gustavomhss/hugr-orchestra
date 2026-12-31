---
name: atlas-integration-stories
description: Choose an in-process Atlas integration story for regressions across grounding, retrieval, memory and governance.
---

# In-process stories

Use `modules/atlas/packages/e2e/test/` to reproduce a user outcome across real packages inside one process. Find the story that exercises the affected boundary, change one input and assert the resulting verdict or visibility. This suite has no production `src/`. For suite selection, stop here.

Use the black-box suite if the failure depends on launching the executable or exchanging stdio messages. For current suite evidence use `atlas_context` with `{"action":"unit","unit":"modules/atlas/packages/e2e"}`. If held, report the gap. [Genesis flows](../../../modules/atlas/docs/genesis-maintenance/documents/s4/S4-L3-system-flows.md).
