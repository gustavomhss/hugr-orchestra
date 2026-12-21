---
name: maestro-orchestra-setup-composer
description: What HuGR Composer is and how to install its standalone server and enable it for the backend seat.
internal: true
when: The owner asks about Composer, FastAPI building blocks, or why the `backend` seat is not using them.
not-when: The question is a general MCP server failure (use the MCP errors leaf).
covers: []
---

# HuGR Composer

Composer is an MCP server (a Python package) with a catalog of FastAPI building blocks: auth, data, API, realtime, resiliency, observability, compliance, deployment and testing. It scaffolds and composes services; its audit and verify tools check the kit itself. Generated applications need their own dependencies and acceptance checks. In Orchestra it serves the `backend` seat.

## Install

Require Python 3.11 or later available as `python3`, Git and Bash. This source installation was verified on Linux with Python 3.11 and 3.12. Complete setup before assigning Composer work to `backend`.

```bash
git clone https://github.com/gustavomhss/hugr-composer.git
cd hugr-composer
git checkout 27a7c85ab5040cab7d501f04ead316813faac388
bash install.sh
```

The installer creates `.venv` inside the checkout, installs the complete package and its runtime dependencies, and prints the executable's absolute path in a generic MCP configuration. Reuse the path in the Orchestra configuration below; do not paste the installer's `mcpServers` JSON into Orchestra's config.

To choose another virtual environment location, run `INSTALL_DIR=/absolute/path/to/venv bash install.sh` from the checkout. See the [source installation guide](https://github.com/gustavomhss/hugr-composer/blob/27a7c85ab5040cab7d501f04ead316813faac388/README.md#install-and-connect).

## Turn it on

Merge these server and permission entries into the global config (`~/.config/orchestra/orchestra.json`), preserving existing entries. Replace the illustrative executable path with the absolute path printed by `install.sh`:

```json
{
  "mcp": { "servers": { "hugr-composer": { "type": "local", "command": ["/home/example/projects/hugr-composer/.venv/bin/hugr-composer"], "timeout": { "request": 300000 } } } },
  "permissions": [{ "action": "hugr-composer_*", "resource": "*", "effect": "deny" }]
}
```

- The server name must be `hugr-composer`. The `backend` seat declares `mcp: ["hugr-composer"]` and is allowed tools whose names start with `hugr-composer_`.
- The deny rule keeps the tools from Maestro and other agents; the seat's own profile wins over it. Leave it out to share Composer, or set the `hugr-composer (MCP server)` row on one agent's Tools tab to Allow.
- The 300000 ms request timeout is there because composing can take minutes.
- Restart Orchestra to load the change. Declared in a project config instead, the project must be trusted first (global `trusted_projects`).

## Use

The owner does not call Composer. When `backend` gets backend work and the tools are present, its prompt tells it to start from `hugr-composer_fastapi_meta_home` and compose from the catalog. Without the server it writes the code itself.

## Failures

A start failure shows with the other MCP failures (see the MCP errors leaf).
