# Evaluate a skill in Orchestra

Maestro can compare a skill with its prior version or with the same agent running without that skill. The native
`maestro_evaluate_skills` tool reads completed child Sessions, checks their retained evidence, evaluates concrete
response assertions, and reports skill-trigger behavior, token usage, cost and duration. It does not launch another
agent engine or judge arbitrary program behavior.

## Run an experiment

1. Ask Maestro to load `maestro-skill-evaluation` and prepare a versioned suite. Name the exact skill node, baseline,
   candidate, realistic positive/negative prompts and assertions. Reserve holdout prompts before editing the skill.
2. Use the normal native `task` flow to collect fresh paired Sessions. The prompt, agent, provider/model, tools and
   environment should match within a pair. Change the target skill's availability or content only, using ordinary
   configuration and permissions. Skill evaluation does not expand any seat's grant.
3. Use the tool's `inspect` action on separate preparation runs to get the exact prompt and delivered-content digests.
   It reports hashes and accounting without echoing prompt, response or tool content. Freeze those digests and collect
   new scored runs. Reusing a Session across scored pairs is rejected.
4. Call `compare` with the frozen suite. Review individual issues before looking at aggregate scores. Keep the suite
   digest and Session/message IDs with the decision so that someone else can inspect the source evidence.

The first version qualifies one-prompt, response-focused child Sessions in the calling parent's project and Location.
It refuses active runs, queued inputs, nested execution, oversized evidence and foreign Sessions. Attachments,
synthetic context, compacted histories, mixed models and unavailable skill receipts make the comparison incomplete.
Reverted/imported histories, host reminders and truncated final answers are also unqualified; deleting a delegated
child does not erase a retained delegation receipt.
Program tests, file outputs, broad workflows and subjective judging need the existing governed execution/review paths.

## Assertions and trigger behavior

The suite supports exact equality, required text, forbidden text, and JSON equality at an own-property path. Each
assertion has an ID. JSON checks parse the complete final response and compare values without depending on object-key
order. Avoid trivial checks that reward formatting while missing the task's purpose.
Nonfinite numbers and integers outside JavaScript's exact range are rejected for JSON comparisons.

A positive case should load the skill; a negative case should not. The result counts true positives, false negatives,
false positives and true negatives separately from response quality. A failed skill call is an attempted load, not a
successful trigger. Loading a different content version makes the evidence incomplete. Target skills preloaded in a
Session scope lack the complete tool receipt this evaluator requires.

## Interpret the report

| Result | Meaning |
| --- | --- |
| `measured` | The retained pair satisfies the evaluator's structural evidence checks. Read its scores to assess quality. |
| `incomplete` | Some evidence or control is missing or inconsistent. The pair stays visible and does not enter score means. |
| Unknown metric | Native usage, pricing or duration is missing. It is excluded from that metric, not filled with zero. |
| Paired delta | Candidate minus baseline for pairs where both observations are known. Negative cost/time can be favorable; quality requires its own interpretation. |
| Standard deviation | Sample variability, shown only when at least two known observations exist. It is not a significance test. |

Training and holdout groups remain separate. A high average from a few surviving pairs is not convincing when many
runs are incomplete. The tool detects identical prompt digests crossing the split, but it cannot attest that a person
or model never saw a holdout prompt while tuning.

Costs preserve native provider/catalog provenance and do not claim invoiced charges. Wall time spans the user prompt
to the final answer and includes waits. Completed-turn duration is a different metric. Input, output, reasoning and
cache counters stay separate because summing overlapping provider categories can double count.

The evaluator does not attest identical system prompts, file state, provider sampling settings, experiment blinding,
or causal attribution. For subjective usefulness, route anonymized outputs through the existing independent review
process and retain that judgment separately. Publication and release continue to require their normal authorization.

## Bounds

A suite contains at most 16 cases, 16 total baseline/candidate pairs and 16 assertions per case. It is limited to
128 KiB. A run contains at most 64 retained messages, each at most 128 KiB. These limits make collection predictable;
exceeding one returns a clear failure rather than quietly scoring an incomplete sample.

The implementation and acceptance boundaries are recorded in
[the native capability integration plan](../specs/capability-integration/PLAN.md).
