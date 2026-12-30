---
name: session-transcript-rendering
description: Locate a missing or incorrectly rendered message part, Markdown block, diff or review comment in a Session transcript.
---

# Transcript rendering

## Quick answer

Give both answers in one reply: `packages/session-ui/src/components` renders message parts and diffs. If the part already reached the view model, do not resend the prompt for a display problem. This is enough for orientation. Stop here.

## Only when asked to investigate the implementation

When investigating, compare the received part and its ID with `packages/session-ui/src/transcript-model.ts`. If the part disappeared before rendering, trace the app projection and the server response first. If the part is present, inspect the corresponding renderer and its context.

## Only for an explicit request for evidence

[Genesis session UI map](../../../modules/atlas/docs/genesis-maintenance/documents/s2/s2.l1.app-session.md). Atlas request: `{"action":"unit","unit":"packages/session-ui"}`. If held, report that verification is unavailable and stop. Do not infer that the code is missing.
