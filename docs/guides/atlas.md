# Atlas

Orchestra's knowledge layer. It lives in the repository, in git, and is checked against the code it describes. No embeddings, no vector store. To see it in the app, read [The Atlas screen](atlas-screen.md).

| Part | What it does |
| --- | --- |
| Structural index | A BLAKE3 Merkle index gives every unit (file, module, package) a content hash. Retrieval by scope, dependency blast radius and trigger, so an agent gets the facts for the code it is about to touch. |
| Facts pinned to code | Short templated claims (advisory, predicate, relation, negation, transition, test-vacuity), pinned to the hash of the subtree they describe. Tiered by how strongly they bind; the top tier needs human ratification. |
| Drift | When code changes, each fact becomes FRESH, DRIFTED, STALE or BROKEN. Mechanical drift is re-grounded automatically. When a fact's meaning flips, `atlas reconcile` fails and blocks the merge until someone decides. |
| Controlled writes | Facts enter through two doors only: one checks shape, truth, authorization and ratification; one links facts to code. |
| Memory | Project rules (a short decaying set injected each turn), task memory, pull request memory and Maestro's logbook, append-only per seat. Seats read it through `atlas_memory_recall` and write it through `atlas_memory_emit`; Maestro reads the catalog and units through `atlas_context`. |
| Briefings | Per unit of code, a generated briefing skill with a receipt of the facts and file blobs it was built from. A CI guard checks them on pull requests; on every push to the base branch a worklist names stale ones; `atlas repair` refreshes them. |

Atlas also renders the merge queue's pull request bodies and record commits. About 44 CLI commands and 18 MCP tools; its specification has 706 requirements and 1,075 scenarios.

## The graph

Atlas 2's **Explore** workspace presents the structural catalogue as a map or list. Repository, directory and file objects retain canonical identities even when they have no facts. The map separates consumers, the current scope and dependencies; an arrow points toward what its origin depends on. Containment remains distinct from code dependency.

Click an object or press Enter or Space to read its purpose and source, relationships, facts and ownership. Map, List and search use the same activation. The reader sits beside the map when there is enough usable space and becomes the main reading area in a narrower workspace; returning restores the exploration position. Arrow keys move focus without changing the selected reading. The relationship inspector preserves the original links behind an aggregate, while the impact view follows known consumers with revision-specific witnesses and explicit coverage. Missing extraction remains visible.

See [Explore with Atlas 2](atlas-exploration.md) for navigation and [Atlas impact](atlas-impact.md) for blast radius and comparisons.

### Read agent memory

In **Memory**, choose an agent, then open **Project memory** or **Task memory**. Switching agents keeps that tab
and clears the previous task and checkpoint. Choosing a different agent, task or checkpoint also closes the
previous resume preparation. Choose **Preview this checkpoint** again to prepare the newly selected origin;
existing host receipts remain available in **Activity**, alongside the project delivery log.

Agent selection and the two memory views share one reading surface. In task memory, the task list sits beside
the selected record when space permits. The record shows the agent, task and selected checkpoint, followed by
**Stopped at** and the continuation actions. Attempts, failures and the lesson follow in their own groups.
**Project memory** groups project rules, proposals and pull request history separately.

Opening a task normally shows its latest stored checkpoint. Search by task ID to keep that behavior, or search
the loaded checkpoint content to find an earlier stopping point, lesson, attempt or failure. A content result
shows the matching text and opens that checkpoint; if several records in the task match, it uses the latest
matching record in the native fold order. The search uses only the selected agent's loaded records. An older
record without a unique event identity remains visible as a search result with its limitation, but cannot open
as another checkpoint. Expand **Checkpoint history** to select another record; the history closes after selection
so the selected content stays in view. Keyboard focus follows the selected task heading, and **Back** returns to
the task in the list, or to search if that task is no longer an available result, with the filter preserved. In a narrow window, the selected reader takes the list's
place until you go back.

An agent with no task checkpoints offers **View project memory** and the agent choices above. A search with no
matching tasks or checkpoints offers **Clear search**. Unavailable task memory is identified separately from an
empty collection; changing views does not create a checkpoint.

**Recorded origin** exposes the agent, task and native event identity, the Atlas read manifest, the memory read
digest, and the grounding reference separately. The memory collection path locates the agent's records; it does
not identify a file for that checkpoint, so it is not offered as a file-reading action. The manifest and digest
identify the loaded reading, not a Git revision or a receipt of delivery to a session.

In a narrow window, the agent summary keeps the selected agent visible. **Change** opens the other agent choices without changing the current project/task mode. Activity similarly keeps its active filter count visible while its filter controls are collapsed.

**Preview this checkpoint** and **Preview current memory** open a review; creating a session is a later explicit action. A checkpoint records where an agent stopped and does not confirm the result of later work. **Open Activity** is available from Memory. **View this task's records** opens Activity filtered to the selected agent and task; records from that task are related history, not proof that a particular checkpoint was delivered.

For a historical Rivet archive, checkpoint resume additionally requires the exact currently authorized private task-attempt handoff, a matching landed Board attempt and current recall permission. It reads only the selected prior session's verified archive, not another session with the same reference. Current-memory review is separate. See [Rivet's private task handoff](context.md#private-task-handoff-to-atlas) for the default-off host grant and limitations.

**Original language preserved** identifies recorded memory and evidence. Changing the interface language translates interface labels and messages, while the recorded text retains its original bytes. No language is inferred when the record does not supply one.

Where recorded text is available, the disclosure offers an optional translation. Choose a model and destination language, then explicitly request it. Atlas checks that the model can run through the selected Orchestra server and creates a separate temporary session; configured session-start actions still apply. Only the displayed source text is submitted to the text-generation endpoint, with no tool invocation or borrowed conversation history. The temporary session is archived after the attempt. Cancellation stops local waiting; a provider may still finish, but its late result is discarded.

The translation appears separately from the original with its model, destination language and source identity. Its SHA-256 describes the submitted text, not a native evidence digest. It does not replace a fact, memory, responsibility document or source record. Changing the source, project, model or language invalidates the prior result; errors remain visible and permit a fresh attempt. Provider output still requires review.

### Inspect facts and their authority

Fact details label **Authority**, **Authoring state**, **Source freshness** and **Proof** separately. Fact rows
keep the authority alongside compact freshness and proof labels. **Up to date** describes the source reading;
it does not imply **Proof recorded**. A missing or unrecognized authority tier remains **Authority not recorded**.
Candidates, superseded facts and records with stale sources keep their recorded state when opened from the map,
a query or an ownership briefing.

Following a related fact preserves the reading of the displayed fact. Facts already loaded from a saved
investigation can be inspected in that same reading. If the related fact is unavailable in the retained data,
Atlas shows its key and read identity instead of substituting a fact from the current projection. Navigating
browser Back and Forward preserves these identities; this does not retrieve additional historical data.

A direct fact link keeps the identity of its recorded reading. If that reading or fact is unavailable, Atlas
shows the requested fact key and reading identity; **Facts** opens the available collection. Closing a source
inspector on the fact page keeps the fact's reading identity.

Facts keeps search visible and groups state and authority controls under **Filter facts by state**. The closed summary shows both selected values. **About these facts** explains rules, guidance and the distinction between authority, freshness and proof. Technical codes and full identifiers remain available in the fact's details.

### Keep a preparation or inspect its outcome

Use **View next action** in a preparation header to move keyboard focus to its existing decision controls. It also brings a restored refusal into view beside the action. The action itself remains explicit.

**Destination and effect** repeats the project, exact target, receiving agent when supplied, and file counts beside the decision. File links open their existing review and return focus there. A known rejected request shows **Request refused**, its essential reason and **Try again after review**. An uncertain result retains **Check and continue operation**, which uses the same operation identity.

**Close** hides a preparation and preserves it for reopening, including during operation recovery without a
catalog. **Discard preview**, when available, removes its preparation binding and returns keyboard focus to
the opening control in the workspace. It does not undo an already recorded delivery or remove other receipts.
The next **Prepare context** uses the current context target and reading, without inheriting a discarded
checkpoint or publication type.

The workspace names the object of a retained preview and the next context target separately. An explicitly
chosen target survives scope navigation. Reading another object does not retarget an existing preview.
Use the preparation panel's named discard-and-prepare action to replace a retained preview with a preparation
for the next target; receiving-agent selection and execution remain explicit.

In **Activity**, each record groups its identity and time, result and reason, relevant scope/session/paths,
available actions and expandable receipt or origin. Native delivery entries label recorded work, decisions,
trade-offs, risks and open items when those fields were supplied. Separate streams retain their own order.

Active category, agent, task and session filters remain visible when the controls are closed. A filtered empty result says that no operation matches those filters and offers **Clear filters**. Clearing returns focus to the filter control and restores the available records. **Context reads** and **Held agent calls** describe agent activity; held calls are separate from facts kept during knowledge review.

**Open recorded operation** loads the original request and its recorded result. **Check and continue operation**, in the
preparation panel, resends the original request with the same operation identity: it returns the recorded result
or attempts the pending work after checking its sources again. Reading a record and reconciling it are separate
actions. See [The Atlas screen](atlas-screen.md#prepare-context-and-resume-work) for the review sequence and
[Read ownership](atlas-ownership.md) for local files.

In **Activity**, **Refresh reading** updates both the delivery log and the host operation receipts. The delivery
log remains in Activity. The previous reading stays visible while refreshing, with loading feedback and the
refresh action disabled until both reads finish. A closed operation reference does not open recovery over the Library; explicitly
opening a recorded operation can still recover its receipt when the current project catalogue is unavailable.

### Indexing TypeScript repositories

Atlas runs its pinned TypeScript indexer with a private Node runtime managed by Orchestra. Orchestra downloads and verifies that runtime on first use, then reuses the cached installation; you do not need to install Node separately. Indexing reports if the host is unsupported or the runtime cannot be prepared. The indexer follows the repository's configuration and has ten minutes to finish once started.

On a native Windows ARM64 installation, Atlas acquires the ARM64 build of Node. This runtime requires Windows 10 or later.

For TypeScript indexing, Atlas sets V8's old-space heap budget to 75% of the memory capacity or limit detected by Node at startup. This percentage is not based on currently free RAM, does not guarantee a reserve for other processes and does not cap resident memory (RSS). Python indexing uses Orchestra's bundled Bun.

## Versioned by git

No server and no database of its own. What Atlas knows is stored in append-only logs and immutable decision receipts under `.atlas/`, versioned, branched, reviewed and merged like the code, and present in every clone.

```text
.atlas/
  policy.json                      who may write what (reviewed like code)
  project/                         orientation, review decisions, board
  project/memory-decisions/        one joint receipt per decided memory proposal
  members/<seat>/memory/           project rules, logbook, task and PR memory
  members/<seat>/knowledge/        facts, sharded by hash
  members/<seat>/context/          continuity archive events per session
  cards/<CARD>/                    the card and one log per attempt
  blobs/<h[0:2]>/<h>               content-addressed bodies, written once
```

| Property | How |
| --- | --- |
| Only durable records travel | The working store (`cas/`, `projection*.json`, `staging*.json`) and the code index are local caches ignored by git. Atlas refuses to serve a store that arrived by commit, because a commit skips every write door. |
| A fresh clone rebuilds itself | On start, Atlas replays the committed logs into a new local projection. A fact sealed as proven is re-proven against this checkout's code index (as `atlas verify-store` does): applied if it holds under the local policy; otherwise held as a candidate for ratification. Replay is idempotent and preserves a successor committed while replay was preparing. |
| Nothing is overwritten | Append records are keyed by their content hash and decision receipts are created once per proposal. State folds the validated records; superseded memory is archived, not deleted, and forgetting hides it from the active view only. |
| Append logs merge by union | `.gitattributes` sets `merge=union` on append-only `.atlas/**/*.jsonl` and the fold dedupes. Joint Memory decision receipts override that driver: divergent decisions on the same proposal conflict and require resolution. GitHub's server-side merge ignores custom merge drivers, which is why the merge queue merges locally and fast-forwards. |
| Public repositories keep hashes only | Card messages, decisions and continuity chunks keep only their hashes. Visibility is read from the GitHub remote, never configured; any doubt counts as public. |
| Old layouts move forward | `atlas migrate-layout` converts the earlier single-file layout. |

Atlas validates a local cached object before reusing it. A truncated or corrupt entry can be repaired from matching
content on the next write or replay; valid entries are kept. A write that cannot publish and read back the complete
object is refused before its projection advances. During replay, unavailable content is counted as missing and cannot
become knowledge or a candidate until it can be restored. The existing scope and reproof checks still apply.

Knowledge writes retain a pending export with the local commit. Atlas publishes the complete portable blob
before its log event and resumes unfinished exports on the next start. If a disk or permission failure interrupts
export, the error says the knowledge is **committed locally** and export is pending. After fixing that failure,
start Atlas again: recovery keeps the original writer, event and provenance. The working projection must remain
available until recovery completes. `atlas migrate-layout` can also repair an invalid portable blob from the
local CAS while preserving the event already in the log.

A new decision on a memory proposal publishes one immutable receipt at
`.atlas/project/memory-decisions/<proposal-id>.jsonl`. An indexed receipt makes the decision and its scanned Memory
record effective together; a discarded receipt closes only the proposal. Both readers check the same receipt against
the original review proposal. Invalid, conflicting or unreadable data is reported as partial or unavailable, and a
decision is refused while its review state is unknown. Retrying the same intent returns its original decision and
Memory reference, including after restart. The raw review append log alone does not contain every new decision.
Legacy logs remain readable; an old Memory entry without a joint receipt is neither deleted nor retroactively certified.

Create-only publication chooses one same-proposal winner between local processes. It does not serialize the existing
per-owner cap across different proposals, coordinate old binaries, or promise atomicity over NFS or power loss.

## What each task cost

Every attempt at a card is metered, and the record lands in git next to the code it produced. When the merge queue lands a bundle it commits `chore(queue): record <label>`, and merge commits on the base branch carry `WP:` and `Attempt:` trailers pointing to the record. `git log` alone answers "who built this, with which model, and what did it cost?", from any clone, months later.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/readme/atlas-ledger-dark.png">
  <img src="../images/readme/atlas-ledger-light.png" alt="The Atlas ledger: the record commit chore(queue): record label, the .atlas layout with cards/CARD/card.jsonl and one attempts/a-n.jsonl file per attempt, and the fields of one metered attempt: seat, session, engine and model, tokens in and out with cache, tool calls, wall time, reworks, gates and verdict, cost in micro-dollars and the transcript hash.">
</picture>

Each card has `.atlas/cards/<CARD>/` with its history in `card.jsonl` and one file per attempt in `attempts/a<n>.jsonl`.

| Field | Content |
| --- | --- |
| Seat and session | Seat by role id |
| Engine and model | What ran it |
| Tokens | In and out, cache reads and writes |
| Work | Tool calls, wall time, times sent back |
| Result | Gates passed or failed, verdict |
| Cost | Model spend in micro-dollars (`costMicroUsd`) |
| Transcript | Hash of the full transcript |

- An engine that reports no usage shows "not metered", never zero.
- Budgets warn at 80%, ask at 90% and pause at 100%.
- A card costing three times the median of the other cards in its epic or more is flagged, once the epic has at least two other cards.
- In a public repository the spend is dropped before the line is written; the board's Money panel shows it from the local database.

*Example:* the double-charge card shows two attempts: the first sent back once by cold review for a missing control, the second green, each with seat, model, time and cost, so the price of rework is visible instead of folded into a monthly bill.
