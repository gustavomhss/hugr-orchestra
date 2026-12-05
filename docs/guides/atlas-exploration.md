# Explore with Atlas 2

The exploration workspace connects the structural catalogue, ownership, facts and their sources. Files remain discoverable when they have no facts. The read context above the map explains which revision and sources are available, including incomplete or unknown coverage.

## Read a scope

The map separates **Consumers**, the contents of the current scope, and **Dependencies**. A dependency arrow means that its origin depends on its destination. A containment relationship means that an object belongs inside a scope; it does not establish a code dependency.

Click an object to inspect it. The inspector shows its identity, declared purpose, ownership, relationships, facts and sources. Selecting an object preserves the scope, the origin of an impact investigation and the preparation target.

Use **Enter scope**, double-click a container, or press Enter on its focused card to go deeper. Breadcrumbs return to an ancestor. Browser back and forward restore the route; the workspace retains each scope's reading position while it remains open.

## Change the amount of detail

The minus and plus controls select three levels:

| Level            | Reading                                                               |
| ---------------- | --------------------------------------------------------------------- |
| Overview         | Names and types for orientation.                                      |
| Name and purpose | The object and its declared purpose, when available.                  |
| Details          | Paths, ownership, counts and index status in addition to the purpose. |

The **List** presentation uses comparable rows with object names, parent paths, declared purposes and counts, independently of the map's level. The map keeps object names visible at every level. Each lane is paginated when necessary, and its range shows how many objects remain. Pagination and visual detail do not change the analytical result or its coverage.

**Return to the start of this scope** resets the displayed pages and scroll positions. Ordinary fact updates do not request that reset.

## Find an object by its purpose

The search box searches names, paths and declared purposes recursively inside the current scope. Start at the repository breadcrumb to search the whole available catalogue. Words may match a purpose and a name together; the search does not invent descriptions for objects without one.

Results retain their canonical identities and full paths, so identically named files remain distinguishable. A purpose match includes its source reference. Open that reference to check the evidence, or inspect the object to continue into its facts and ownership. Clearing the search returns to the retained map position.

A missing purpose is shown explicitly. A statement about a fact's authority is not a substitute for a functional description. **Full path** expands the object's exact identity, with keyboard-accessible copying. Counts describe the known reading; partial dependency coverage can leave other relationships unobserved.

## Read source code

Source reading uses a wider panel on desktop and the main content area in a narrow workspace. The filename and recorded revision lead into the current-file action and code; **Full path and read identity** preserves the complete path, revision, manifest and source identifier. Close or Escape returns to the original reading.

**Read current file** reads the project's current bytes. Its visible note distinguishes them from the revision recorded by the original evidence. A missing line or symbol anchor is not replaced by an invented source location.

## Inspect a relationship

Select an arrow or choose **Relationships** to inspect direction, revision and the original links behind a displayed relationship. Aggregated relationships preserve their original endpoint paths and identify whether they came from the code index or the Git index.

The relationship list remains available when an arrow is outside the current viewport. Dependencies entirely inside a grouped node are counted separately; enter that scope to inspect them. If original links are unavailable, Atlas says that their composition cannot be verified from that read.

The object inspector also has an expandable relationship section. It opens individual incoming and outgoing links without changing the origin of an impact investigation.

## Read approved Genesis documents

Atlas opens the **Library**. Browse by topic or search for a document or observation. Open an observation to see
its source and select an excerpt. **Back to results** returns to the search. The original approval and source
record remain available from the document.

Use **Code map** to investigate the repository structure. **Memory** opens the selected agent’s project rules or task checkpoints. **Activity** shows the project delivery log. **Facts** reads the project’s fact projection. In **Ownership**, choose a repository area
to read its declared responsibility, policy and briefing. **Tools** contains
queries, review, activity and operations. When the Genesis index cannot be verified, Knowledge shows its
read status and offers a retry.

## Use the keyboard

| Key                             | Action                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------- |
| Arrow keys                      | Move between object cards according to their position.                           |
| Home / End                      | Move to the first or last card on the current lane's page.                       |
| Enter                           | Enter the focused container, or inspect a file.                                  |
| Space                           | Inspect the focused object.                                                      |
| Enter / Space on a relationship | Open its details.                                                                |
| Escape in an inspector          | Close it and return focus to the originating control when it is still available. |

The visible scope, selection, impact origin and preparation target remain separate throughout these actions.
