# HuGR Composer: FastAPI building blocks for the backend seat

HuGR Composer is an MCP server with a catalog of FastAPI building blocks: auth, data, API, realtime, resiliency, observability, compliance, deployment and testing. It scaffolds and composes services; its audit and verify tools check the kit itself. Generated applications need their own dependencies and acceptance checks. In Orchestra it is meant for the backend seat. That seat's permission profile allows its tools; for every other agent you decide with ordinary permission rules.

## Install

Requires Python 3.11 or later available as `python3`, Git and Bash. This source installation was verified on Linux with Python 3.11 and 3.12. Complete the setup before assigning Composer work to the backend seat.

```bash
git clone https://github.com/gustavomhss/hugr-composer.git
cd hugr-composer
git checkout 27a7c85ab5040cab7d501f04ead316813faac388
bash install.sh
```

The installer creates `.venv` inside the checkout, installs the complete package and its runtime dependencies, and prints the executable's absolute path in a generic MCP configuration. Use that path in the Orchestra configuration below; the installer's `mcpServers` JSON is for other MCP clients.

To choose another virtual environment location, run `INSTALL_DIR=/absolute/path/to/venv bash install.sh` from the checkout. See the [source installation guide](https://github.com/gustavomhss/hugr-composer/blob/27a7c85ab5040cab7d501f04ead316813faac388/README.md#install-and-connect).

## Turn it on

Merge the server and permission entries into your global config, `~/.config/orchestra/orchestra.json`, preserving existing entries. Replace the illustrative executable path below with the absolute path printed by `install.sh`:

```json
{
  "mcp": {
    "servers": {
      "hugr-composer": {
        "type": "local",
        "command": ["/home/example/projects/hugr-composer/.venv/bin/hugr-composer"],
        "timeout": { "request": 300000 }
      }
    }
  },
  "permissions": [{ "action": "hugr-composer_*", "resource": "*", "effect": "deny" }]
}
```

The server name must be `hugr-composer`: the backend seat is allowed exactly the tools whose names start with `hugr-composer_`. The `permissions` rule keeps those tools from Maestro and every other agent; the backend seat's own profile wins over it. Leave the rule out if you want other agents to use Composer too (see [Permissions](permissions.md)), or open one agent's screen and set the **hugr-composer (MCP server)** row on its Tools tab to Allow (see [The agent screen](agent-screen.md)). Composing a service can take a few minutes, which is why the request timeout is raised to five minutes.

Restart Orchestra to load the change. If you declare the server in a project's config instead, the project must be trusted first (see [Project trust](mcp-project-trust.md)).

## Use it

You do not call Composer yourself. When Maestro hands backend work to the backend seat, the seat starts from `hugr-composer_fastapi_meta_home`, picks building blocks from the catalog and composes them instead of writing that infrastructure by hand. Without the server, the seat writes the code itself.

If the server fails to start, its error appears with the other MCP failures (see [MCP and CLI failures](mcp-and-cli-failures.md)).


An explicit workspace choice stays with its draft when you switch tabs or reload. Restoring a saved workspace checks the repository's current workspace list before enabling the draft. If that workspace was removed, the draft returns to the repository default; a temporary lookup failure keeps the saved choice available for retry.
