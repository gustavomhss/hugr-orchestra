# The agent screen

**Agents** is the directory of agents in the open project. Maestro leads the list, followed by the specialists.
Each card shows the agent's picture, role, description, model, and a written availability state. Tools, skills and
Atlas memory counts stay unknown until their sources answer. Only Maestro's card has **Open Chat**, because every
other agent works through Maestro.

Use **All agents**, **Working**, or **Needs attention** to focus the directory, and search by name, role description,
stable ID, or model name. The filters use the loaded sessions and provider catalog; an unavailable provider or model
appears under **Needs attention**. **Clear filters** returns to the complete directory. Large teams remain paginated.

Click a card to open that agent's screen. **Agents** at the top takes you back to the list.

## Tabs

- **Overview**: identity and execution settings, followed by avatar controls. Expand the avatar library when you
  want to choose a bundled picture. A project agent you made can be removed in its own section; Maestro cannot be
  removed or taken out of the lead mode.
- **System prompt**: what the agent is told before every task. Edit it in place. An empty prompt, or **Reset to
  built-in**, brings back the prompt the agent ships with.
- **Tools**: the tools the model sees in this project after permissions, and the permission rules you can change.
  Besides the built-in tools, each MCP server configured in the project gets one row that covers all its tools,
  saved as `<server>_*` in the agent's file. A native seat's own limits still apply over these rules.
- **Toolkit**: what the agent brings of its own, beyond the shared tools.
  - **Command-line engines** are the pinned tools the agent runs from its own toolkit, such as code generators,
    checks and indexers. Each row shows what the engine reads, its role, its pinned version and whether it is
    installed on this machine. An engine is fetched once per machine the first time the agent needs it.
  - An agent with no toolkit of its own says so.
- **Skill tree**: what the agent knows, as a tree. Each root its seat ships is a row you can open to the nodes below
  it, one level at a time, the same way the agent opens them while it works. A deeper node shows **Opens when**: the
  situation that makes the agent load it. Catalog skills from this project and your profile follow as plain rows.
- **Memory**: what the agent has recorded in the project's Atlas, newest first, with a link to open it in Atlas.

## Saving

Changes on Overview, System prompt and Tools are kept as a draft. A bar at the bottom shows **Unsaved changes** with
**Discard** and **Save**. Saving writes the agent's file under `.orchestra/agent/<id>.md`; the agent uses the new
settings from its next turn.

See [Agent avatars](agent-avatars.md) for pictures.
