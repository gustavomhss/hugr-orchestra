---
name: archie-plan-product-design-spec-behavioral-contract
description: "Specify what a consumer may conclude from a producer's output, with separating examples and explicit non-guarantees."
when: "A real boundary can produce apparently valid output that a downstream consumer must still refuse."
not-when: "Only an interface signature is needed, or no consumer decision depends on this boundary."
---

# Specify the consumer's decision

Start at the observable effect: what may the consumer do now that it could not do before? Follow one actual producer value through the boundary to that decision. Pin the source revisions at both ends. Distinguish observations from normative clauses and a proposed change from a preserved behavior. If only one end is available, mark the other unknown.

Give each clause a positive example and a minimal wrong case. State both the returned result and the effect that must **not** happen. Fix the expected decision independently of the implementation. Avoid an oracle that runs the same parser or predicate to generate its own expected answer.

## Observed seam: proposal text versus attribution

Source example at `f42165d51dfdb6c0a4e0ffa8225e0865f9254f58` under `modules/maestro/coordination/src/`:

- `upstream-result.ts`, `parse`: a unique, complete terminal result block can yield a decoded card. This says what the author claimed.
- `v2/workflow/upstream-provenance.ts`, the completed-reply comparison: the host checks the selected reply's identity and compares the settled structured card with the author's parsed card. Other identity and success conditions also apply.

**Proposed preservation clause:** a well-formed success claim from a different reply must not receive this Task's attribution, even when the two cards are identical. This is a source-based proposal, not new authority.

Hold other host prerequisites valid. Use a known valid success card K, no blockers, and a fixed completed reply M. These are proposed examples, not recorded runs.

| Change from the reference case | Expected parsing | Expected host decision |
| --- | --- | --- |
| M ends in K and the Task settled K | K | Attribution succeeds under the stated prerequisites |
| A different author message N in the same Session also ends in K; M remains selected | K for N | Refuse attribution to N |
| M ends in K but the settled card changes one risk | K | Refuse the mismatch |
| M appends ordinary prose after K | No card | Refuse attribution |

**Independent challenge:** ask the host reviewer to fix the selected message ID and expected decisions before exercising the seam. Compare actual attribution or refusal with those expectations. A consumer that checks only card equality fails the second row; one that checks only reply identity fails the third. Parser-only evidence cannot settle either.

**Outside the claim:** attribution does not establish that an artifact exists, its contents satisfy the request, or the owner approved it. Do not turn these examples into a new return format. For another project, replace both source anchors and rederive its own examples.
