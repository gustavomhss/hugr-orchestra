---
name: tui-input-routing
description: Trace a keyboard shortcut, prompt or dialog that misbehaves in the terminal UI launched by the Orchestra CLI.
---

# Terminal input

The CLI launches the terminal UI. The interactive keymap belongs to `packages/tui`. A shortcut that fails only while a dialog has focus is a TUI routing question. For orientation, stop here.

When investigating, start with `packages/tui/src/keymap.tsx` and the focused control. Check `packages/tui/src/app.tsx` for app-level bindings. If the action fires but the Session does not change, compare the client request in `packages/tui/src/context/session-actions.ts` with the API contract before changing key bindings.

[Genesis terminal map](../../../modules/atlas/docs/genesis-maintenance/documents/s2/s2.l1.design-tui.md). Only for current evidence: `{"action":"unit","unit":"packages/tui"}`. A hold leaves the claim unverified.
