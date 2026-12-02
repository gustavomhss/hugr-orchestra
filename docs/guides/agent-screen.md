# The agent screen

**Agents** is the directory of agents registered in the open project. On a wide window, the searchable list and the
selected profile share one workspace. On a narrow window, open a row to read the profile and use **Agents** to return
to the same search. Each row is a link to `/orchestra/agents/<id>`; display names can change without changing that link.

The compact profile keeps one navigation bar with the project scope. Role and lifecycle ownership appear beside the
agent's identity, leaving the summary focused on model, execution engine, turn limit and instructions. Capabilities
remain direct destinations below that summary. A compact directory does not mark the desktop's default preview as
the currently open profile. Keyboard focus moves into the opened profile and returns to its directory row on Back;
profile shortcuts focus the destination tab.

Maestro appears first and its profile offers **Open Chat** for the main conversation. Other agents can be specialists,
agents with direct access, or agents that support both direct and delegated work. A direct agent such as the meeting
copilot has its own entry point. Direct access does not mean that an agent coordinates the team.

Use **All**, **Active**, or **Model issues**, together with search by name, description, stable ID or model name.
**Active** uses running sessions in the current project. **Model issues** identifies a configured provider that is not
connected, a model missing from the current choices, or a model that does not match the agent's execution engine.
These checks do not claim that a future session is ready to execute. Filters depending on data stay disabled until
that source answers. **Clear filters** restores the complete list; large directories remain paginated.

## Overview

The profile opens in a reading view: description, project configuration and links to capabilities. The configuration
summary shows the model, execution engine, access mode, turn limit, instruction source and whether Orchestra manages
the agent's lifecycle. An omitted model is inherited from the session. **Default turn limit** means no explicit agent
limit was returned; it does not mean unlimited execution. Session choices and workflow limits still apply.

**Inherited instructions** means this project agent file has no instruction override. Inheritance can include other
configuration; it does not necessarily mean the agent's original bundled prompt. Missing server facts remain explicit.

## Configuration

Open **Configuration** or **Edit settings** to edit supported project defaults: description, model, turn allowance and
avatar. The avatar library stays collapsed until **Choose an avatar** is opened. Advanced sections hold **System
instructions**, **Tool permissions** and removal where supported.

- **System instructions** shows the resolved instructions or project override. Clearing the field, or choosing
  **Use inherited instructions**, removes this file's override when saved. Other configured instructions still apply.
- **Tool permissions** lets configurable agents and Maestro edit project rules. Each configured MCP server has one
  rule covering its tools. A native specialist's role policy is applied after project configuration, so the screen
  shows the server's resolved permission rules as read-only instead. The last matching rule wins; session and workflow
  restrictions can narrow access further. A scalar rule replaced by a later matching rule is marked **overridden**.
  Selecting a new action places that rule after existing rules when saved; untouched rules keep their order.
  Rules containing `?` and overlapping MCP families are included in this check. For example, `docs_*` and
  `*_search` both apply to `docs_search`; choosing Deny for the docs server places its family rule last without
  removing the other rule. MCP servers that appear after configuration loads still show their saved permission.
- Native agents have a managed mode and cannot be removed here. Configurable agents retain their mode and removal
  controls. Older servers that do not report lifecycle ownership keep those controls read-only.

Edits share one draft and a save bar with **Discard** and **Save**, including when you switch tabs. Opening another
agent, changing chapter through the sidebar, changing project or server, going back or opening a conversation asks
you to keep the draft or discard it before leaving. The current project stays selected until that choice is resolved.
The create modal also protects unsaved values when closed with Cancel, Escape or the backdrop, and when navigating
away. A pending write keeps the modal open; a failed save leaves the draft available. Closing or reloading the window
warns about unsaved edits. Saving writes
`.orchestra/agent/<id>.md`. Existing sessions retain their model and permission choices; a project save does not
rewrite those choices. Load failures keep the editor read-only and expose retry when supported. A save conflict keeps
the draft so it can be recovered.

## Create, remove and restore

**Create agent** checks the destination before writing. An existing active definition cannot be overwritten by a stale
directory list. A new definition is created only while the destination is still absent. Simultaneous creations,
edits or restores are serialized before checking the revision, including when two server instances open the same
physical project through different paths. A stale contender receives a conflict and keeps its draft.

Removing a configurable agent preserves its definition and disables it. Use **Restore** in the removal notice, or
open **Create agent** with the same name later. The latter shows **Restore <name>?** before any write. Confirming
restores the saved model, instructions, permissions and other profile settings; the newly entered form values are
discarded. **Use another name** returns to the new-agent form. A file revision conflict leaves the saved definition
untouched.

## Capabilities

**Capabilities** groups four views:

- **Tools**: the project's advertised tool catalog for this agent. Session permissions, workflow scope and execution
  engine can further restrict which tools a particular turn receives. An empty catalog is not a connection diagnosis.
  Search names or the complete description, then open a tool to read its full instructions. The count follows the
  current search. Tool identifiers are preserved; the catalog does not infer a vendor from opaque names.
- **Toolkit**: pinned command-line engines supplied by the agent's toolkit, with each engine's role, input, version and
  local installation state. An available manifest entry is not the same as an installed engine. Filter by the
  engine’s stated role, and inspect its license and upstream reference on each engine card.
- **Skill tree**: packaged roots and catalog entries are presented in separate groups. Expand a branch to follow
  its real parent/child relationships, or search names, descriptions and loading conditions. Matches retain their
  ancestors so a result stays in context; clearing search restores the normal expansion choices. Open an entry to
  read its complete description and, when supplied, its source path. **Opens when** explains a child node’s loading
  condition. The tab’s count is its top-level entries, not every nested node.
  If the project catalog fails, packaged skills remain visible alongside the error and **Retry** action.
- **Memory**: the agent's records in the project's Atlas, newest first, with a link to Atlas. The snapshot is requested
  only when this view is opened. Loading, unavailable sources and empty memory remain distinct.

Switching between capability tabs keeps the searches and disclosures already opened within that view. Unvisited
panels are not mounted, and Memory still requests its snapshot only when selected.

See [Agent avatars](agent-avatars.md) for pictures and [The agents](agents.md) for native roles.
