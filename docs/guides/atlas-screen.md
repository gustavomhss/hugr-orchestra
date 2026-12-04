# The Atlas screen

Open **Atlas** in the Orchestra sidebar to understand the current project, follow its sources and prepare work with explicit context. Atlas 2 opens with a purpose search and four starting points: how the system fits together, who owns a part, what the evidence says, and what a change can affect.

For the knowledge model, facts and drift, read [Atlas](atlas.md). This guide describes the current interface.

## Choose a starting point

The Atlas name in the chapter navigation returns to its home page. The navigation groups investigation and operational work:

| Destination    | Use it to                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| **Explore**    | Inspect code objects and relationships; switch between the system map, screens, paths, changes and proposals. |
| **Facts**      | Search recorded knowledge and inspect its authority, proof, source and history.                               |
| **Ownership**  | Read the responsibility and briefing for a scope, inspect policy, and prepare local ownership files.          |
| **Queries**    | Run a supported reading or verification, inspect its result, and save an investigation.                       |
| **Review**     | Review candidates, changed facts, held items and proposed governing knowledge.                                |
| **Memory**     | Read an agent's project and task memory and select a checkpoint for a new session.                            |
| **Activity**   | Follow recorded events and recover a context or publication operation from its receipt.                       |
| **Operations** | Check Atlas health, maintain the index and knowledge, and run discovery.                                      |

The context bar identifies the project, current reading and **context target**. Opening another object does not change that target. Use the explicit target action when you want to prepare work for a different part of the project.

## Find code and read the graph

Use the home search to find names, paths and recorded purposes throughout the available catalogue. Within **Explore**, search is scoped to the current location. Breadcrumbs let you move outward before searching more broadly. Purpose text comes from recorded knowledge; Atlas does not invent a description for a file that lacks one.

The **System map** presents canonical repository, directory and file objects. A file can appear with no facts. Objects with the same filename retain their full paths and separate identities.

The map separates **Consumers**, the contents of the current scope, and **Dependencies**. An arrow points from a consumer toward what it depends on. Containment and code dependency are different relationships. Select a node to open its details, facts, sources and relationships; enter a directory to examine its contents.

Switch to **List** for a linear reading of the same objects. The detail controls change how much a card shows. Pagination, grouping and scrolling affect the presentation; they do not shrink the analytical result. **Relationships** remains available when an arrow or endpoint is outside the visible map.

Selection, scope, impact origin and context target have separate roles. Inspecting a consumer does not silently make it the origin of your impact analysis or the recipient of prepared work. Browser back and forward preserve the investigation's URL state. See [Explore with Atlas 2](atlas-exploration.md) for the map, relationship inspector and keyboard controls.

## Inspect blast radius and changes

Select an object and choose **Impact**. The impact view follows known consumers and explains why each object is included. Open an inclusion to inspect its witness path and source reading.

Read coverage alongside the result. A completed traversal means that Atlas followed the known relationships; missing extraction or unresolved references can still leave the result partial. Hiding an intermediate node in the view does not remove it from a witness path.

Use **Explore → Changes** to compare a base and destination revision. Inspect changed and removed objects, relation changes, affected knowledge and the code diff. Each explanation belongs to one side of the comparison. A path assembled from an edge in the base and a different edge in the destination is not an observed dependency path.

An explicit association with a plan or work package adds its declared intent to the comparison. That association does not establish that the implementation satisfies the plan. See [Atlas impact](atlas-impact.md) for coverage and revision-specific evidence.

## Read ownership and prepare publication

Open **Ownership** for the current scope, or use an object's ownership action. The document brings together the native briefing, governing knowledge and its sources.

Responsibility and access policy have different jobs. A responsibility declaration identifies who maintains a territory. The policy governs whether a particular action is permitted. Neither the displayed owner nor an ownership skill grants permission by itself.

Expand source and coverage details when the briefing cannot establish its revision or coverage. An unknown reading is shown as unknown even if another part of the workspace has a code revision.

To update ownership files, prepare the native export and review the exact before and after contents. **Write reviewed files** materializes those files locally, verifies them through the native Own reader and produces a receipt. Concurrent edits or a changed source can block publication rather than being overwritten. Creating a Git commit, publishing a branch and opening a pull request are separate actions.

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

**Facts** is the knowledge library. The object inspector and query results provide contextual entries into the same recorded knowledge.

A fact has its own identity, statement, authority tier, proof and drift state. Its detail view separates the statement from its source, supporting evidence, history and related facts. Having a fact attached to a file does not make that fact a code dependency, and having no recorded facts does not make the file absent from the catalogue.

A source reference retains the reading from which it came. Opening the current file is a separate action; the current bytes do not replace the historical reference. If the source cannot be read, the interface reports that limitation.

Authored changes, classification, links, retirement and governing decisions use the existing native action ports. Their availability depends on the current store, policy and the action's requirements.

## Review and curate knowledge

**Review** collects pending decisions. Inspect the statement, source and evidence before accepting candidates or deciding on proposed governing knowledge.

A batch preview fixes the items being submitted. Its result reports accepted and refused items separately; refused candidates remain available for review. A partial success is not presented as success for every item.

A governing-decision dialog retains the statement you opened and the reason you entered. If a refresh changes the observed proposal or fact, the dialog blocks submission until you reopen it against the new observation. Submitting a workspace decision also includes the reviewed fact's content identity; the native writer refuses a mismatched current fact before emitting or recording a decision. The native decision still enforces its own authority requirements.

Edited forms ask before discarding changes. A submitted operation stays protected while its outcome is pending, and closing a contextual panel returns focus to its originating control when that control is still present.

## Start from a screen, a path or a proposal

**Explore → By screen** connects recognizable Orchestra screens to code objects. Associations identify whether their source was extracted or declared, and show gaps where the available extractor cannot establish a mapping. Shared components retain one canonical code identity.

**Paths** explains one sequence at a time. The built-in Orchestra guides follow a fact into context, code into review, ownership into publication, and a checkpoint into a session. They are available when their real source objects exist in the current catalogue. Pause at a step, inspect its implementation, and return to continue.

An explanatory path describes how the implementation fits together. An observed execution needs a corresponding native receipt. Saving a path does not turn a declaration into execution evidence.

**Proposals** keeps intended behavior, assumptions, criteria and implementation references together. A suggested correspondence becomes accepted through an explicit review with an actor, reason, checked criteria and sources. Save the reviewed proposal as a new document; a prior saved version keeps its original content.

## Prepare context and resume work

**Prepare context** begins with the explicit context target. Choose the receiving agent, prepare a preview and inspect the exact content, sources and current governance before delivery. A changed current reading does not silently rewrite an open preview; preparing from the new reading is explicit.

Choose whether to create a session ready for later work or request that the selected model start after delivery. The receipt identifies the operation, session and admitted context. A request to start is not a claim that the model completed its work.

In **Memory**, select the exact checkpoint to resume with its recorded origin. **Start with current memory** is a separate choice. If the selected checkpoint's origin is missing or ambiguous, Atlas cannot present current memory as though it were the original context. The selected checkpoint retains its recorded fold, attempt and archived context; later memory is excluded. Both choices apply the receiving agent's current rules and permissions.

If an operation's result is uncertain, reconcile that same operation instead of creating another one. **Activity** can reopen its persisted preparation and receipt even when the current catalogue has changed. An exact retry reconciles the existing operation rather than duplicating its session or delivery.

Reopening an uncertain operation reads its complete host record again, including its original preparation and intent. A newer outcome in Activity does not replace that record by itself. If the record cannot be read or validated, the retained preview stays available with an error and **Try again**. This retry only reads the same operation; reconciliation remains a separate explicit action. A confirmed delivery or local file write stays confirmed if an older lookup fails afterward.

## Health, discovery and unavailable data

**Operations** contains health and maintenance work, including index and merge checks, context-size inspection and discovery. Discovery exposes interview questions, candidate mining and producer configuration through the existing native mechanisms. Model-dependent actions require an available provider.

A project without an Atlas store shows the setup action. Setup uses the native installer and indexer; its result distinguishes successful installation from unavailable indexing. An unavailable server, unreadable store, refused action and empty result remain different states.

A missing source, incomplete index or unreadable projection does not prove that no facts or dependencies exist. Expand **Reading and evidence** to understand the available sources before relying on an answer.

## Compatibility

Normal navigation enters Atlas 2. Existing links, including bookmarks selecting experience version 1, open the corresponding Atlas 2 destination while preserving their IDs, filters, scope and reading references. Browser back and forward navigation keeps those destinations. New saved workspace objects are additive; opening an older link neither deletes them nor repeats native decisions already recorded. The same shared forms continue to submit writes through the authoritative native ports.

See the [migration inventory](../specs/atlas-2/execution/MIGRATION.md) for the existing routes, actions and persistent formats.

## See also

- [Atlas](atlas.md): knowledge, authority, memory and native persistence.
- [Explore with Atlas 2](atlas-exploration.md): objects, relationships and map navigation.
- [Atlas impact](atlas-impact.md): blast radius, comparisons and coverage.
- [Atlas discovery](atlas-genesis.md): the discovery mechanisms.
- [Context](context.md): how Atlas knowledge reaches a request.
