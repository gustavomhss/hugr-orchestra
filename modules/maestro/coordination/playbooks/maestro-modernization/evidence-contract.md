# Modernization evidence contract v1

`maestro_assess_modernization` takes only `{ "manifest": "evidence/manifest.json" }`.
The path and every path inside the JSON are relative to the current Git worktree root. Use ordinary
regular files; absolute paths, drive/stream paths, backslashes, `.git`, empty segments, `.` and `..`
are rejected. Symlinks and changed-during-read files are refused. Unsupported safe no-follow reads
return an explicit gap; the tool does not substitute weaker access.
Windows currently returns `manifest-nofollow-unavailable` for an existing manifest. Acquire and
assess the same pinned source/evidence packet on a supported host; the integration qualifies Linux
acquisition and the explicit Windows refusal.

The strict root object has exactly these fields:

| Field | Shape |
| --- | --- |
| `schema` | Literal `modernization-evidence-v1` |
| `module` | Stable nonempty ID |
| `baseline` | `{commit, files: [{path, sha256}]}` for the preserved source |
| `target` | `{commit, files: [{path, sha256}]}` for the current committed implementation **and test source** |
| `rules` | `[{id, priority, given, when, then, citations}]` |
| `suites` | `[{id, sourceSHA, format, report}]` |
| `cases` | `[{id, phase, input, legacy, modern}]` |
| `assertions` | `[{id, ruleID, description, source, suiteID, testID, cases}]` |
| `canaries` | `[{id, assertionID, sourceSHA, source, mutated, format, report}]` |

No optional execution, author-independence or proof claims are accepted. Unknown fields are errors.
SHA-256 digests are 64 lowercase hexadecimal characters over the **original file bytes**, without
newline conversion. Commits are complete lowercase Git object IDs (40 or 64 characters), not refs.
The actual target is resolved from HEAD, regardless of the target label supplied by the manifest.

## Shared records

- An artifact (`report`, `input`, `legacy`, `modern`, `mutated`) is `{path, sha256, bytes}`; `bytes`
  is its exact integer byte length. Reusing a path with different size or digest is a contradiction.
- A citation is `{path, sha256, startLine, endLine}`, with inclusive 1-based lines, at most 400 lines
  and at least one nonblank line. Rule citations refer to baseline files. Assertion `source` cites
  the actual assertion implementation in target test files. Citations are bound to UTF-8 source bytes.
- A canary `source` is `{path, sha256}` for the unmutated target source. `mutated` contains the
  changed version from an isolated disposable run, not a patch that the assessor will apply.
- IDs use letters, digits, `.`, `_`, `:`, `-`, beginning with a letter or digit, and at most 256
  characters. IDs are unique within their collection. Descriptions and Given/When/Then are nonblank.

## Rule/assertion/test linkage

Rules have `priority: "P0" | "P1" | "P2"`. Every P0 rule needs at least one named assertion; all
its linked assertions must name passing individual tests and matched cases, and at least one linked
case must be fresh. Lower-priority rule gaps stay visible in the rule table and require semantic
review; the structural minimum enforces P0 coverage, not completeness of every business rule.

Each assertion has a stable `id`, a `ruleID`, a nonblank expected behavior `description`, target
test `source` citation, `suiteID`, exact `testID`, and a nonempty list of case IDs. Finding a rule ID
in test text does not count. Reviewers must still decide whether cited assertions actually test
the rule and whether their expected values are valid oracles.

Suite `format` is `junit` or `trx`; `sourceSHA` must equal the manifest target commit. Summary counts
alone never count as tests. An empty report, unknown result, skipped test or malformed report is
incomplete. Any failed clean-suite test is contradictory. Duplicate parsed identities are refused.

- JUnit identity is `<classname>::<name>`. An absent classname produces `::<name>`. Failure/error
  elements mean failed; a skipped element or a recognized not-run/disabled/suppressed status means
  skipped. Unknown status/result attributes are incomplete. Supplied suite and root totals that
  conflict with individual results are contradictory; malformed counter syntax is incomplete.
  Nested suites are supported to depth 16.
- TRX identity is `<testId>::<testName>` when `testName` is present, otherwise `<testId>`.
  Per-run `executionId` is excluded so a canary can identify the same test. Ambiguous repeated IDs
  must be disambiguated by the runner's real test name; the assessor does not invent identities.
  `Passed` passes; `Failed`, `Error`, `Timeout`, `Aborted` fail; `NotExecuted`, `Inconclusive`,
  `Pending` are skipped. Other outcomes are incomplete.

Supplied TRX totals, per-outcome counters and run summaries are checked against the individual
results. A run-level error, timeout, abort or unexplained failure cannot disappear behind passing
test rows. Summary conflicts remain findings alongside the actual failed/skipped individuals;
summary fields never turn those individuals into passing evidence.

The canary references a clean passing `assertionID`. Its source must match the captured target,
its mutated bytes must differ, and its separate report must show that exact named assertion failed.
At least one such retained canary is required. These files do not prove mutation causality or that
the mutated program was actually executed; the host runner and independent reviewer establish what
their own evidence supports.

## Comparison corpus

Each case has `phase: "development" | "fresh"` and a nonempty retained input. Legacy and modern
outputs must be separate file paths. Their original bytes are compared exactly; JSON key ordering,
whitespace and floating point differences are differences. There is no ignore-field, masking or
tolerance switch. Any necessary output contract/canonicalization belongs in the reviewed pilot
adapter, with its own tests; it must not hide a semantic change.

Keep at least one development case and ten distinct fresh input hashes disjoint from development.
Only existing, hash-verified inputs with matching outputs contribute to fresh coverage. The file
checks establish what was supplied for comparison; they do not establish that either implementation
consumed that input. Keep the original runner's source-bound receipts and logs separately.

## Bounds and result

The manifest is at most 1 MiB. Each artifact or source blob is at most 4 MiB. Combined captured
source and artifact bytes are at most 64 MiB. The manifest allows 256 source files per side,
256 unique artifacts, 128 cases, 256 rules, 512 assertions, 32 suites, 32 canaries and 20,000
individual tests per report. XML external entities/DOCTYPE are rejected. Total acquisition is
limited to 60 seconds. Narrow or split a larger pilot; do not raise bounds in its evidence file.

The `modernization-assessment-v1` result includes source and manifest digests, checked artifact
references, test/case/fresh/canary/link counts, per-rule linkage and findings with an item and reason.
It returns `consistent`, `incomplete` or `contradictory` only for retained-evidence consistency.
Execution provenance stays `unverified`, behavioral verdict `not-issued`, and release approval false.
Permission or source-acquisition refusal produces a tool failure, with no successful verdict.
