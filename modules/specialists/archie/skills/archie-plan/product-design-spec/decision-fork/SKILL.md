---
name: archie-plan-product-design-spec-decision-fork
description: "Turn a consequential ambiguity into one owner question with distinct observable outcomes."
when: "Two defensible readings of the same requirement change an observable decision or irreversible action."
not-when: "An applicable owner decision or supplied source already settles the rule, or only the implementation differs."
---

# Ask for the missing rule, not the design

Give the owner a case where the answers actually differ. State the event, both possible outcomes and the one consequence that matters most. Leave schema and architecture choices to the proposal unless the owner must decide them.

1. Quote the disputed words and check the applicable decisions, exceptions and scope. A missing observation calls for evidence, not a preference vote.
2. Keep one actor, starting state and input fixed. Strip away details until removing one more fact makes both readings agree. If no case separates them, do not interrupt the owner.
3. Write the acceptance sentence each answer would select. Include the forbidden side effect. Identify one neighboring case both answers preserve.
4. Return the question to Maestro for the responsible owner, with the exact blocked clause and what can still be drafted. No answer means no default for that clause. Preserve the decision reference and applicability when it arrives.

## Worked fork: a seat held during checkout

Illustrative requirement R8: “Honor reservations until the hold expires.” A customer begins checkout at 11:59:59. The hold expires at noon. Payment confirmation arrives at 12:00:01. There is one seat, and no second customer yet.

**Owner question:** Does starting checkout before noon keep the seat reserved while payment is pending, or must payment be confirmed before noon?

- **Start protects the seat.** A pending checkout keeps it unavailable to others. Accept the late confirmation only within the applicable pending-payment rule. If that rule has no bound, flag the missing release condition; do not invent a grace period.
- **Confirmation must precede expiry.** Release the hold at noon; the late confirmation must not issue a ticket against that hold. Identify the separate payment reconciliation obligation without assuming an automatic refund.

A confirmation at 11:59:59 while the hold is valid does not distinguish the two. Keep that acceptance example and the shared requirement against double booking. Draft both late-event examples, but leave seat release, ticket issuance and the affected checkout copy unresolved. A schema question such as “Should we add a pending flag?” would settle none of these behaviors.
