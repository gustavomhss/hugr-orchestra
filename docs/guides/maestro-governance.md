# Maestro

Open **Maestro** in the sidebar while a conversation is open in **Chat**. Its workspace occupies the conversation area and keeps the application navigation available. The conversation title stays visible while you inspect work and recorded decisions. **Back to chat** returns to the same conversation and preserves its ordinary draft.

Without an open conversation, Maestro opens a conversation directory. Search reads real conversations from the selected project, or from the selected server when no project is selected. Selecting a conversation opens its Maestro workspace. **Start a conversation** opens an ordinary draft; when arriving from an existing draft, **Return to draft** preserves it and returns focus to the composer. **Configure agents** opens the Agents directory.

## Find the work or record

| View                 | What you can inspect                                                                                                                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Work**             | Delegated tasks and running commands from the conversation, with the same states and ordering as Tasks. Select a task to inspect its retained response, open its agent conversation, or return to the originating turn.                                          |
| **Plans & context**  | The latest plan record first, followed by admission, other plan revisions, Atlas catalog checks, and context records. Structured plans expose their goal, acceptance criteria, scope, constraints, assumptions, and risks when the server retained those fields. |
| **Reviews**          | Validation and review records. Structured findings show their location, reported severity, status, and suggested check when available.                                                                                                                           |
| **Decision history** | Presentations, stakeholder decisions, and authorizations, with the most recent records first. These are historical observations.                                                                                                                                 |

Select an item in the list to read it. On narrow screens, selecting an item opens its reader; **Back to list** returns to the same list and selection. Arrow keys, Home, and End switch the focused view tab; Tab moves through the selected view. The conversation header and view tabs remain available while the reader scrolls. Switching view tabs preserves each visited view’s selection, open record details, and reading position until you leave the workspace.

## Understand the state

**Work** uses the canonical Tasks projection: child activity, pending input, completed foreground calls, and loaded child outcomes. A background handoff returning does not prove that the child finished. If the loaded state cannot establish its outcome, the task remains **Status unknown**. A retained response is displayed as a **Recorded response**; it does not override that current task state. A shell command is **Running** only while the session is known to be active. A retained open call becomes **Interrupted** when the session is confirmed idle; before activity has been established, it shows **Status unknown**. Pending input remains visible as **Needs input**.

Plans, reviews, and decisions come from recorded server tool results. Proposed tool arguments and model prose do not establish those facts. A failed call is **Failed**, an interrupted call is **Interrupted**, and a completed call whose details cannot be decoded has **Details unavailable**. **On hold** is reserved for an explicit recorded hold. Text-only review results show **No review receipt** and their retained response, without a confirmed verdict. The marker is shared by independent reports and some review failures, so the UI does not infer a success or failure from their prose. A result with a mismatched source is marked **Unverified source**. The original completed output remains inspectable when it was retained.

A historical approval does not establish current authorization. Approval remains a response to Maestro’s presentation in Chat. Tool permissions and agent questions do not approve a plan. This workspace does not approve, decline, authorize, or change work.

## Inspect the source

**Record details** contains the selected record’s identifiers, source message, original outcome, and available review digests. Retained responses render as Markdown in the reader. Absolute HTTP and HTTPS links open externally. References without a usable destination in this recorded response, such as relative file paths and section anchors, appear as ordinary text with an explanatory note; their destination remains in the text’s tooltip and the retained server output. **Retained server output** opens the original saved text; it does not rerun a tool. **Show in chat** or **Inspect the reason** opens the corresponding turn. **Session details** contains the conversation ID, project, directory, server capability, and the scope of the available data.

If the first message read fails, the workspace shows the error and a **Retry** action. Retrying recovers this workspace and Chat together. If earlier messages are not loaded, use **Load earlier messages**. A failed read reports an error and lets you try again. An empty view only describes the loaded messages; it does not prove that no older or durable record exists.

Returning to Chat restores the conversation without remounting its composer. Opening a source turn preserves the conversation and ordinary draft. Changing the owning conversation or server disposes the old workspace so its records cannot be mistaken for the new one.
