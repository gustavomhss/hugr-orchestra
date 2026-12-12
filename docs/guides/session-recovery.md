# Reviewing an interrupted execution

When Orchestra cannot confirm the result of an interrupted execution, the session shows **Execution paused for review** above its history. It does not automatically repeat the interrupted tools.

Review the tool names and call IDs against the external system, files or logs you can inspect. A result already recorded by the runtime is displayed separately from a reviewer's observation. For each call without a confirmed result, select what you observed and enter the evidence. Select **Unknown** when you cannot verify the outcome, and describe the remaining uncertainty. The form does not supply an outcome or invent evidence for you.

Add a review note, then choose one of the two actions:

- **Stop here** saves the review without requesting continuation.
- **Summarize reviewed evidence** saves the review and requests a summary without tools. The interrupted calls are not replayed.

The last accepted review remains available in the session, including uncertainty that the reviewer could not resolve. A summary request is not itself evidence that the summary completed.

If loading the recovery status fails, use **Refresh status**. If submitting a review fails, the server may already have received it; refresh its status before deciding whether to submit again. Submissions are never retried automatically. Changing sessions, replacing the server connection or reconnecting invalidates pending reads and drafts so an old response cannot resolve a different interruption.

History recovery is independent. Its notice can remain visible while the session reloads messages after a connection gap, including the record of an accepted review.

## When the working directory changes

If a Session is busy, wait for the current operation to finish before moving it. When a move includes file changes, Orchestra checks that the source and destination still belong to the recorded project. The source keeps its changes.

If Orchestra reports that a Session’s recorded location is unavailable, check that the original project is still open at that path. Restore the expected checkout or choose a valid location in that project before resuming. A different project at the same path can require a new Session.

When you create a Git repository from an existing Session, Orchestra asks for confirmation. After setup, choose **New session** to work in the new project. Your original tab stays open so you can refer to its history.
