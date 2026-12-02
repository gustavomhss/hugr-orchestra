# Maestro governance

Open **Maestro** in the sidebar while a conversation is open in **Chat**. The workspace shows the plans, reviews, and approval results recorded in that conversation. Without an open conversation, the entry offers **Open Chat** and **Explore your agents**.

## Find the right record

| View                 | What you can inspect                                                                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Overview**         | The latest approval observation, the conversation name, and shortcuts to the other views. Open **Session details** for the session ID, project, directory, and server capability. |
| **Plan & context**   | Admission, plan revisions, Atlas catalog checks, and context records.                                                                                                             |
| **Reviews**          | Validation and review results. When the server retained structured findings, each finding shows its location, reported severity, status, and suggested check when available.      |
| **Approval history** | Recorded presentations, user decisions, and authorizations, with the most recent records first.                                                                                   |

Use the arrow keys, Home, or End while a view tab has focus. The views remain reachable on narrow screens, and the records scroll beneath the header.

## Inspect the source

Each record shows its observed state and reported result. **Record details** contains its identifiers, source message, original outcome, and available review digests. **Retained server output** opens the saved output; it does not rerun a tool. **Show in chat** or **Inspect the reason** opens the corresponding turn in the conversation.

If earlier messages are not loaded, use **Load earlier messages**. The view reports a failed read and lets you try again. A missing result in the loaded messages does not prove that no durable record exists.

## Understand the status

This workspace is read-only and historical. It reports server-written results found in the conversation; model prose and proposed tool arguments do not establish governance. A recorded approval does not establish that it is still valid. Open **Historical records** for the scope of the available data.

Approval remains a response to Maestro's presentation in Chat. Tool permissions and agent questions do not approve a plan. The governance workspace does not approve, decline, grant authorization, or change work.

Closing the workspace returns focus to its opener. Opening a source turn preserves the conversation and ordinary draft. Changing the owning conversation or server closes the old workspace so its records cannot be mistaken for the new one.
