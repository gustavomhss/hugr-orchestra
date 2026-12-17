---
name: archie-plan-evidence-ledger
description: "Show a reviewer which instruction and check support a claim, or where that support changed."
when: "A handoff needs a traceable obligation or a reviewer needs the evidence delta between two proposals."
not-when: "A simple Task already names its behavior and existing check; no disputed coverage or revision."
---

# Evidence ledger

Start with the reviewer's question. Read only the branch that answers it.

| Question | Read | Give the reviewer |
| --- | --- | --- |
| Where is this behavior required and how would we catch a violation? | [Proof map](proof-map/SKILL.md) | A trace from the exact criterion to an instruction and a discriminating check, or the broken link |
| What needs another look after this edit? | [Revision diff](revision-diff/SKILL.md) | A bounded comparison, a reason for each recheck and any blind spots |

Keep the answer alongside the assigned proposal or inline. This ledger is explanatory text, not a stored record, a new Relay field or another return card. Use the parent's authorized Arsenal sequence only if a structural check would change the answer. Inspect the installed operation's exact schema and effects with `maestro_arsenal_describe`; require current authorization and a valid receipt before execution. Never infer availability from a skill name.

**Handoff gate.** Can a reviewer who did not write the plan locate the obligation, reproduce the proposed check on the stated inputs, and name a wrong result it would reject? If not, identify the first missing link, its owner and the evidence needed. Do not promote a structural match to an observed pass. Record a missing check as `UNKNOWN`; preserve governed `HOLD`. A gap preventing the requested proposal is a blocker. A gap that only prevents later execution belongs in risks or next actions. Return one terminal `upstream-result` card as usual.
