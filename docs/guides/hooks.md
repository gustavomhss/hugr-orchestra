# Hooks

A hook is a rule that watches one thing an agent does and answers. It can block the action, ask you first, remind the agent, or run a check and record the result. A hook does not plan work. For a multi-step plan that Maestro follows, use [Workflows](workflows.md).

## Where they live

Open **Hooks** in the sidebar's Extensions group. The page has two tabs:

- **Hooks**: your library, with one row per hook.
- **Activity**: one row per action a hook took in this project, with filters by hook and result. Shell command and prompt text is not stored, so those rows say so.

A hook is installed for the project and its other checkouts. Its conditions decide which events it affects. Creating or installing a hook requires a git repository with its own project identity; folders outside one share the global project and cannot create new hooks.

Search the library by name or rule, and use the status filters to find active hooks, paused hooks, drafts or hooks needing attention. Counts describe the matching hooks in the current search. Your search and filter remain in place when you return from the editor. Installation status and the last recorded activity have separate columns; unavailable activity does not mean a hook is paused.

## Draft, publish, install

A hook has three states.

1. **Draft.** You edit it. Autosave keeps it.
2. **Published.** This version is ready to install. Publishing alone changes nothing for agents.
3. **Installed.** Agents in the project use it from now on.

In the list, **Publish and install** does both in one click. In the editor, publish first, then turn the install switch on. The switch is off until the hook is published. Publishing again does not change an installed copy until you update it, so the row shows an **Update** button when the installed copy is older.

Installed hooks are checked from top to bottom, and the first one that blocks a call ends it. **Order** sets that order.

## Your first hook

You can ask Maestro to draft a rule in chat, for example: “Draft a hook that reminds the agent to check the generator source before editing `src/generated/**`.” Maestro sends the proposal to `archie`, which saves a new inactive draft and returns its ID. Open it in **Hooks**, review the trigger, conditions and message, and use **Test** with both matching and non-matching examples. Publish and install it when the rule behaves as intended.

Drafting uses the same native graph compiler as the editor. It does not execute a check command, change an existing hook, publish or install anything. A saved draft confirms that its graph is valid; it does not confirm that its check passed or that the project is protected. If drafting fails, Maestro reports the reason instead of a saved ID.

To create a hook directly in the editor:

1. Open **Hooks** and choose **New hook**.
2. Pick **Protect generated files**. It refuses edits, overwrites and shell commands under `src/generated/**` and tells the agent how to regenerate.
3. Under **If**, change the path to a folder you want to protect. Under **Then**, open **Block** and edit the message the agent will read.
4. Choose **Test**. The dialog simulates the route of a sample event so you can see which conditions and actions it reaches. This does not execute the check commands or install the hook.
5. Choose **Publish and install**.
6. Ask an agent to edit a file in that folder. The attempt is refused, and **Activity** shows a row for it.

## Reading a hook

The editor shows a hook as one rule in **List**, top to bottom:

- **When**: the event the hook watches, such as Before edit file or Before shell command. Block and Ask need a Before event.
- **If**: the conditions. With none, the hook answers every time. Lines in one case must all match (**And**). **Or another case** adds a second case that is tried when the first does not match.
- **Then**: the actions, in order. Block and Require repair end the rule, so they always come last.

**Canvas** draws the same rule as nodes and wires. A hook drawn on the canvas with other branches does not read as one rule; the list then says so and sends you to the canvas.

Hooks open in the rule view initially and remember their last view separately from Workflows. Opening a card in Canvas shows its details in a side panel. Templates are folded below an existing library and expanded when there are no hooks yet.

## Templates

| Template                  | What it does                                                                                  |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| Protect generated files   | Blocks edits and shell commands under a generated path                                        |
| Ask before risky commands | Pauses push and recursive-delete commands until a human approves                              |
| Check at session stop     | Runs a check when an agent stops and records whether it passed. It cannot send the agent back |
| Remind on every edit      | Adds a short note to the result of each edit                                                  |

**Check at session stop** starts with `bun typecheck` as its check. Change it to your project's own command. A stop hook only records. To keep an agent from finishing while checks fail, use a workflow.

## Limits

- Install scope is the whole project. Conditions can limit matching events to a path, tool, command or event; they do not install a separate rule for one agent.
- Hooks cannot be imported yet. The workflow import refuses a hook file. Create hooks from the Hooks page or request a draft through Maestro.
- If the hooks file is damaged, the page offers **Back up and reset**.
