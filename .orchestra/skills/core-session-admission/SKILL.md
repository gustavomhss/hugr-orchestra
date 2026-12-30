---
name: core-session-admission
description: Trace a prompt that was accepted but did not run, repeated message IDs, or duplicate model turns in Orchestra Core.
---

# Session admission and execution

## Quick answer

With `resume: false`, acceptance records the prompt but intentionally skips the wake. This is expected. For a question about that behavior, answer from this rule and stop without calling another tool.

## Only when asked to investigate the implementation

1. Inspect `packages/core/src/session/prompt-admission.ts`. Check the Session ID, message ID and delivery mode. An exact retry reconciles the existing input. Do not allocate a second message ID just to retry admission.
2. Check `resume`. With `resume: false`, admission intentionally skips the wake. Otherwise follow `execution.wake` to the Session coordinator. Concurrent resumes join the same local drain.
3. For a running turn, follow `packages/core/src/session/runner/llm-turn.ts`. If only a particular specialist lacks a tool, switch to `maestro-tool-routing` before changing execution.

See the [Genesis Session source map](../../../modules/atlas/docs/genesis-maintenance/documents/s1/s1.subslice01.session-state-completion.md) for state and persistence boundaries.

Only for a request to verify current project evidence: `{"action":"unit","unit":"packages/core"}`. File paths above are not unit IDs. If held, report the gap and stop.
