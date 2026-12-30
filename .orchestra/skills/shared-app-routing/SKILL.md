---
name: shared-app-routing
description: Decide where to fix navigation, settings or a screen that behaves the same way in the browser and Desktop.
---

# Shared application

## Quick answer

Shared navigation lives in `packages/app-shell` (`@orchestra/app`). Both Desktop and the browser mount this Solid application. For a location question, give the package name and stop without another tool call.

## Only when asked to investigate the implementation

When investigating, trace route composition and providers in `packages/app-shell/src/app.tsx`. If only a message part looks wrong, follow `session-transcript-rendering`. If only native window behavior differs, inspect the Desktop bridge before changing shared routing.

[Genesis application map](../../../modules/atlas/docs/genesis-maintenance/documents/s2/s2.l1.app-session.md). Only for current evidence: `{"action":"unit","unit":"packages/app-shell"}`. A hold leaves the claim unverified.
