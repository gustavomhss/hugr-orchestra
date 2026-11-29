# Permissions

Agents ask before they run a command or read, write or fetch something outside what they may already do. The request appears as a dock above the composer.

## Reading a request

The dock shows:

- **Asked by**: the agent that wants to act. A subagent's request names the subagent.
- **The tool**: what kind of action it is (Bash, Read, Edit and so on) and a short description.
- **Requested**: the exact command, path or URL. Read this before you answer. It is what will run.

## Your answer

- **Deny** refuses this request and every other request still waiting in the same session. The agent may try another route.
- **Allow once** lets this one request run. The next one asks again.
- **Always allow in this project** lets matching requests run without asking again in this project. The dock says which of these it will save:
  - "every Read request" means every request of that tool in this project.
  - "only this Bash request" means that exact command or path. A star in the command stays a star in the command. Similar requests still ask.
  - "requests matching this pattern" means a pattern such as a directory. Other paths still ask.
- **Stop** ends the whole run, not just this request. Every open permission and question of the session is rejected. See [Permission and question requests](session-requests.md).

Permissions are saved per project. Allowing something always in one project does not allow it in another.

## Auto-accept in one session

The composer's **Ask** button switches the session to **Auto-accept**. While it reads Auto-accept, every request in this session is allowed once without a dock, including any request already waiting. Other sessions still ask, and nothing is saved as a rule. Click it again to be asked again. The same switch is in Settings, General, and on the keyboard as `Mod+Shift+A`.

## Saved permissions

Settings, Permissions, lists every "Allow always" rule saved for the current project under **Saved permissions**. Each row shows the tool and the saved command, path or pattern.

If saved permissions could not load, click **Retry** to load the list again.

Click **Remove** to delete a rule. The next matching request asks again. Removing a rule does not stop a run that is already in progress.

The per-tool settings above the list are different. They set the defaults for every agent and repository, and a project's config or an agent's own rules can override them.

## Session rules and pending approvals

Orchestra applies the agent's rules followed by the Session's rules, keeping the last matching rule. A saved project approval cannot override a deny in those effective rules. If the selected agent is unavailable, execution stays denied.

Allow once and Always allow recheck the effective rules before releasing a pending request. A new deny rejects that request and saves no approval; removing its Session also declines it. An explicit request for your intent still needs a live answer even when ordinary rules allow the action. These checks do not cancel an action that was already authorized and started.

## MCP tool permissions

MCP tools use reserved identifiers beginning with `mcp_`. The identifier binds the tool to its server configuration and origin. Changing the server endpoint, configured credentials or defining configuration file requires a new approval. Refreshing OAuth tokens or reconnecting the same server does not change its identifier. Native tool permissions remain separate.

Exact permissions saved under older MCP names are not migrated or treated as aliases. The next request for the new MCP action asks again unless an existing wildcard rule permits it. Patterns retain their literal matching behavior: `*` covers every action, and `mcp_*` now covers the reserved MCP namespace. An older per-server pattern such as `example_*` does not automatically target the new identifiers. Review broad configured rules if you intended them for only one server.

Identifiers remain stable while Orchestra retains its private MCP identity key and the configuration authority stays the same. Losing that identity file creates new identifiers and requires new approvals; restoring it also requires the matching credential encryption key. See [MCP and CLI failures](mcp-and-cli-failures.md).
