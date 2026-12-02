# Modernizing legacy code with retained evidence

Orchestra can plan and assess a bounded modernization pilot without installing another agent
runtime. Ask Maestro to preserve a named legacy module's behavior; it routes plan authoring to
`archie`, implementation to the appropriate execution role and independent review to `lucy`.
The shipped `maestro-modernization` playbook supplies the full procedure.

The pilot starts with source-cited business rules and a frozen input/output seam. Its plan specifies
baseline and target source, named assertions, ordinary test results, the same retained input for
both implementations, separate outputs, fresh cases and a mutation control. Use the project's
existing CI/runner rules and native governed lifecycle. A repeatable process can be drafted with
`archie_draft_workflow` and published through the existing Relay workflow route.

## Native assessment

After committing target source and tests, retain a `modernization-evidence-v1` manifest and original
report/corpus files beneath the worktree. Maestro calls:

```text
maestro_assess_modernization({"manifest":"evidence/manifest.json"})
```

The [shipped evidence contract](../../modules/maestro/coordination/playbooks/maestro-modernization/evidence-contract.md)
defines every field, test identifier and bound. In particular:

- Baseline and target are exact Git commits; target must match current committed HEAD. Source
  hashes and cited lines bind rules to legacy code and assertions to target test code.
- JUnit/TRX individual outcomes, named assertion links and source identities are checked. Skipped,
  missing or empty reports do not establish success.
- Output bytes are compared exactly for each retained input. At least ten distinct fresh inputs
  must differ from the development corpus, and each P0 rule needs linked fresh coverage.
- A retained mutation canary must change target source and show the same clean passing assertion
  failing. Its reports and source bytes remain imported evidence.
- Artifact paths are confined, bounded and checked for symlinks and changes during reads. Unsafe
  or unsupported access is refused. The tool never executes a producer command.

Acquisition requires the native reader's safe no-follow file opens. Windows currently reports
`manifest-nofollow-unavailable` for an existing manifest, so this assessment must run on a supported
host with the same pinned commits and retained evidence. Linux acquisition is qualified by this
integration; Windows qualification checks the explicit refusal. Other capabilities remain separate.

Keep manifest/report artifacts outside the target source commit: a manifest embedding its own
commit SHA cannot belong to that same commit. Dirty source is not the target being assessed.
If source changes, commit it and regenerate the evidence for that target before claiming completion.

## Reading the result

| Status | Meaning |
| --- | --- |
| `consistent` | Supplied retained evidence meets the schema and structural checks |
| `incomplete` | Required evidence is missing, skipped, invalid or insufficient |
| `contradictory` | Supplied facts conflict: source identity, digest, output, clean test or canary inconsistency |

The result always says execution provenance is unverified, does not issue a behavioral verdict,
and does not grant release approval. A fabricated suite can contain a passing test; a fabricated
canary can contain a failure. Hashes bind the exact files being assessed, not whether a runner
actually produced them. The assessor cannot prove rule completeness, test meaning, evaluator
independence, mutation causality or equivalence on untested inputs.

Maestro carries the target/manifest digests and findings into the existing cold review. `lucy`
examines source, assertion semantics, oracle quality and missing behavior. Normal governed code
review or an artifact engagement supplies its own retained report and evidence. Importing this
manifest does not clear an artifact engagement's behavioral-evaluation gap or convert reports into
native runner receipts. The assessment tool result is in normal Session history; original artifact
bytes must remain in the approved evidence store until actually archived by its retention process.

After the pilot, expand in bounded slices under the adopted plan. Performance, concurrency,
security, deployment, data migration and business decisions keep their own acceptance checks.

## Provenance

This is an original Orchestra implementation inspired by the pilot, rule tracing, fresh-case and
mutation-control patterns in Anthropic's Apache-2.0
[code-modernization plugin](https://github.com/anthropics/claude-plugins-official/tree/5b63c100df08a2fc30f728fb908b574416b08499/plugins/code-modernization)
at source SHA `5b63c100df08a2fc30f728fb908b574416b08499`. No upstream executable scripts or
Claude-specific workflow runtime are installed by this integration.
