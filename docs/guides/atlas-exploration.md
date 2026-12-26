# Explore with Atlas 2

The exploration workspace connects the structural catalogue, ownership, facts and their sources. Files remain discoverable when they have no facts. The read context above the map explains which revision and sources are available, including incomplete or unknown coverage.

## Read a scope

The map normally places objects from left to right according to their dependencies. When a connected component has many objects linked exclusively to a shared object, Atlas can arrange those peripheral objects in labeled semantic bands around that hub, when the authored reference viewport can frame the graph at least 10% larger. Every band identifies the central object by name. The left band is reserved for consumers of the hub, and the right band for its dependencies. The upper band extends the consumers and the lower band extends the dependencies. If all peripheral edges have the same direction, both vertical bands may extend that one group; the band labels explicitly identify their direction. The connected core retains its dependency-ranked layout. A direction never switches lateral sides merely to fill space, and no band mixes incoming and outgoing leaves. Independent connected components can occupy rows instead of a long vertical stack. Objects without known relations remain in a separate region. A dependency arrow always means that its origin depends on its destination, including in compact arrangements. Connected objects have space for their wires; objects without visible dependencies occupy a separate region. Containment remains available in the breadcrumb and Relationships panel.

Links to distant objects and links that return to an earlier column follow broad, continuous arcs above the cards. They leave and enter near the upper side of the object facing the other endpoint, with enough room above the intervening cards. Nearby dependencies retain their direct side connections. Compact hub arrangements use unobstructed side, top or bottom connections; their arrows retain the original dependency direction. Selecting a relationship brings its stroke forward at crossings. Each card separates its name and declared purpose from the type and counts below, and its height grows with the visible content.

A source object keeps the same color and line pattern across its outgoing dependencies. The current projection allocates every available combination before reusing one, and the allocation stays stable while that projected source set is unchanged. Its card and the Relationships panel show a small sample of that style. The arrow points to the dependency; selecting a line keeps its source style, strengthens its outline and quiets unrelated wires. These visual cues remain finite, so use object names and paths to identify an exact relationship. The Map guide explains direction, source styling and the rendered/eligible connection count.

Click an object, or press Enter or Space on it, to open its reader. This works the same way in Map, List and search results. The reader starts with the object's identity and declared purpose, including the purpose's original source. Relationships, sources and facts follow; ownership and context actions remain available below. Opening a reader preserves the scope, impact origin and explicitly chosen preparation target.

When the workspace has room for both, the reader sits beside the map. Keyboard focus remains on the object while you compare nearby objects; **Read selected object** moves into the reader. In a narrower workspace, the reader becomes the main content and receives focus. Its return action restores Map, List or the search results you came from. The hidden exploration area is removed from keyboard navigation.

When browser magnification leaves very little vertical room, the investigation bar and the exclusive reader's tabs scroll with their content. This keeps the reading area available while preserving the text and control sizes. Scroll back to reach the same navigation and preparation actions.

Use **Enter scope** inside a directory's reader to go deeper. Breadcrumbs return to an ancestor. Browser Back and Forward preserve meaningful navigation steps; scanning objects within the same visible exploration surface updates its current reading. Each scope retains its camera, page, detail and selection while the workspace remains open. Reopening the same object and revision retains its reader tab and scroll position. Closing the reader preserves an exposed object's camera. If returning map controls cover that object and its full button can fit, Atlas pans only as far as needed to expose it without changing zoom or world coordinates. In constrained or magnified views, an already readable unambiguous title can retain the deliberate camera; otherwise the map's keyboard entry remains the fallback.

Drag empty space or scroll with a trackpad to move the map. Ctrl/Command + scroll zooms around the pointer. The plus and minus controls adjust zoom; **Fit graph** frames the whole current page and **Focus selection** reveals the selected object or relationship. The map opens at its normal reading scale, so a large scope can extend beyond the viewport. In a compact hub arrangement, an unselected initial reading starts at the hub; an explicit object or relationship still takes precedence. **Return to reading** restores a readable scale after a reduced overview. Controls keep their normal size independently of the map's zoom. Opening and closing a reader does not reset a deliberate pan.

Zoom, fit and focus share the camera control row. When the map is reduced below reading scale, **Return to reading** occupies the row beneath them.

On a touch screen, drag the map's empty space with one finger to pan. A two-finger pinch magnifies the browser page, including its controls and reading text, while preserving the map camera. Tap an object to read it; closing its reader returns to the map at the retained page magnification.

If a link names an object absent from the loaded read, Atlas keeps the exact identity visible in an unavailable-object reader. Return to the explorer to continue with the same scope, target, filter and presentation. An equally named object is not substituted. The same explanation appears if a later read no longer contains an object you were inspecting.

## Change the amount of detail

Open the map options menu to choose one of three detail levels:

| Level            | Reading                                                               |
| ---------------- | --------------------------------------------------------------------- |
| Overview         | Names and types for orientation.                                      |
| Name and purpose | The object and its declared purpose, when available.                  |
| Details          | Paths, ownership, counts and index status in addition to the purpose. |

The **List** presentation uses comparable rows with object names, parent paths, declared purposes and counts, independently of the map's level. The map keeps object names visible at every level. Consumer, scope and dependency groups are paginated when necessary, and their ranges show how many objects remain. Pagination and visual detail do not change the analytical result or its coverage.

**Fit graph** changes only the camera. It keeps the current pages, detail level and selection. Ordinary fact updates do not request a camera reset. The footer reports drawn connections against all eligible connections on the current object pages. When the drawing budget is exceeded, every omitted relationship remains available by exact identity in **Relationships**, and selecting one gives it priority in the rendered set.

## Find an object by its purpose

The search box names the area it searches. It searches names, paths and declared purposes recursively inside the current scope. **Search repository** broadens the same query to the available repository catalogue and retains a return to the local search. Words may match a purpose and a name together; the search does not invent descriptions for objects without one.

Results retain their canonical identities and full paths, so identically named files remain distinguishable. A purpose match includes its source reference. Open that reference to check the evidence, or inspect the object to continue into its facts and ownership. Clearing the search returns to the retained map position.

The object reader identifies a missing purpose explicitly and offers the recorded code reference when one exists. That reference opens before any separate current-file read. The spatial map leaves the missing-purpose placeholder out of its cards. A statement about a fact's authority is not a functional description. **Full identity** expands the object's exact identity, with keyboard-accessible copying. Counts describe their named population: object cards count non-retired facts, while the facts tab also includes candidates and retired records associated with that object. Partial dependency coverage can leave other relationships unobserved.

## Read source code

Source reading uses a wider panel on desktop and the main content area in a narrow workspace. The filename and recorded revision lead into the current-file action and code; **Full path and read identity** preserves the complete path, revision, manifest and source identifier. The named return action restores the parent fact or reading with its identity, scroll and focus. Close or Escape closes the contextual panel.

**Read current file** reads the project's current bytes and moves focus to the **Current project file** heading. The action stays visible but becomes disabled while that reading is open, preserving the screen reader's transition into the new content. Its visible note distinguishes the current bytes from the revision recorded by the original evidence. A missing line or symbol anchor is not replaced by an invented source location.

A fact labels authority, authoring state, source freshness and proof separately. **Up to date** does not establish proof or guarantee that the current file has the same contents as the recorded source. The note below these labels states that distinction; opening the current file does not replace the fact or its recorded reading.

## Inspect a relationship

Select an arrow or choose **Relationships** to inspect direction, revision and the original links behind a displayed relationship. Aggregated relationships preserve their original endpoint paths and identify whether they came from the code index or the Git index.

The **Relationships** list provides the keyboard route to the same relationships, including arrows outside the viewport. Wires do not create an extra Tab stop for every edge. Dependencies entirely inside a grouped node are counted separately; enter that scope to inspect them. If original links are unavailable, Atlas says that their composition cannot be verified from that read.

The object inspector also has an expandable relationship section. It opens individual incoming and outgoing links without changing the origin of an impact investigation.

## Read approved Genesis documents

From **Overview**, choose **Explore → Knowledge** to open the **Library**. Browse by topic or search for a document or observation. Open an observation to see
its source and select an excerpt. **Back to results** returns to the search. The original approval and source
record remain available from the document.

If no approved Genesis corpus is configured, Library explains which documents it contains and offers **View facts** to inspect statements and their sources. This action opens the available Facts collection while keeping the investigation scope and context target. Browser Back returns to the Library.

Use **Explore → Code map** to investigate the repository structure. **Memory** opens the selected agent’s project rules or task checkpoints. **Activity** shows the project delivery log. **Facts** reads the project’s fact projection. In **Responsibilities**, choose a repository area
to read its declared responsibility, policy and briefing. **Tools** contains
queries, review, activity and operations. When the Genesis index cannot be verified, Library shows its
read status and offers a retry.

## Use the keyboard

| Key                             | Action                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------- |
| Arrow keys                      | Move between object cards according to their position.                           |
| Home / End                      | Move to the first or last object on the displayed map page.                     |
| Enter / Space on an object       | Open its reader in Map, List or search.                                          |
| Tab                             | Leave the object group; the reader entry is reachable without visiting every object or wire. |
| I on a Map object               | Open its reader and move focus directly into reading.                            |
| + / −                           | Zoom in or out.                                                                  |
| 1                               | Fit the current graph to the available canvas.                                    |
| Enter / Space on a relationship | Open its details.                                                                |
| Escape in an inspector          | Close it and return focus to the originating control when it is still available. |

The visible scope, selection, impact origin and preparation target remain separate throughout these actions.

## Keep the context target and preview distinct

**Use as context target** explicitly chooses the object for a future preparation. Changing scope or reading another object keeps that choice. Until you make an explicit choice, the default target follows the scope.

A retained preview belongs to the object for which it was prepared. **Continue preview of …** names that object; a different **Next target** names the target for a subsequent preparation. The preparation panel offers an explicit action to discard the retained preview and prepare the next target. Opening a fact, source or query result does not silently add it to a preparation or change its receiving agent.

Following consumers and comparing revisions remain separate actions. Editing a query or comparison form keeps the previous result labelled with the values used for that execution until another execution completes.


A result and its evidence retain the identity of their original read. **Locate in map** is available only when that read matches the current catalogue and the exact object is present. Otherwise, Atlas explains why location is unavailable and keeps the original content and sources readable. Returning to an earlier query cancels a pending newer execution so that its late response cannot replace the result you returned to.

For previews and next targets with the same filename, the complete paths distinguish the two objects next to the preparation actions.
