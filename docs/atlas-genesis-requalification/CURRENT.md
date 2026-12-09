# Genesis recovery — current execution state

Supersedes blanket fresh review and the manual Platform200-only queue. Preserve earlier evidence and original bodies; use the incremental worklist as the current routing source.

- Product baseline: 96f273df8a5896e6aef0343b60d5a424ba5e2f66.
- Exact recovered body-set SHA-256: 21a6e37d3ca6c427405b77f012f4d2b35a557ac2cb8eb8b625ac848b282d3682 (190 bodies).
- Incremental collector and workflow head: 06a40c8552b19eade4a5f843435f7a472e921fd5.
- Successful Linux CI: https://github.com/gustavomhss/hugr-orchestra/actions/runs/48199590248.
- Artifact: 16236210478, genesis-incremental-review, ZIP SHA-256 9f997a50ff53a3a0c99c80a96407bc582315c43330a16f9ee6393f28a7d56d4a.
- Archive files: summary.json, source-worklist.json, document-worklist.json.

## Verified routing

18 preserve-body candidates, 151 delta-only review, 21 custody/dependency check. All 190 body identities match the original native packages. Exact referenced historical receipt bytes are available for 181 documents; nine S5 documents have incomplete receipt custody. 39 documents have at least two structured exact semantic PASS matches; this is a diagnostic, not proof of independent judges or review scope.

Current source/reference counts: 4,500 identical; 1,966 changed/unbound; 63 missing current source paths; 77 exact Git relocation candidates; 198 exact historical references; 442 historical custody pending. Source groups: 951 changed, 36 missing, 22 relocation candidates, 44 exact historical, 220 historical custody pending. These groups deduplicate path, original/current digest and status across consumers.

## Acceptance method

1. For preservation candidates, establish the original reviewers, exact accepted body identity, scope, and dependency applicability. Carry forward the original semantic acceptance only where its evidence is sufficient; do not manufacture new votes.
2. For a relocation, verify successor bytes and path-dependent meaning before updating current references; retain historical citations unchanged.
3. Review a shared source delta once, then assess only the affected claims in each dependent body. Preserve unaffected original content and its supported scope.
4. Missing historical evidence is a custody task, not by itself a reason to rewrite current product claims. Distinguish unresolved source/authority, membership and build dependencies from navigation.
5. Request independent delta judgments where necessary. Fresh exact native runtime binding, publication, consumer verification and activation remain separate and mandatory.

No new semantic PASS, production tests, runtime binding, activation or merge is claimed. Do not overwrite the original corpus or the historical approvals. Use the successful run artifact to resume; rerun against a changed product baseline rather than silently inheriting the previous current-source comparison.
