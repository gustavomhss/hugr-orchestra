---
name: desktop-startup-map
description: Trace an Orchestra window that opens before the server is ready, or determine whether closing Desktop should stop the backend.
---

# Desktop startup

A visible window proves that Electron opened it. Check authenticated server readiness separately. Main starts the backend; the renderer reaches native services through the preload bridge.

1. Start in `apps/desktop/src/main/desktop-main.ts` to identify the selected startup mode. For the default owned sidecar, follow `apps/desktop/src/main/owned-serve.ts`.
2. For an existing shared process, check `apps/desktop/src/main/background-cli.ts`. The same-database status probe asks the CLI whether it can reuse a registered service. Closing the window must not terminate a CLI-owned service. Follow `cli-service-identity` for the registration checks.
3. If the server is healthy but the window still shows a connection failure, follow `desktop-startup-maintenance` for the reconnect path.

For startup troubleshooting, answer from these steps and stop. See the [Genesis source map](../../../modules/atlas/docs/genesis-maintenance/documents/s2/s2.l1.desktop-web.md) for the process boundary.

Only for a request to verify current project evidence: `{"action":"unit","unit":"apps/desktop"}`. If held, report the gap and stop. The catalog cannot verify the rule.
