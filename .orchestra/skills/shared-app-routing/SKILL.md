---
name: shared-app-routing
description: Decide where to fix navigation, settings or a screen that behaves the same way in the browser and Desktop.
---

# Shared application

For a navigation issue reproduced in both hosts, start in `packages/app-shell` (`@orchestra/app`). Both hosts mount the same Solid application. A change to a shared route belongs there. For a location question, answer here and stop.

When investigating, trace route composition and providers in `packages/app-shell/src/app.tsx`. If only a message part looks wrong, follow `session-transcript-rendering`. If only native window behavior differs, inspect the Desktop bridge before changing shared routing.

[Genesis application map](../../../modules/atlas/docs/genesis-maintenance/documents/s2/s2.l1.app-session.md). Only for current evidence: `{"action":"unit","unit":"packages/app-shell"}`. A hold leaves the claim unverified.
