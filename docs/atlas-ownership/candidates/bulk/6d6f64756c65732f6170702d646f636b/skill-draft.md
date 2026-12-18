# modules/app-dock

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- MCP Dock and Linux workspace tools: the hooks that let an agent read and operate desktop apps over the Electron main channel.
  Source: git "modules/app-dock/README.md" @ 4733021c4c76e5fdd3ffdd2d9c8fa6749b654714 L3–3

- The package-local 'test' script maps to 'bun test --timeout 30000'. This is the declared recipe, not a recorded pass.
  Source: git "modules/app-dock/package.json" @ 86a5b92da8a1f099308b70c2ab30b8a44069ff11 L17–17

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "modules/app-dock/package.json" @ 86a5b92da8a1f099308b70c2ab30b8a44069ff11 L18–18

- `AppDockTools.contribution` (`src/application-tools.ts`) registers both as core Tools on V2 and, through its `app-dock/linux-reaper` node, sends `linux.session.close` when a Session is deleted.
  Source: git "modules/app-dock/README.md" @ 4733021c4c76e5fdd3ffdd2d9c8fa6749b654714 L8–8

- `createAppDockHooks` (`src/app-dock.ts`) and `createLinuxWorkspaceHooks` (`src/linux-workspace.ts`) take a `Transport` (`src/transport.ts`) to Electron main.
  Source: git "modules/app-dock/README.md" @ 4733021c4c76e5fdd3ffdd2d9c8fa6749b654714 L7–7

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
