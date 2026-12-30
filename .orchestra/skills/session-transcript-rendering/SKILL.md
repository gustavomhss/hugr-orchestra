---
name: session-transcript-rendering
description: Locate a missing or incorrectly rendered message part, Markdown block, diff or review comment in a Session transcript.
---

# Transcript rendering

## Quick answer

`packages/session-ui/src/components` renders message parts and diffs. When the view model already contains the part, a display problem alone does not justify resending the prompt. For a rendering location or resend question, answer here and stop without another tool call.

## Only when asked to investigate the implementation

When investigating, compare the received part and its ID with `packages/session-ui/src/transcript-model.ts`. If the part disappeared before rendering, trace the app projection and the server response first. If the part is present, inspect the corresponding renderer and its context.

[Genesis session UI map](../../../modules/atlas/docs/genesis-maintenance/documents/s2/s2.l1.app-session.md). Only for current evidence: `{"action":"unit","unit":"packages/session-ui"}`. A hold leaves the claim unverified.
