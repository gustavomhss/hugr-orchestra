---
name: maestro-skill-evaluation
description: Compare skill versions or a skill against no skill using paired native Sessions, deterministic response assertions, observed trigger behavior and native accounting. Use when measuring a skill change before adopting it.
internal: true
when: The owner wants evidence that a skill improves response quality, routing, cost or elapsed time.
not-when: The work needs program behavior qualification, an independent review verdict, or an unbounded autonomous optimization loop.
---

# Evaluate a skill

Use `maestro_evaluate_skills` to inspect retained native evidence or compare a frozen suite. The tool reads Sessions;
the existing `task` flow remains the runner. A measured result describes those runs and assertions. It does not grant
permission to publish a skill or replace independent judgment about its quality.

## Prepare the experiment

Choose one exact skill node. Decide whether the baseline excludes that node (`baselineSHA256: null`) or loads a prior
version. Keep the same agent, provider/model, tools, environment, and task text within each pair. Change the target
skill's availability/content only. Use the ordinary native configuration and permissions; do not bypass seat grants.
The evaluator checks recorded agent/model and other loaded skill bytes, but cannot attest identical system prompts,
tool availability, files, provider sampling settings, or experiment blinding. Record those controls separately.

Freeze concrete assertions before scoring: exact text, required/forbidden strings, or JSON values at an own-property
path. Assertions apply to the complete final response text, with no automatic code-fence stripping. Name each assertion.
Overflowed numbers and integers outside JavaScript's exact range cannot be compared as exact JSON values.
For subjective quality, use the existing independent review path with anonymized outputs and report that judgment
separately; these deterministic response checks are not that judgment. Program tests and external artifacts need their
own execution evidence.

Choose positive prompts that should load the skill and plausible near misses that should not. Reserve distinct holdout
prompts before tuning. Mark cases `training` or `holdout`; the tool refuses the same prompt digest in both. Keeping a
holdout genuinely unseen is the experiment owner's responsibility, not an attestation the tool can produce.

## Collect native runs

Run fresh child Sessions under this Maestro parent with one identical user prompt per pair. Keep both Sessions in the
same project and Location as the parent. Do not reuse a Session, attach files/agents, inject synthetic instructions,
compact its history, or delegate further child Sessions: this evaluator qualifies bounded, single-prompt responses.
Reverted or imported histories, host-rendered reminders and truncated final responses are unqualified as well.
If a task needs broader execution, use its own governed evidence/review route and state this evaluator's limit.

Let the model decide whether to call the native `skill` tool for trigger tests. Preloading the target as the Session
scope entry leaves no complete native tool receipt and is reported incomplete. A failed load is an attempt, not a
successful trigger. Finish every run before collection; active runs and queued prompts are refused.

Use `action: "inspect"`, `skill`, and `sessionIDs` on separate preparation runs to obtain the actual prompt digest,
delivered skill digest, retained-message IDs and native accounting. The skill digest covers the complete model-facing
skill text, including generated child index and path. Keep the inspected version unchanged for scored runs. An inspect
result contains hashes and measurements, never raw prompt, response or tool content.

## Compare

Call `action: "compare"` with this versioned `suite` shape; use real returned digests and fresh scored Session IDs:

```json
{
  "version": 1,
  "skill": "the-exact-node-name",
  "baselineSHA256": null,
  "candidateSHA256": "<SHA-256 of delivered candidate skill text>",
  "cases": [{
    "id": "positive-case",
    "split": "holdout",
    "inputSHA256": "<SHA-256 of the exact user prompt text>",
    "shouldTrigger": true,
    "assertions": [{"id": "required-property", "kind": "json-equals", "path": ["status"], "expectedJSON": "\"ready\""}],
    "pairs": [{"baseline": "ses_baseline", "candidate": "ses_candidate"}]
  }]
}
```

Other assertion kinds are `contains`, `excludes` and `equals`, each with a `value` string. JSON assertions parse the
whole final response and compare exact values, independent of object-key order. Do not use vacuous assertions to
inflate a rate.

The suite allows up to 16 cases, 16 total pairs and 16 assertions per case. Each Session is bounded to 64 messages
and 128 KiB per message; the suite is bounded to 128 KiB. Missing/truncated histories, extra context, different
executors, wrong skill versions and changed evidence are not silently scored.

## Read the result

Read every pair's `issues` before the aggregate. `measured` means the retained evidence satisfies the comparison's
structural checks, not that the skill is better. `incomplete` pairs remain counted and are excluded from score means;
a high score with many incomplete runs is not a successful experiment.

Training and holdout results stay separate. Trigger counts distinguish true/false positives and negatives. Metrics
show matched-pair deltas, sample counts, unknown observations, means and sample standard deviations. A singleton has
no estimated standard deviation. Unknown usage/prices stay unknown; known USD values retain provider/catalog
provenance and are not invoices. Wall time spans the retained prompt to final reply and includes waits; completed-turn
duration is a separate measure. Cache/reasoning counters remain separate to avoid double counting.

Adopt a change only after considering quality assertions, false triggers, incomplete runs, cost/time tradeoffs,
holdout performance and independent judgment where needed. Preserve the suite digest and Session/message IDs with
the decision, and explain any unverified controls. Never label the result causal proof or a release verdict.
