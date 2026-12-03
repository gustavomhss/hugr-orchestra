---
name: archie-hook
description: Draft a project hook from a concrete unwanted event or recurring reminder using native Relay conditions and actions. Save an inactive proposal for the owner to review in Hooks.
internal: true
---

# Draft a Relay hook

Use when the bounded assignment asks for a reusable event rule. Use `archie-workflow` for ordered work packages; a hook reacts to an event and does not dispatch work. Read only the evidence needed to name the unwanted behavior, its trigger and scope. A frustrating event alone is not authority to install a permanent rule.

## Specify the rule

State the intended outcome, event/timing, project-relative match, action and a meaningful non-match. Prefer the narrowest condition that covers the observed case. Explain expected reminders, blocked actions or approval interruptions. Keep unknown policy decisions visible in the proposal.

Choose native operations: `read`, `edit`, `write`, `command` or `tool` accept `before`/`after`; `session-start` and `session-idle` require `after`; `prompt` requires `before`. Conditions match `path`, `tool`, `command` or `event` with the existing native pattern matcher. Use documented editor examples such as `src/generated/**`; do not invent regex syntax or treat a text match as a complete security boundary.

Actions are `relay.hookRemind`, `relay.hookBlock`, `relay.hookApprove`, `relay.hookVerify`, `relay.hookRepair`, `relay.hookRecord` and `relay.hookAllow`. Block and approval need a `before` event. Messages must be nonempty except Allow's optional note. Verify also needs an existing, authorized `check` command; storing that string does not run or validate it. Ask the host for missing check evidence.

## Save the native graph

Call `archie_draft_hook` with `document` containing a JSON string and an optional `description`. A minimal reminder graph is:

```json
{
  "name": "Review generated edits",
  "nodes": [
    {"id":"event","name":"Before edit","type":"relay.hookEventTrigger","position":[0,0],"parameters":{"operation":"edit","timing":"before"}},
    {"id":"path","name":"Generated path","type":"relay.hookCondition","position":[220,0],"parameters":{"field":"path","pattern":"src/generated/**"}},
    {"id":"note","name":"Reminder","type":"relay.hookRemind","position":[440,0],"parameters":{"message":"Check whether the source generator should be changed instead."}}
  ],
  "connections": {
    "Before edit":{"main":[[{"node":"Generated path","type":"main","index":0}]]},
    "Generated path":{"main":[[{"node":"Reminder","type":"main","index":0}],[]]}
  }
}
```

Connections use node **names**. Condition outputs are Yes (0), No (1); Verify outputs are Pass (0), Fail (1). Other actions have one output except Block, which has none. Each output accepts one next node. Every node must be reachable from exactly one event; no cycles or workflow steps. Chain conditions on the Yes path for AND, or continue the No path for alternatives. Use the editor's existing rule builder for complex cases.

The tool compiles with Relay, binds the calling project, assigns a fresh ID and saves only an inactive unpublished draft. It cannot update an installed rule, publish, install or execute checks. A compiler refusal or storage HOLD is a failed draft; do not claim an artifact exists.

Return the saved ID, purpose, matching and non-matching examples, limitations and proposed review steps. The owner opens Hooks, inspects the graph/rule, uses its dry-run with representative events, then publishes and installs a pinned version through the existing flow. Compilation is structural validation; a dry-run is routing evidence. Neither is proof that a Verify command passed or permission to activate the rule.
