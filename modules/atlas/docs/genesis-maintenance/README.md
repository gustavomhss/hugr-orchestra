# Genesis — incremental Git maintenance

This directory contains the actual Git-maintained documentary delta of the existing Genesis corpus, with the historical Platform200 cut at product commit `a312e9b420305f52d4d2b3a55aec734091214a78` (PR #2018). It does not install, publish or activate a native Genesis generation.

- [Index](index.json): 72 updated bodies, two retained bodies and one structured Platform200 overlay. The 157 author deltas include one P039 update for the Linux test groups. Navigation repairs are excluded from this count. Each entry is tied to its exact Git blob. The other 115 historical nodes are outside this documentary delta and are not newly qualified.
- Historical acceptance remains at [#1764](https://github.com/gustavomhss/hugr-orchestra/pull/1764). Historical claims, holds, reservations and authority limits remain intact. The overlay supplements, rather than replaces, the historical Platform200 inventory.
- Source reconciliation: [CI 49348173766](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49348173766). Native source observation: [CI 49359980403](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49359980403), 1,001/1,063 identical observed input versions, 61 changed and one removed. These are not semantic votes or complete candidate bindings.

- Follow-up #2012: seven existing bodies updated for native search authorization, complete Git-index capture and scoped installed Linux Session recovery. Prior CI receipts remain pinned to their original source. See [docs/audits/launch-isolation-1933.md](https://github.com/gustavomhss/hugr-orchestra/blob/6f21a77a5039e73900bd5bca8b802cd7351b5008/docs/audits/launch-isolation-1933.md).
- [PR #2018](https://github.com/gustavomhss/hugr-orchestra/pull/2018) narrows Desktop guest production to four Omni targets. [P030](documents/s5/platform200-a-02.md) records matrix precedence and [P037](documents/s5/platform200-a-03.md) records the consumer downloads. The overlay refreshes source locations. The earlier S2 account of signing and release authority still applies.

## Navigating the documentary delta

Links within the maintained set open the local bodies. Historical references point to the original Git revisions. The [Platform200 entry](documents/s5/platform200-entry.md) now counts as updated because its navigation changed. Its [original bytes](https://github.com/gustavomhss/hugr-orchestra/blob/0af4bcc4bcfcd4d58c5e45a21c319fe10d47b9f3/modules/atlas/docs/design/genesis-chatgpt-results/20261113-external-platform-200/README.md) remain available. The post-merge evidence links lead directly to the two recorded CI runs. No new review or native acceptance is implied.

## Maintenance after each merge

Read the actual first-parent Git diff, update only materially affected claims, verify against current source and relevant existing CI receipts, and record the new source revision and affected documents. Use focused tests or escalate only for genuine uncertainty. Do not regenerate the whole corpus, manufacture approvals, or treat a document commit as a native activation. Native ownership admission, binding and generation publication remain governed by the installed runtime.

## Source freshness

[Current change notes](updates.json) supplement the indexed bodies, including changes to entries held only in the historical capture. The watch maps come from the five [prepared packages](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49436640551) at `1e0e018be15078dc3e6a04ae7fa6021ed26ec2c2`. They store public Git paths, entry keys and dependency edges. Each file row groups a directory, zero-based entry positions and filenames. The 48 absent selectors remain watched for reintroduction. A membership key tracks names. Newly added members stay watched for content changes until the next capture.

1. Stage your changes and run `python3 modules/atlas/harness/gates/genesis_freshness.py --staged --out /tmp/genesis-worklist.json` from the repository root. The report lists changed paths, their exact Git mode and blob (or deletion), direct documents and downstream consumers. CI checks the integrated tree on PRs, the merge queue and pushes to dev. It uploads the same worklist.
2. Inspect the diff and affected claims. Edit only the affected bodies, pin their staged Git blobs in `index.json` and refresh Platform200 locators when relevant. An entry outside the indexed bodies can carry its incremental correction in the change note. Check downstream consumers for a material effect.
3. In `updates.json`, group related sources with their exact `observed` values. Include every direct key in `documents`. Use `updated` and describe the actual correction, or `retained` and explain why the claims still apply. Replace earlier stamps for the same paths. Remove obsolete dispositions after a full revert to baseline. Restage and rerun. The check verifies provenance and coverage. Reviewers assess the meaning of the notes.
4. When a carrier has an updated transport, run `orchestra genesis refresh <carrier> <previous-candidate.json> <new-candidate.json>` for its affected scope. Keep the installed generation until a replacement is admitted through the existing native path. A passing Git check is documentary evidence only.

The watch maps stay pinned until a new verified capture replaces them. A replacement must reconcile added and removed selectors and recheck outstanding updates. Keep historical approvals, archived payloads and oracle data out of the maps.
