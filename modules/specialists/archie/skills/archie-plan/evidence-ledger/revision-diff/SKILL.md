---
name: archie-plan-evidence-ledger-revision-diff
description: "Compare a baseline and a candidate without splicing dependency paths or reusing unverified checks."
when: "A reviewer needs the smallest defensible recheck set for a specific pair of revisions."
not-when: "No comparable baseline exists, or the request is to author the successor rather than compare evidence."
---

# Revision diff

Lead with what the reviewer should inspect first, why it matters and what would clear it. This is a comparison within the assigned proposal, not the successor itself.

## Compare two snapshots

1. Identify the baseline and candidate independently: distinct revision labels, source references, coverage, stable node IDs, dependency direction and fingerprint basis. Use comparable supplied fingerprints covering both content and evidence. An ID alone cannot show that the underlying assertion is unchanged. Digest equality is not host verification.
2. Where installed and authorized, use `plan-revision-diff` against its current described schema. Do not fill missing fingerprints with defaults or call a partial export complete. A comparison that cannot run is `UNKNOWN`, not an empty delta.
3. Separate direct changes from downstream effects. A changed fingerprint concerns both snapshots. Trace the consumer of a removed edge on the baseline; trace the consumer of an added edge on the candidate. For each dependent follow one witness tree entirely on its own side. Never splice an old prerequisite to a new consumer to claim a path that existed in neither version.
4. Call a node removed only when it is missing from a complete candidate, and added only when missing from a complete baseline. A partial comparison cannot certify preservation. Keep unmatched IDs and uncertain boundaries visible; ask for the missing scope instead of guessing a rename.
5. Group affected outcomes by the evidence that would settle them. Cite the first changed fact, a same-side path, the exact assertion or seam to revisit and the evidence owner. List what this model does not cover, including undeclared shared writes. Unchanged declared inputs are not permission to skip host-required checks. Only the host establishes currentness, provenance and acceptance.

## Example: the check changed, not the feature

Baseline B and candidate C both declare that export depends on the file writer. The writer's evidence fingerprint changes: C's collision test no longer compares the destination bytes. The export instructions and unrelated help text are identical.

**Review first:** compare the two versions of the writer assertion. In C, follow writer → export and ask the export owner for a collision run showing refusal and unchanged bytes through the public command. One attributable run may answer both questions if it exercises both assertions at the required boundary. A refusal-only pass cannot. Do not request a help-text rewrite on this evidence.

**Negative case:** if help is absent from an incomplete C extract, report “not observed in C,” not “removed.” If B alone contains writer → export and C alone contains export → archive, those two edges cannot prove writer → archive in either snapshot.
