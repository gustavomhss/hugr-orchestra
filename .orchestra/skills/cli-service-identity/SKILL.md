---
name: cli-service-identity
description: Diagnose CLI daemon reuse, a rejected same-database probe, or a terminal and Desktop connecting to different Orchestra servers.
---

# CLI service identity

## Quick answer

During Desktop recovery, `service status --same-database` must refuse reuse if the registered database differs from the exact absolute path, even when the port responds. Ordinary CLI startup does not request this database check. For a question about that distinction, answer here without another tool call.

## Only when asked to investigate the implementation

The default terminal command obtains a daemon transport. It can reuse a compatible service, so a new terminal does not imply a new server.

For Desktop recovery, `matchesDesktopOwner` in `apps/cli/src/services/daemon.ts` requires a nonempty registration ID, matching version, exact absolute database path and loopback URL (`http://127.0.0.1` with a valid port) before authenticated health. Keep passwords out of diagnostics.

If the registration fails those checks, preserve the refusal. Investigate which binary and state directory Desktop selected with `desktop-startup-map`. If the connection succeeds but a prompt sits idle, continue with `core-session-admission`.

For service reuse questions, answer from these checks and stop. See the [Genesis CLI source map](../../../modules/atlas/docs/genesis-maintenance/documents/s5/s5.cli.source-l1.adopted.md) for command composition and transport.

Only for a request to verify current project evidence: `{"action":"unit","unit":"apps/cli"}`. If held, report the gap and stop. The catalog cannot verify the rule.
