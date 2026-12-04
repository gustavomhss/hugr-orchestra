# Read ownership in Atlas 2

**Ownership** brings together an object's declared responsibility, policy access and returned briefing.
The object being read remains separate from the investigation's **Context target**.

## Choose a file or area

From the [code map](atlas-exploration.md), select a file or area and choose **Read ownership** in its inspector.
The Ownership header shows the object's type, name and complete path. Check that identity before reading its
responsibility or briefing, particularly when several files have the same name.

Use **Scope** to choose an ancestor or a direct child of the displayed area. The choices include files as well
as directories and units. After moving from a file to its containing area, you can select the file again from
that area's choices. Changing this selection updates the Ownership read while preserving the map's selected
object, investigation scope, impact origin and context target.

**Back to exploration** returns to the retained exploration surface and context. When you entered Ownership
from the map's inspector, the original object remains selected. The button always opens exploration; use the
main navigation to return to **Facts** or **Memory** after entering from those sections.

## Prepare local files for the intended object

The workspace bar owns **Context target** and **Prepare context**. Reading a file's Ownership does not change
that target. When a preview is retained, **Reopen preview** restores the same preparation and its original object.

**Prepare local files** in the Ownership header opens **Local Ownership files** for the object identified by
its name and complete path. The stages are **Prepare**, **Review** and **Write files**. Choose **Prepare preview**
to inspect the proposed files. Expand each file to review its content and whether it will be created or replaced.
The source reading and operation identity remain available under **Sources and identity**.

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
| **Result not yet confirmed** | The write is not confirmed. **Reconcile operation** uses the same operation and original intent to resolve its outcome; a newer reading does not replace its files or sources. |
| **Operation blocked** | The receipt records a block and shows its reason when supplied. It does not confirm changes. Review the available evidence before discarding the preparation and starting another one. |

Close and reopen the panel to continue with the retained preparation. **Activity** lists the operation as
**Local Ownership files** and can reopen its recorded identity. A direct operation link can restore that identity
when the current catalog is unavailable. Reopening a confirmed receipt does not revalidate the files' current
content or write them again.

**Declare territory** is also available in this header when the project store is writable. Its form starts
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
