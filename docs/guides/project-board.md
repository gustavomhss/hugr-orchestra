# Project Board

**Project Board** in the sidebar is where Maestro keeps its projects. The subtitle reads "What Maestro is building, stage by stage. Only Maestro moves cards." You never drag a card. You answer Maestro's questions, add notes and context, pause work, hold a merge, and undo. For how Maestro plans and runs the work, read [Maestro](maestro.md).

With no projects, the screen says **No projects yet**: ask Maestro to plan a project and it shows up as soon as it has a board.

When Maestro creates a card, the Board returns its full reference, such as `APP-12`.
Maestro uses that same reference to read the card before assigning it and to tell the
teammate which card to work on. A project key and numeric issue number also work for reads.

## Experimental native Board

The native Board preview is scoped to the project selected in Orchestra. It remains an opt-in work in progress; the legacy Board described below is unchanged.

- **Overview** groups canonical work packages (WPs) by open owner decisions, other work in delivery, Entry, and official closure. Select a WP for its verified preview, or open its Workroom.
- **Backlog** shows captured intentions and work awaiting admission; Entry is outside work in progress.
- **Execution** shows five equal visual phases: Entry, Planning, Execution, Integration, and Done. Discovery and Plan Review are native states within Planning. WP-level Delivery Review is a native state within Execution; Task-level independent review is shown in the WP's verified Tasks without moving that WP. Integration is distinct from official closure.
- **Decisions** exposes actual recorded questions and decisions for this project. A missing analyzer or interrupted Task is not a request for owner approval. The preview does not add a new decision authority.
- **Insights** shows recorded metrics and periods, not dates that gate dispatch.

The native preview can additionally opt into explicit planning start through `ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_PLANNING=1`, with the native staging and reconciliation flags enabled. Prepare the captured intention with its exact model, then explicitly choose **Start planning**. Preparing alone makes no model request. Starting may incur the configured provider's charges; it only runs the captured admission and planning frames, stops for clarification or independent Plan Review, and does not approve a plan or dispatch a Task. A resource, dependency or authority hold refuses new transport; a lost reply is recovered from its exact recorded checkpoint. An unknown transport is not automatically retried. The flag remains off by default.

When a recorded admission requires clarification, the Workroom shows its missing information and offers **Record clarification** only for the current exact unstarted planning checkpoint. Recording the owner's clarification keeps the same WP and Maestro, preserves the old receipt and unstarted queued input as history, and makes no model request. Prepare the new planning round and explicitly start it separately. A new READY_TO_DRAFT admission is required before Archie can plan; another clarification leaves the WP held, and an unknown outcome must be refreshed rather than resent. This is not approval, Task execution, or a new owner decision authority.

The independent native plan review can be explicitly started from the verified Workroom checkpoint when `ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_PLAN_REVIEW=1` and the existing stage/reconciliation flags are enabled. This uses the actual independent reviewer and configured review policy, may incur model costs, records only verified native review results or host blockers, and does not start Tasks. A blocked analyzer remains a blocker, not approval or an owner decision. An uncertain review transport remains held, never automatically reissued. The review flag also remains off by default.

For an independently approved tasks-v3 plan with an acquired uncapped campaign, exact owner acceptance policy and officially closed prerequisites, a selected Task can expose **Prepare Task** (existing `ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PREPARE=1`): it creates or recovers the exact isolated worktree and Relay arm, admits the prompt to its queue, and does not wake the model. With Task reconciliation enabled, `ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK=1` offers an explicit **Start Task** using the exact queued Task revision. It runs only the qualified native local read/write/edit tool path in that worktree, may incur model costs, and stops at a recorded ungraded turn or retained uncertainty; it does not review, grade, accept, integrate or close the Task. A promoted input can recover an exact recorded outcome, never redispatch uncertain work. All new execution flags remain off by default.

After a recorded native Task turn, the Workroom can prepare its immutable candidate and independent reviewer through the existing review-preparation opt-in (no model wake). With review preparation/reconciliation enabled, `ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK_REVIEW=1` explicitly starts the already bound independent Lucy review of that exact Git candidate. It records only a verified receipt or an actual host blocker; it never qualifies a missing analyzer or resends an uncertain provider turn. `ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK_GRADE=1` additionally requires grade reconciliation and an actual recorded independent APPROVE. It runs the exact native deterministic Relay checks with the real configured permissions, required pinned sandbox and signed ledger. Missing permission, sandbox, package evidence or an uncertain transition remains HOLD. Only an existing complete signed grade with no failing controls enables the separate official Maestro acceptance checkpoint (existing Task acceptance flag). Registering acceptance is not manual approval; it uses the unchanged native immutable Git and proof gates. No integration or WP closure is implied.

For a current, independently evidenced Task delivery FIX_FIRST, enabling both native Task start and Task grade offers **Prepare correction**. This records the real negative Relay verification against the exact reviewed candidate and spends one attempt of the existing arm's retry budget; the same Task, granted scope, executor and isolated worktree are retained. Preparation queues the exact corrective prompt without waking a model; start that queued Task separately. The previous candidate and review stay immutable, and the corrected candidate needs a fresh independent Lucy review before positive grading and official acceptance. REJECT, missing review/sandbox/check evidence, exhausted retry budget, stale scope or an uncertain execution remain held. A refresh recovers the exact preparation or recorded attempt, not another grade or model dispatch.

With the existing WP integration preparation and assessment reconciliation flags enabled, `ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_WP_ASSESSMENT=1` exposes a separate native integration action after **all** reviewed Tasks in the supported linear chain are officially accepted. Preparation composes and verifies their immutable accepted chain and queues the exact General assessment without waking a model. Explicitly starting that assessment may incur configured model costs. A promoted input only recovers a retained outcome; an uncertain result is held without automatic redispatch. A General ready report covers declared controls only and is not closure. With the existing WP closure flag enabled, **Register verified closure** asks the existing Maestro gate to verify the immutable chain, signed named package evidence and active reviewed owner policy. It cannot override a blocked assessment, create evidence, or close without the native official receipt. All added starts remain off by default.

A WP has one canonical card. Its Workroom keeps the objective and current native state visible, with authorized checkpoint actions and verified Task states in the main reading area. Open a Task to see its current action and contract; an uncertain action offers Refresh without restarting work. Context, acceptance policy and recorded references are secondary; the same official closure receipt is available before the detailed plan contract. On compact screens these sections follow in reading order, with the WP reference and state sharing the navigation row. Tasks are part of the reading surface instead of separate nested cards, and the active checkpoint is the single emphasized surface. When all five visual phases fit, Execution uses the stage picker without a redundant index or inactive paging controls. On compact screens the selected column fills the available reading width; its heading supplies the macro phase, so only a distinct native subphase (such as Plan Review or Delivery Review) is repeated on its card. Each Task retains the five contract sections and its actual dependencies. Task acceptance does not mean the WP is Done. Only the recorded Maestro closure receipt qualifies the official Done count. The compact Kanban uses WP-level native state; it does not guess Task review or acceptance from the column. A legacy WP-level mandate notice applies only to WPs using that authority model, not to Task graphs.

## The projects list

The first screen lists your projects. Filter with **All**, **Running**, **Shipped** or **Archived**. Each project shows its health, "N of M shipped", its target date and a forecast. Health is one of **On track**, **At risk**, **Waiting on you** or **Paused**. **Archive** and **Unarchive** move a project in and out of the archived list; **Open** opens it.

When Maestro has questions for you, a **Needs you** chip with a count sits at the top. Choose it to open the inbox.

## One project

Choose **Board**, **Timeline** or **List** under **View**.

**Board** has a column per stage. A card moves left to right as Maestro works.

| Stage | Meaning |
| --- | --- |
| **Intake** | Issues mirrored from GitHub, waiting for you. |
| **Backlog** | Accepted, not planned yet. |
| **Ready** | Planned, listed "in this order". |
| **Building** | An agent is on it. |
| **Review** | "CI and checks". |
| **Queue** | Waiting in the merge queue. See [Merge queue](merge-queue.md). |
| **Shipped** | Done, grouped as **Today**, **Yesterday**, **This week** and **Earlier**. |
| **Cut** | Dropped from the plan. |

A card shows its seat, step progress ("Step 2 of 5"), an estimate, the CI result ("3 of 4 checks passed") and badges such as **Paused** or **Held before merge**. The strip above the columns shows the project's health, how many agents are on it and, if the project is paused, why.

**Timeline** draws each epic against the project's target date, with a forecast range (`P50` to `P85`) and a **Scope and progress** chart. It says "Maestro has not split this project into epics yet." until epics exist. An epic's own page has **Issues** and **Timeline** tabs and what it **Waits on**.

**List** shows issues in a table (**ID**, **Title**, **Seat**, **Progress**, **Size**, **Age**, **PR**). **Filter issues** with **All** or **Needs you**. **Group** by **Epic** or **Stage**.

## An issue

Open an issue for a peek. **Open full page** shows the same issue with more room. Both views have four tabs.

- **Overview** shows open questions, the description, steps, Git trail and attachments. Expand a question to see its choices and add an optional reply.
- **Conversation** shows comments and the composer. Open a long comment to read it in full.
- **Executions** shows recorded attempts, documents and available usage. An older attempt without a recorded closure is marked **Not recorded** on a Shipped or Cut issue. Events with unknown attribution stay visible separately. Shipped and Cut transitions record a receipt at the time of closure.
- **History** shows issue changes, movement requests, actual moves and their reasons.

**Properties** groups the issue type, stage age, dependency references and provenance. Expand **Branch** to read the full value. In a narrow window, Properties appears below the issue content. A question reply stays with its question as you switch between the issue and Needs you while the Board remains open.

### What you can do

- **New issue** creates an owner-authored proposal in Backlog.
- **Answer** a question in Overview or Needs you. An optional reply stays with its question while the Board remains open.
- **Add note** in Conversation. If a note looks like a key or token, the board offers **Store as secret**, because notes are plain text.
- **Add files** (up to 25 MB each, or drop them on the area) and **Add secret**. A secret has a **Label** and a **Value** and goes straight to the vault; only the label shows on the board (**Sealed**).
- Open **Actions** to pause or resume an issue or change its merge hold. A held card waits for you at the merge.
- **Pause project** / **Resume project**. While paused, Maestro starts nothing new.
- **Undo** a change you made. The board says **Undone**.

If a change fails, the board says "That did not save. Try again."

## The inbox

The **Needs you** chip opens **What waits on you**. Each open question shows who asked and when, what Maestro recommends ("Maestro recommends ..."), which issues are paused on it or blocked by it, and the cost of waiting. Filter with **Filter by project**. Maestro asks only when a choice changes the plan. When nothing is open the inbox says "You are caught up. Maestro has no open questions."

## Intake from GitHub

Issues on GitHub appear in **Intake**. With **Auto-accept off**, nothing joins the board until you **Accept** or **Decline** it. With **Auto-accept on**, new issues join the backlog. If GitHub is not signed in on the server, the board says "GitHub is not signed in on this server. Run gh auth login to mirror issues."

## Replay

**Since you looked** counts changes made since your last visit. **Replay** plays them back, with **Play**, **Pause** and **Replay speed**, and **Exit** returns to the live board.

## Money, decisions and settings

The strip also holds three tools:

- **Money**: a chip such as "12.40 of 50.00" opens spend by **Models** and **Infra**, and by model, seat, epic and card, with a **Forecast at finish**. At 80% of the budget it says "Over 80% of the budget"; at 100% Maestro pauses new work. Some costs are marked **Not metered**.
- **Decisions**: every answered question with what was recommended, what you chose and what came of it. You can **Overturn** a decision and choose a different option.
- **Settings**: **Project settings** with **Target date** and **Budget (USD)**.

## See also

- [Maestro](maestro.md): the conductor that keeps the board.
- [Merge queue](merge-queue.md): the Queue stage.
