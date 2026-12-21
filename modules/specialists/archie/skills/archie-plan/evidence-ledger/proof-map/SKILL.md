---
name: archie-plan-evidence-ledger-proof-map
description: "Follow one acceptance item from its exact wording through the responsible instruction to the check that could reject a bad result."
when: "A reviewer needs to verify coverage on a product Task or a Relay work-package step."
not-when: "Comparing two revisions, or drafting a short Task whose check is already unambiguous."
---

# Proof map

Quote the operative words and source revision. Keep the original criterion ID; if there is none, cite the exact location instead of manufacturing a host identity. For a compound criterion, trace each independently falsifiable clause. State who owns closure and where a reviewer can find the input, expected observation and contrary case.

## Locate the instruction and the check

- **Product Task:** cite the Task's brief and exact instruction. Point to its existing project check and assertion or named judgment. Do not turn the Task into a Relay step, require a checklist or use a delegation Session as the Task ID.
- **Relay WP:** cite the global `brief`, exact `work_packages` step ID and relevant `instructions`. Locate the `checklist` control by step and control ID. Verify one actual grading mechanism: `cmd`, `judge` or a host-supplied registered `host_check`. Distinguish local from global coverage; trace global acceptance host checks on the last step. A child passing does not prove a cross-step seam. Consult the native WP reference before authoring any keys.

Where installed and authorized, use `plan-proof-map` only on the declared inputs its descriptor accepts. Supply the original Task prompt or original Relay JSON bytes, never reformatted excerpts. Compare with an independently supplied prior digest when available; missing identity is unknown, a mismatch is stale. Reacquire before relying on either. A matching digest says nothing about authority.

- For a Task, quote the complete instruction line and exact command or judgment line. The renderer associates the check with its criterion under the exact `Proposed check for ID` heading. A manual prompt must put the check on the next line after that criterion's instruction. A matching check elsewhere is unassociated; ambiguous duplicate declarations are not evidence. Omit step, control and assertion fields.
- For Relay, identify the intended step and control and quote the exact assertion text as well as the instruction and command or judgment. An instruction present only in the global brief or another step is not local. A nonblocking judgment is advisory. Compare the judge's paths, context and diff exposure against the original requirement: identical wording may grade different material. A host callback requires separate host evidence; the map cannot attest it. Do not invent missing assertion text to satisfy the projection.
- Keep one link per supplied item. Describe extra witnesses separately. Never treat partial coverage as exhaustive. A quote match is not native schema validation, a live step or execution evidence.

Keep structural findings separate from the following review: does the check actually discriminate the required behavior? A missing, ambiguous or contradictory link stays visible. Do not rewrite source text just to obtain a match.

## Example: prevent overwrite on export

Illustrative source D4, A2: “If the destination exists, refuse export and leave its bytes intact.” Fixture F has a pre-existing file containing `old`; the export payload would write `new`.

- **Task route:** in Task T7's brief, cite “reject existing destinations before writing.” Point to the supplied collision test's two assertions: refusal **and** byte equality with F after the attempt.
- **WP route, instead:** trace A2 from the global brief to step `write`'s no-overwrite instruction and its `collision` control. Cite the supplied test it grades. If a later step can replace the file, require evidence at that boundary too. Do not invent a callback.

**Review finding if only refusal is checked:** a writer could truncate F and then return an error. The byte-preservation clause has no witness. Request the missing comparison from the test owner. A control label, `assert` text or `self_check` does not close the gap. Even with both assertions present, cite an actual matching host run before reporting a pass.
