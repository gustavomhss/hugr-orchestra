---
name: tui-input-routing
description: Trace a keyboard shortcut, prompt or dialog that misbehaves in the terminal UI launched by the Orchestra CLI.
---

# Terminal input

## Quick answer

`packages/tui` owns the interactive keymap and dialog focus. The CLI launches the terminal UI. For a question about which layer handles a shortcut, answer here and stop without another tool call.

## Only when asked to investigate the implementation

When investigating, start with `packages/tui/src/keymap.tsx` and the focused control. Check `packages/tui/src/app.tsx` for app-level bindings. If the action fires but the Session does not change, compare the client request in `packages/tui/src/context/session-actions.ts` with the API contract before changing key bindings.

[Genesis terminal map](../../../modules/atlas/docs/genesis-maintenance/documents/s2/s2.l1.design-tui.md). Only for current evidence: `{"action":"unit","unit":"packages/tui"}`. A hold leaves the claim unverified.
