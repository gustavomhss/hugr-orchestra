---
name: session-transcript-rendering
description: Locate a missing or incorrectly rendered message part, Markdown block, diff or review comment in a Session transcript.
---

# Transcript rendering

If the message part is present in the transcript view model but displays incorrectly, start in `packages/session-ui/src/components`. The renderer consumes a projection of Session data. A display problem alone is not a reason to resend a prompt. For orientation, stop here.

When investigating, compare the received part and its ID with `packages/session-ui/src/transcript-model.ts`. If the part disappeared before rendering, trace the app projection and the server response first. If the part is present, inspect the corresponding renderer and its context.

[Genesis session UI map](../../../modules/atlas/docs/genesis-maintenance/documents/s2/s2.l1.app-session.md). Only for current evidence: `{"action":"unit","unit":"packages/session-ui"}`. A hold leaves the claim unverified.
