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

## Incremental native preparation

The [verified installation](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49451236285) corresponds to product commit `e9daeb27`. The freshness job compares each integrated tree with this installed baseline and separately measures the new push. Its `genesis-worklist` artifact includes `genesis-plan.json`. The plan tracks changed source blobs, directory membership, changed maintenance notes, indexed bodies, direct keys and downstream consumers. A full revert removes the affected scope from the outstanding set. A push unrelated to outstanding work leaves earlier requests untouched.

The first dev push enabling the preparer includes all outstanding scopes. On subsequent dev pushes, the follow-up job runs only for scopes affected by this push that still differ from the installed baseline. Dispatch the workflow on dev to regenerate requests for all outstanding scopes. Each affected scope is prepared twice in a new worktree with the pinned native runtime. The `genesis-binding-requests` artifact includes the target, prior and new candidate identities, tuple changes and exact review requests. Never treat a prepared candidate as an approval. Retain the installed manifests until two independent decisions cover each changed candidate and the governed publication, activation and readback succeed.

The operator archive is pinned by SHA-256 `626cf549fe05d445e4d17523f65a8bd0a4f6f81fa089fe1ca9b559a7b787f7b1`. Every Tuesday, Genesis operator retention verifies the exact ZIP, rotates it in Actions for 90 days and reads it back with the seed excluded. Consumers verify the inner bytes of the latest valid dev renewal and can fall back to the original artifact `16836757322` until it expires. Run the retention workflow on dev to renew early. Never put a ZIP in Git. If all copies expire or drift, preparation stops. Recover from the private, digest-checked original before enabling a replacement. The installed ZIP cannot serve as an operator mirror. For a private recovery, check out the exact target with full history and run the same preparation from the repository root with the verified installation ZIP. Use Node 24 and Python 3.11 or newer. The work directory must be new and must match the intended binding location. Omit `--previous` to include all outstanding scopes.

```sh
python3 -B modules/atlas/harness/gates/genesis_prepare.py \
  --archive /private/atlas-genesis.zip --work /private/atlas-five
```

Keep the work directory private. Only the JSON files inside its `review` directory are for review. Changed runtime pins, missing inputs, unexpected tuple changes and unstable replay require reconciliation. A replacement baseline needs the verified generation, product commit, capture and archive digests to move together.

## Explicit reviewed transport retirement

A removed source still referenced by an installed transport requires an explicit transport review; a Git documentary tombstone alone never grants replacement or removal. The narrow [S5 Omni retirement record](transport-reviews/s5-omni-retirement.json) binds the pinned prior operator candidate, exact six retired source/input pairs, literal retirement proof and current contextual Fabric consumer sources. Other bound deletions still stop. Preserved historical records are not reconstructed current files, and no replay equivalence is asserted.

For a reviewed feature branch, the existing Atlas Genesis freshness workflow can be dispatched with `prepare_review=true` and `review_previous` set to its full ancestor commit. This runs the same pinned archive preparer twice and uploads only neutral binding requests and impact report, never a publication or activation. The normal PR freshness gate and automatic dev preparation remain unchanged. A fresh exact candidate still requires the existing independent binding decisions and governed activation separately.

### Superseded documentary disposition

The active change-note list has one disposition per source, not an archive of prior stamps. The obsolete Windows qualification row for `.github/workflows/test.yml` at historical blob `ecec142d764e822779caeaea5283b90a866a6195` has been removed from the active list; its exact [historical workflow and rationale](https://github.com/gustavomhss/hugr-orchestra/blob/b83924684f46e0724e7a9c895341057812ceddbf/modules/atlas/docs/genesis-maintenance/updates.json) remain recorded. The historical note for `S5:platform200:a-03` and `S5:platform200:manifest` was:

> The Windows dependency producer and unit jobs pin the same Node release and share frozen dependency files during cold qualification. Test result reuse, time limits and platform ownership remain unchanged. Windows Core checks the PowerShell runtime before both full and focused test preloads. Each real ACL operation retains its deadline and emits separate timing.

This is history, not a current source disposition. The single current `test.yml` row (blob `04dc9a8a0ee343e96403029431fb33ec09039ca2`) retains all its affected keys and its existing rationale. The native preparer continues to require every active disposition to match the current Git tree. This reconciliation does not change the test workflow or any native policy.
