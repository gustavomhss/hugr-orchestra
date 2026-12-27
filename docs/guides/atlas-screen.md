# The Atlas screen

Open **Atlas** in the Orchestra sidebar to understand the current project, follow its sources and prepare work with explicit context. **Overview** shows what needs attention and lets you choose a goal, ask a question or find a familiar screen's implementation.

For the knowledge model, facts and drift, read [Atlas](atlas.md). This guide describes the current interface.

## Choose a starting point

On **Overview**, type an area, file path or recorded purpose to see matches on the board. Select a match to focus it, press Escape to clear the search, or submit to search in Explore. Dashed lines show which groups belong to the project. The arrows on the project card page through groups when there are more than eight.

Inside a group, the left column shows who uses it; the right shows its dependencies. When there are no recorded connections, dashed lines let you browse by location instead. In packages without declared territories, Atlas groups nested files under their feature folder in `chapters`, `features` or `domains`. Search for a feature name to open the group directly. These groupings describe location, not ownership. Select a file to focus its direct relationships or open its details in Explore. Use the path above the map to return to a folder, group or project.

If either column has more than four neighbors, use **Filter connections** to search both columns across pages by name or path. Clear the field to show all neighbors again. A selected connection stays open while it matches the filter.

When a feature spans multiple folders, open a folder to narrow the map. **Top-level files** contains only the files directly inside that feature. To skip the folder step, search across the feature in the side panel. The path at the top lets you go back to the folder or the entire feature.

Select a connection to see its source and destination pairs. Open either file in **Explore**, then use **Back** to return to the same connection. **Center on map** moves the selected neighbor to the center. Close the connection to return to the previous list. Groups use declared territories when available, then catalogue units or top-level directories. Only recorded file-to-file dependencies are shown; partial coverage can leave connections out.

The main navigation contains **Overview**, **Explore**, **Facts**, **Memory** and **Responsibilities**. In **Explore**, switch between **Code map**, **Knowledge**, **Screens**, **Flows**, **Changes** and **Proposals**. Open **Tools** for **Review**, **Queries**, **Activity** and **Operations**.

| Destination    | Use it to                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| **Explore → Knowledge** | Read approved Genesis documents, observations and the source excerpts supporting them in the Library. |
| **Explore → Code map** | Inspect code objects and relationships in a map or list. |
| **Facts**      | Search recorded knowledge and inspect its authority, proof, source and history.                               |
| **Responsibilities** | Read the responsibility and briefing for a scope, inspect policy, and prepare local ownership files.          |
| **Queries**    | Run a supported reading or verification, inspect its result, and save an investigation.                       |
| **Review**     | Review candidates, changed facts, held items and proposed governing knowledge.                                |
| **Memory**     | Read an agent's project and task memory and select a checkpoint for a new session.                            |
| **Activity**   | Follow recorded events and recover a context or publication operation from its receipt.                       |
| **Operations** | Check Atlas health, maintain the index and knowledge, and run discovery.                                      |

The context bar identifies the project, source revision and **context target**. Expand the target to see its complete path and, when different, the object currently being inspected. Opening another object does not change that target. Use the object's explicit target action when you want to prepare work for that part of the project. A retained preview continues to identify the object and reading used when it was prepared.

In a narrow window, the navigation shows the current section. Open that control to choose a destination; Escape closes it and returns focus to the section control. The breadcrumb names the section and scope. The complete scope path remains in the context details, separately from the preparation target.

## Read the Library

Choose **Explore → Knowledge**, or press **/** and select **Library**. When the project map is unavailable, use the **Library** button or press **g** then **k**. The Library checks its own sources independently of the map.

On Desktop, Home can start reading the selected trusted project's approved Library in the background. The built-in server keeps one successful reading in the window for up to a minute. Opening the Library can reuse that work while the project stays selected. **Refresh** requests a new verification. The Library can open before Atlas loads Facts, the code graph or the review queue.

Choose a document, observation or source excerpt. An observation shows the document it belongs to beside its text; its kind and source path supply additional context. Excerpts belong to the source record as a whole; the original record does not assign them to individual observations. Use subjects, tabs and search to narrow the available collection, then return from the reader to continue browsing.

If a search or subject returns no results, **Clear filter** restores the available collection and returns keyboard focus to search. It clears the search text, subject and result page while keeping the selected Documents or Observations tab and the investigation's scope and context target.

**Find where to start** returns to Overview. This invitation also appears when no approved corpus is configured.

## Find code and read the graph

The overview search states what it searches. **Search the library** matches text in available documents, observations and source paths. When Library knowledge is unavailable, **Search code** matches code names, paths and recorded purposes across the catalogue. These searches match recorded text. To express a natural-language request for a proposed reading, use the separate **Ask a question** action.

Within **Code map**, search is scoped to the current location. Breadcrumbs let you move outward before searching more broadly. Purpose text comes from recorded knowledge; Atlas does not invent a description for a file that lacks one.

The **System map** presents canonical repository, directory and file objects. A file can appear with no facts. Objects with the same filename retain their full paths and separate identities.

The map separates **Consumers**, the contents of the current scope, and **Dependencies**. An arrow points from a consumer toward what it depends on. Containment and code dependency are different relationships. Select a node to open its details, facts, sources and relationships; enter a directory to examine its contents.

Switch to **List** for a linear reading of the same objects. The detail controls change how much a card shows. Pagination, grouping and scrolling affect the presentation; they do not shrink the analytical result. **Relationships** remains available when an arrow or endpoint is outside the visible map.

Read counts with their labels. The Overview review, changed fact and candidate totals open project-wide lists while preserving the context target. A card's fact count concerns non-retired facts; the inspector's **Facts and candidates** can also include candidates and retired records attached to the object or its descendants. Relationship totals include containment and dependencies, while the side counts concern consumer and dependency objects.

Selection, scope, impact origin and context target have separate roles. Inspecting a consumer does not silently make it the origin of your impact analysis or the recipient of prepared work. Browser back and forward preserve the investigation's URL state. See [Explore with Atlas 2](atlas-exploration.md) for the map, relationship inspector and keyboard controls.

### Index repository files without installing project dependencies

For a file-level map, create a local `.atlas/file-index.json` after Atlas setup, then choose **Index**.

```json
{ "schema": "orchestra-file-index/v1", "contexts": [] }
```

The indexer reads tracked files from the working tree and records their SHA-256 digests. It extracts literal JavaScript and TypeScript module links, local TypeScript and JavaScript project references, CSS imports and tracked symlink destinations. Other files, including binary assets, get content identities. An existing index from another tool is protected. Back it up and supply its exact digest in `replaceSha256` only if you intend to replace it. Remove the setting file to return to the language-specific indexers.

For each generated `index.scip`, the private `.atlas/file-index-<index SHA-256>.json` report lists paths, byte ranges, targets and supporting evidence. External package identities come from runtime modules, locked packages or pinned dependencies. A package binding does not guarantee that every subpath is exported at runtime. Missing destinations stay visible. Computed imports, untracked files and language-level definitions require separate investigation. File coverage alone cannot certify semantic coverage or freshness.

Use `additional` for an explicit list of repository-relative local source paths. Each optional `contexts` entry records a source path in `source`, its `sha256`, the exact import `specifier`, its `target` and the reason in `evidence`. A copied script can have a different execution directory from its storage directory. For a reference to an external Git source, use a `git:<revision>:<path>` target and an `externalSha256` matching the source bytes in `.atlas/file-index-evidence/<digest>`. These entries document the operator's resolution context. They leave application imports untouched. Review them whenever the source changes.

## Inspect blast radius and changes

Select an object and choose **Impact**. The impact view follows known consumers and explains why each object is included. Open an inclusion to inspect its witness path and source reading.

Read coverage alongside the result. The map scope's coverage disclosure shows its keyboard focus inside the rounded surface; expand it with Enter or Space. A completed traversal means that Atlas followed the known relationships; missing extraction or unresolved references can still leave the result partial. Hiding an intermediate node in the view does not remove it from a witness path.

Use **Explore → Changes** to compare a base and destination revision. Inspect changed and removed objects, relation changes, affected knowledge and the code diff. Each explanation belongs to one side of the comparison. A path assembled from an edge in the base and a different edge in the destination is not an observed dependency path.

An explicit association with a plan or work package adds its declared intent to the comparison. That association does not establish that the implementation satisfies the plan. See [Atlas impact](atlas-impact.md) for coverage and revision-specific evidence.

## Read responsibilities and prepare local files

Open **Responsibilities** for the current scope, or use an object's **Read responsibilities** action. Check the object's type and name; **Full scope path and settings** contains the full path and territory controls. The purpose and **Prepare local files** action lead into the main document. **About local files** contains the longer preparation explanation. Responsibility, access and relations supply supporting context beside it, or below it in a narrow window.

Responsibility and access policy have different jobs. A responsibility declaration identifies who maintains a territory. The policy governs whether a particular action is permitted. Neither the displayed owner nor an ownership skill grants permission by itself.

Expand source and coverage details when the briefing cannot establish its revision or coverage. An unknown reading is shown as unknown even if another part of the workspace has a code revision.

To update ownership files, choose **Prepare local files**, check the panel's target and prepare its preview. Each file states whether it will be created or replaced. Expand the file to read its proposed content; expand **File hashes** for the before/after identities. The complete generated ownership content and source identities have separate disclosures.

**Write reviewed files** materializes those files locally, verifies them through the native Own reader and produces a receipt. Concurrent edits or a changed source can block the write. Creating a Git commit, publishing a branch, opening a pull request and delivering context to an agent remain separate actions. See [Read ownership](atlas-ownership.md) for the outcomes and their evidence.

## Ask a question or run a structured query

In **Queries**, choose an operation and review its scope before running it. Supported readings find facts, follow dependents, assemble a briefing or request a native verification.

**Ask a question** can turn a natural-language request into a proposed reading when a suitable provider is available. Review the proposal and choose **Use this reading** before execution. Interpreting the question does not run a query or verify the claim. Structured controls remain available when interpretation is unavailable.

Native verification requires a directory or file scope and the identifiers and quantifiers needed by the chosen verification kind. Repository-root verification is not supported by the qualified verifier. Results distinguish proven, refuted and abstained verdicts; an operation error is a separate outcome.

Each answer retains its normalized operation, source reading, coverage and references. Follow a fact or source from the answer to inspect the evidence. Cancelling an in-progress reading preserves the preceding result.

### Save and continue an investigation

Choose **Save investigation** to keep the result, operation and references together. **Saved investigations** reopens that historical reading without recomputing it.

Changing its title changes the collection label, not the recorded result. If another update changed the collection, review the current label before retrying. Running a saved query again creates a separate execution linked to the earlier one; the original remains available.

**Export JSON** preserves the recorded payload and lineage. A saved result can also become an explanatory path with steps connected to its objects and sources.

## Understand where facts fit

**Facts** lists recorded statements anchored to code. The object inspector and query results provide contextual entries into the same recorded knowledge; **Library** presents the approved Genesis documents and their observations.

Candidate, held, drifted and retired records use compact status badges; ordinary authority labels remain quiet. The status text, not the color, identifies the recorded state. A scope with no returned facts is shown as an empty collection. A search or filter with no matches offers **Clear filter**, which restores the available facts and returns focus to search. Clearing filters keeps the investigation's scope and context target.

A fact has its own identity and statement. Its confidence summary labels **Authority**, **Authoring state**, **Source freshness** and **Proof** separately. Known authoring codes have descriptive labels, such as **Descriptive statement** for `ADVISORY`; the original code remains visible. Unknown codes remain explicitly unrecognized. A fact can have up-to-date sources and no recorded proof. Read the labels together; a tier, a candidate state or a fresh source alone does not establish a proven claim. The detail view keeps sources, supporting evidence, history and related facts available below the statement.

Having a fact attached to a file does not make that fact a code dependency, and having no recorded facts does not make the file absent from the catalogue.

A source reference retains the reading from which it came. Opening the current file is a separate action; the current bytes do not replace the historical reference. If the source cannot be read, the interface reports that limitation.

Authored changes, classification, links, retirement and governing decisions use the existing native action ports. Their availability depends on the current store, policy and the action's requirements.

## Review and curate knowledge

**Review** collects pending decisions. Inspect the statement, source and evidence before accepting candidates or deciding on proposed governing knowledge.

A batch preview fixes the items being submitted. Its result reports accepted and refused items separately; refused candidates remain available for review. A partial success is not presented as success for every item.

A governing-decision dialog retains the statement you opened and the reason you entered. If a refresh changes the observed proposal or fact, the dialog blocks submission until you reopen it against the new observation. Submitting a workspace decision also includes the reviewed fact's content identity; the native writer refuses a mismatched current fact before emitting or recording a decision. The native decision still enforces its own authority requirements.

Edited forms ask before discarding changes. A submitted operation stays protected while its outcome is pending, and closing a contextual panel returns focus to its originating control when that control is still present.

Native Atlas forms provide a **Close** action in the header. Close, Cancel and Escape respect the same draft and pending-operation protections. The discard question is brought into view, and **Keep editing** returns to the control you were using. Long forms scroll within the dialog while keeping their title and actions available; in a very short viewport the complete dialog scrolls. Fields and context details stack in narrow windows. Closing with **Done** also returns focus to the control that opened the dialog.

## Start from a screen, a path or a proposal

**Explore → Screens** connects recognizable Orchestra screens to code objects. Associations identify whether their source was extracted or declared, and show gaps where the available extractor cannot establish a mapping. Shared components retain one canonical code identity.

From Responsibilities, **Code of this section** opens the corresponding section in **By screen**. It follows the chapter's literal import, observed component imports and JSX, and the separate document-data adapter call in the selected project's current files. Expand the chain for paths and observed line numbers; expand each captured source for its complete text and SHA-256. An unavailable or ambiguous link is reported as a gap. Registry counts cover the supported chapter registry, not every nested screen or backend call.

**Explore → Flows** explains one sequence at a time. The built-in Orchestra guides follow a fact into context, code into review, ownership into publication, and a checkpoint into a session. They are available when their real source objects exist in the current catalogue. Pause at a step, inspect its implementation, and return to continue.

An explanatory path describes how the implementation fits together. An observed execution needs a corresponding native receipt. Saving a path does not turn a declaration into execution evidence.

**Proposals** keeps intended behavior, assumptions, criteria and implementation references together. A suggested correspondence becomes accepted through an explicit review with an actor, reason, checked criteria and sources. Save the reviewed proposal as a new document; a prior saved version keeps its original content.

## Read Memory and choose a continuation

Choose an agent, then **Project memory** or **Task memory**. Project memory separates rules, proposals and pull request history. The record count covers the entries selected for the preview. One record can contain several numbered instructions. The recorded scope appears below each entry, including the literal `*` when shown. The preview does not confirm delivery to a session.

Task memory pairs a searchable list with the selected checkpoint's reader when space permits. In a narrow window, opening a task gives the reader the available width; **Back** restores the filtered list and focuses its task, or the search field if that task is no longer an available result.

Read the selected agent, task, checkpoint and **Stopped at** first. The continuation actions sit beside this historical summary. Attempted work, failures and the lesson follow. Expand **Checkpoint history** to change the selected record and **Recorded origin** to inspect its exact identity. Search can open a matching older checkpoint; it does not always select the task's latest record.

An empty task collection offers project memory and another agent as next steps. A filtered collection with no matches offers **Clear search**. An unavailable reading has its own explanation. None of these states means that opening the view will create memory.

Agent and task controls show a brief pressed state; the selected record keeps its distinct surface. Keyboard focus stays visible inside full-width task rows.

In a narrow Memory view, the selected agent stays visible beside the project/task choice. Use **Change** to open the other agents, then select one; the controls close and focus returns to the selected-agent summary.

## Prepare context and resume work

**Prepare context** begins with the explicit context target. The button describes its purpose as a preview for a new session, including in a narrow window. The panel leads with its state and target, including the complete path or task identity. Choose the receiving agent and prepare a preview. Review the prepared content, relevant reading limits and execution options before acting; the full prompt and **Sources and identity** remain available in their disclosures. **Reading limits** describes the preview's source reading; expand it for the original source details. The operation result is reported separately. A changed current reading does not silently rewrite an open preview; preparing from the new reading is explicit.

Choose whether to create a session ready for later work or request that the selected model start after delivery. The receipt identifies the operation, session and admitted context. A request to start is not a claim that the model completed its work.

In **Memory**, select the exact checkpoint and choose **Preview this checkpoint** to review its recorded origin. **Preview current memory** is a separate choice. If the selected checkpoint's origin is missing or ambiguous, Atlas cannot present current memory as though it were the original context. The selected checkpoint retains its recorded fold, attempt and archived context; later memory is excluded. Both choices apply the receiving agent's current rules and permissions. Creating a session remains a separate action after the preview.

**View next action** moves to the existing preparation or execution controls and places keyboard focus on that group. Review any nearby refusal or limitation before using the action.

**Close** hides the panel and retains the preparation for **Reopen preview**. **Discard preview**, when offered, removes the preparation binding; it does not undo a recorded delivery or local write. After confirmation, the note beside the control states that written files remain or that the created session is neither deleted nor stopped. In a narrow window, the open preparation takes the main content area until you close it. The underlying reading and the retained draft remain available.

## Read Activity and recover an operation

Open **Tools → Activity** and use its category, agent, task or session controls to select the relevant records. Each record groups its identity and time, result and reason, contextual scope/session/paths, actions, and expandable receipt or origin. Native delivery entries name their recorded work, decisions, trade-offs, risks and open items. Streams keep their native ordering; the page does not establish one global chronology across independent sources.

**Open recorded operation** loads the original request and its recorded result into the panel. Opening the record does not execute it. **Activity** can restore its persisted preparation and receipt even when the current catalogue has changed or is unavailable.

In a narrow Activity view, **Filters** shows the number of active agent, task and session filters. Opening or closing it preserves the filters and results.

If an operation's result is uncertain, **Check and continue operation** in the panel resends the original request with the same operation identity. It returns the recorded result or attempts the pending work after checking its sources again. This explicit action retains the original target, files and intent; it does not create a replacement operation from the current selection.

Reopening an uncertain operation reads its complete host record again, including its original preparation and intent. A newer outcome in Activity does not replace that record by itself. If the record cannot be read or validated, the retained preview stays available with an error and **Try again**. This retry only reads the same operation; reconciliation remains a separate explicit action. A confirmed delivery or local file write stays confirmed if an older lookup fails afterward.

## Health, discovery and unavailable data

**Operations** contains health and maintenance work, including index and merge checks, context-size inspection and discovery. Discovery exposes interview questions, candidate mining and producer configuration through the existing native mechanisms. Model-dependent actions require an available provider.

On the first visit to a Git project, **Code map** reads the local Git index, including staged paths. It shows tracked files and folders even before anyone sets up an Atlas store. Untracked files stay out of this map. Opening it does not install packages, change the checkout or send code to a provider. When no approved Genesis collection is configured, **Library** offers a link to the map with the tracked file count.

To create the project store and run the dependency indexer, choose **Operations → Set up Atlas**. If there are no tracked files or Atlas cannot open a local Git index, the setup action remains available directly. Setup reports installation and indexing separately. A project can have a working file map while dependency coverage is still partial. Facts, approved documents, memory and declared responsibilities come from each project's own sources and approvals.

The Desktop window can reuse a recent local reading for up to one minute when you return to Atlas. Use **Refresh** after an external change to request a new reading immediately. Changes made in Atlas trigger a new project reading.

A missing source, incomplete index or unreadable projection does not prove that no facts or dependencies exist. Expand **Reading and evidence** to understand the available sources before relying on an answer.

## Compatibility

Normal navigation enters Atlas 2. Existing links, including bookmarks selecting experience version 1, open the corresponding Atlas 2 destination while preserving their IDs, filters, scope and reading references. Browser back and forward navigation keeps those destinations. New saved workspace objects are additive; opening an older link neither deletes them nor repeats native decisions already recorded. The same shared forms continue to submit writes through the authoritative native ports.

See the [migration inventory](../specs/atlas-2/execution/MIGRATION.md) for the existing routes, actions and persistent formats.

## See also

- [Atlas](atlas.md): knowledge, authority, memory and native persistence.
- [Explore with Atlas 2](atlas-exploration.md): objects, relationships and map navigation.
- [Atlas impact](atlas-impact.md): blast radius, comparisons and coverage.
- [Read ownership](atlas-ownership.md): document sources and local file preparation.
- [Atlas discovery](atlas-genesis.md): the discovery mechanisms.
- [Context](context.md): how Atlas knowledge reaches a request.
