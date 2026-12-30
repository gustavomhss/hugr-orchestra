---
name: relay-acceptance
description: Decide whether a Relay work package passed when an agent reports completion, a checklist command fails, or the ledger records an outcome.
---

# Relay acceptance

## Quick answer

A failed required Relay check blocks acceptance even if the agent says “done”. The ordered checklist and its deterministic commands decide acceptance. A pass covers only what those checks exercised. For a question about that rule, answer here and stop without another tool call.

## Only when asked to investigate an actual run

When investigating, compare the active work package and failed command with the outcome recorded in the ledger. Start in `modules/relay/src/gate` for evaluation and `modules/relay/src/ledger` for the record. A valid ledger alone does not prove the checklist covered the requested behavior.

[Genesis Relay map](../../../modules/atlas/docs/genesis-maintenance/documents/s3/s3-l1-relay.md). Only for current evidence: `{"action":"unit","unit":"modules/relay"}`. A hold leaves the claim unverified.
