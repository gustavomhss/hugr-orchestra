---
name: archie-plan-capability-routing
description: "Choose one planning check that could change the proposal and narrow the claim if it cannot run."
when: "A structural question has more than one plausible helper, or a needed helper is unavailable."
not-when: "The assignment is a small independent Task or the supplied evidence already resolves the question."
---

# Choose the check by the decision

Write the decision first: “If X is true, propose A; otherwise B.” If both answers lead to A, skip the call. If the missing input is an owner decision, current Own evidence or an actual test result, no structural operation can supply it.

| Decision | Candidate operation | Required basis and stopping point |
| --- | --- | --- |
| Split this partition or keep it together? | `sliceability` | Supplied graph facts; advice, not authorization |
| Can these edits overlap? | `conflict-map` | Exact bounded sites and access modes; inspect semantic seams separately |
| Does this partition account for the demand? | `plan-check` | Supplied partition and references; inspect behavior and negative cases separately |
| Which layers does the partition imply? | `plan-to-dag` | Compatible partition, not arbitrary Task IDs; no scheduling |
| What depends on a delayed input? | `plan-wind-tunnel` | Explicit scenario and dependency graph; no observed failure |
| Do these signatures match the frozen contract? | `seam-checker` | Supplied contract and implementation surfaces; no runtime equivalence claim |

Use the parent skill's authorized sequence. Discover narrowly with `maestro_arsenal_catalog` when needed; one page is not proof of absence. Use `maestro_arsenal_describe` for the selected ID. Check current permissions, pure effects, schema and input coverage before `maestro_arsenal_execute` with the bound receipt. Do not convert between unlike graph/partition types by renaming keys. Recheck availability after a context change.

## When the check cannot answer

- **Absent, refused, expired or changed:** identify the operation and observed reason. Do not install a plugin, add an MCP server, launch a substitute command or change identity. Ask Maestro for the missing authorized capability or evidence when necessary.
- **Incomplete or invalid input:** name the missing fact and its source owner. Correct a transcription error only against supplied evidence. Do not drop a dependency, assume empty writes or broaden reads to force success.
- **Unavailable result:** mark the check `UNKNOWN`. Keep a governed hold as `HOLD`. Existing supplied facts may still support a narrower proposal, never a substitute pass. If required evidence is missing, return blocked.

In the proposal, give the decision, evidence reference and scope, actual result or failure, and what changed because of it. Stop when another operation would not change the recommendation.

**Example.** Both cards replace the same manifest entry according to write lists W1 and W2. Even with no conflict report, propose one integration owner and request confirmation of the remaining write sets. State “one known collision; other overlaps unknown.”

**Counterexample.** A missing second page of discovery is not an empty conflict report. Neither a clean partition check nor a generated gate proves that two implementations interoperate.
