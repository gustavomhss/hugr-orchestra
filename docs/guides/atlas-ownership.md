# Read responsibilities in Atlas 2

**Responsibilities** brings together an object's declared responsibility, policy access and returned briefing.
The object being read remains separate from the investigation's **Context target**.

## Choose a file or area

From the [code map](atlas-exploration.md), select a file or area and choose **Read responsibilities** in its inspector.
The header shows the object's type and name, followed by the object being read and the current context target. **Full scope path and settings** exposes their complete identities and territory actions. **Use as context target** explicitly changes the preparation target to this object, without changing the investigation scope or an already retained preview. Check that identity before reading its
responsibility or briefing, particularly when several files have the same name.

Use **Scope** to choose an ancestor or a direct child of the displayed area. The choices include files as well
as directories and units. After moving from a file to its containing area, you can select the file again from
that area's choices. Changing this selection updates the Ownership read while preserving the map's selected
object, investigation scope, impact origin and context target.

**Back to exploration** returns to the retained exploration surface and context. When you entered Ownership
from the map's inspector, the original object remains selected. The button always opens exploration; use the
main navigation to return to **Facts** or **Memory** after entering from those sections.

## Read the document and its supporting context

The header's purpose and **Prepare local files** action lead directly into the **Responsibilities document**. Read its
briefing, governing statements and advisory facts as the main content. Declared responsibility, policy access
and relations share a supporting column on wider screens; they follow the document when the window is narrow.
**Document evidence** keeps the reading, coverage, publication and delivery references together below it. When the briefing's summary merely repeats the selected scope, or is absent, **Document source** groups its original identity and supplied source in one disclosure so the governing statements remain the primary reading. A meaningful summary retains its source link alongside it.

Responsibility names the declared maintainer. Policy access describes identities for the scope; authorization
is still checked for each action. Expand declared coverage or open the supplied source when you need to inspect
either claim. These summaries do not establish publication or delivery by themselves.

**Code for this Atlas view** opens the section's implementation investigation, separately from the object described by the document. It follows supported literal imports and observed component usage in the selected project's files. The renderer and document-data adapter have separate roles; neither is presented as a backend handler. Captured text carries its SHA-256 identity and is labeled as current source, not proof of a recorded Git revision. Missing or ambiguous links remain explicit gaps.

## Prepare local files for the intended object

The workspace bar owns **Context target** and **Prepare context**. Reading a file's Ownership does not change
that target. When a preview is retained, **Continue preview for …** names its original object and restores the same preparation.

**Prepare local files** in the Ownership header opens **Local Ownership files** for the object identified by
its name and complete path. Check that target at the top of the panel before creating the preview; its status
stays beside the target as preparation progresses. The stages are **Prepare**, **Review** and **Write files**.
Choose **Prepare preview** to inspect the proposed files.

The file list comes first, with each filename before its complete path. Each row states **Create file** or **Replace existing file** before expansion. Expand a file to review
its proposed content, then **File hashes** to inspect its before/after identities. The complete generated
ownership content has its own disclosure, initially expanded so its responsibilities and rules can be reviewed directly; collapse it to focus on the file list or next action. Reading limits are identified before the write
decision, with original source details in a separate disclosure. Those limits belong to the preview's sources;
the operation result is reported separately. **Sources and identity** keeps the exact reading and operation references available afterward.

Beside the write decision, **Destination and effect** repeats the project and target, the number of new and replacement files and links to review each destination. **About local files** holds the longer explanation without pushing the document out of the first reading area.

**Write reviewed files** requests the local write after your review. Opening a preview does not mark review or
writing as complete. The write stage completes only when the receipt confirms the local files. Commit, branch
publication, pull request and delivery to an agent remain separate actions with their own evidence.

Changing the Ownership selection preserves the retained preview. Choose **Prepare local files** on the newly
selected object to prepare its own files. The investigation's context target remains unchanged.

If preview preparation fails, its error identifies the local files and lets you try preparing the preview again.
After a write is requested, read the recorded outcome before deciding what to do next:

| Recorded outcome | Meaning and next action |
| --- | --- |
| **Local files confirmed** | The receipt records the confirmed local write of the listed files. Git publication and delivery to a session remain separate. |
| **Result not yet confirmed** | The write is not confirmed. **Check and continue operation** resends the original request with the same operation identity. It returns the recorded result or attempts the pending work after checking its sources again; a newer reading does not replace its files or sources. |
| **Operation blocked** | The receipt records a block and shows its reason when supplied. It does not confirm changes. Review the available evidence before discarding the preparation and starting another one. |

**Close** hides the panel and preserves the preparation. **Continue preview for …** restores it. **Discard preview**,
when offered, removes its preparation binding and returns focus to the opening control; it does not undo a
recorded write. In a narrow window, the preparation occupies the main content area until closed, preserving the
underlying Ownership read.

**Activity** lists the operation as **Local Ownership files**. **Open recorded operation** loads its original
request and recorded result; execution requires another explicit action in the panel. A direct operation link
can restore that identity when the current catalog is unavailable. Reopening a confirmed receipt does not
revalidate the files' current content or write them again.

**Declare territory** is available in **Full scope path and settings** when the project store is writable. Its form starts
from the selected Ownership scope. These object-specific actions remain available in narrow windows.

## Check each source separately

| Section | What it represents | How to inspect it |
| --- | --- | --- |
| **Declared responsibility** | The owner named by the territory declaration. This declaration does not grant access by itself. | Open the catalogue source reference when one is supplied. Expand **Declared coverage** to read the territory's patterns. |
| **Policy access** | Identities declared by the policy for this scope. Authorization is evaluated separately for each action. | Open the policy source reference when one is supplied. |
| **Ownership document** | The briefing returned for the selected object, with governing statements and advisory facts kept distinct. | Open a linked fact or its source to inspect the recorded evidence. A statement without a matching fact remains unlinked. |
| **Document evidence** | The reading's available identity, coverage, publication and delivery evidence. | Expand the reading details and inspect the supplied references. Missing proof remains **Not verified in this read**. |

Opening a source keeps the Ownership selection. Close the source panel to continue reading that same object.
If you choose **Read current file**, the panel identifies those bytes as the current project file; they are
separate from the source revision recorded by the original reading.

An unavailable briefing is reported for the selected object. It does not replace the selected object with an
older briefing or turn its declaration, policy access or readable document into proof of publication or
delivery to an agent. Coverage can remain unknown while those separate sources are readable.

## Ask Maestro which briefings cite a file

The native `atlas_context` tool reads a project's configured, verified Own snapshot. Opening the
Responsibilities panel does not configure this provider or prove a tool call.

1. Ask Maestro to call `{"action":"catalog","file":"apps/cli/src/services/daemon.ts"}`, replacing
   the example with an exact path relative to the configured source root. Use forward slashes,
   without a leading slash or `./`. There is no pattern or nearest-name search.
2. Check `coverage.anchoredFile` and the returned unit IDs. Multiple units may cite one file.
   The territory list is separate and is not filtered by this path. A citation does not assign an
   owner, grant access or promote advice to a rule.
3. For each relevant ID, request `{"action":"unit","unit":"<exact id>"}`. Check that the project
   and source identity still match the catalog. Cite the unit receipt's fact IDs, source revision
   and file hashes with your decision. Only the authorized upstream seat can anchor units to work.

Without `file`, the catalog lists units across the verified snapshot. Each list (units and
territories) has its own limit of 50 rows and 6 KiB of row data. Filtering happens **before**
that limit. With a file, `coverage.units.total` counts all matching units, not all eligible units
in the repository. Compare it with `coverage.units.returned`; `coverage.catalogUnits` gives the
unfiltered snapshot count. A partial result is not an exhaustive list.

`file-not-anchored` means the verified snapshot has no citation for that exact path. It does not
mean the file has no owner. If current bytes drift, or Git cannot prove the same file bytes at
the declared ancestor, the read holds. Recheck the source root and history and refresh the
reviewed snapshot when needed. Do not rely on the previous briefing for the affected decision.
