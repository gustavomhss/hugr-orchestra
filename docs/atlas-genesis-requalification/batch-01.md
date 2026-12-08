# Genesis semantic requalification — batch 01 (review only)

Baseline: 96f273df8a5896e6aef0343b60d5a424ba5e2f66 (PR #1974 merge).
Custody: Actions run 48164631227, artifact 16217123512, ZIP SHA-256 6ca33d8e5caaa0acc85a6451c4abe8a6223ee3131f40cb61cbd350b9c5c1527c. All 190 recovered body digests independently checked against inventory. No archived body was overwritten.

## Focused post-merge review

| Key | Finding | Exact evidence at baseline |
|---|---|---|
| s2.l1.desktop-web | Packaging and cache descriptions omit the new target-specific pinned Genesis companion. Legacy cache remains admissible only for legacy source manifests. | apps/desktop/scripts/cli-staging.ts:128–172; apps/desktop/src/main/cli-install.ts:35–60,88–102,126–128,152–174 |
| platform200:manifest | Preserve historical P033/P037/P112 identities. A fresh 200-entry manifest is needed; do not edit historical inventory. | current blobs fb6dbbca68f52b918cb70b51397e021ee650aa8d, 2e3e57e55b48ec8d876f548384d8854f3e45336a, 0a5e08329fecf93cc7450adde4370241f1f2b173 |
| platform200:a-02 | Beta producer attaches Genesis after CLI export, before upload, with three CLI targets. | .github/workflows/omni-desktop-smoke.yml:99–138 |
| platform200:a-03 | Release producer attaches Genesis after CLI export, before upload, with four CLI targets. No release/signing execution inferred. | .github/workflows/release-desktop.yml:166–207 |
| platform200:a-04 | Nix validates Linux loader for CLI and companion, signs both ad hoc on Darwin, attaches/install/verifies companion. Static validationStatus remains UNVALIDATED. | nix/orchestra.nix:108–146,151–173,193–218 |
| platform200:a-05 | P127 is now a wrapper of packages/script implementation; Nix changes extend loader check to Genesis; desktop.nix diff changes comments only. | nix/scripts/workspace-config.ts:4–16; packages/script/src/workspace-config.ts:4–61; nix/orchestra.nix:108–218; nix/desktop.nix:61–62,88–89 |

## A-05 candidate

The full historical body was retained and a corrected candidate prepared outside the repository. Historical body SHA-256: 09a1ad18a45f4c4d23f7c03d05839cd48860f98370af6e6624fd2ec0df771993. Draft candidate SHA-256: 7ba2b184c1557015ddf752ed6d6badd6e8fac2443032fb68fa118c613ee5890a.

All 16 original source references have current Git blob identities: 13 identical to the historical manifest, three changed and compared against historical sources.

| Changed original path | Current Git blob |
|---|---|
| nix/scripts/workspace-config.ts | 81fe535f0186ee812e2ed9b26e0e3a0f611a2ff3 |
| nix/desktop.nix | e2aabfd7f6f47298673ad3e0dea9762f42742ad6 |
| nix/orchestra.nix | 0a5e08329fecf93cc7450adde4370241f1f2b173 |

Additional implementation source: packages/script/src/workspace-config.ts (2d29d2ffa66c73b2cfc2695dc17a9c82b3d5260b). Historical unchanged sections are carried forward, not claimed independently re-audited. Git blob identity is not a fresh runtime binding.

## Gate state

- 6 focused review records, 1 draft candidate, 184 remaining without focused review in this batch.
- J1 = PENDING and J2 = PENDING for all 190.
- Runtime binding = PENDING, publication = NOT_AUTHORIZED.
- The five other focused reviews are not full-document approvals. No new test execution claimed; #1974's green CI is distribution evidence only.
- This isolated branch is review custody only. Do not merge or activate these records as production knowledge.
