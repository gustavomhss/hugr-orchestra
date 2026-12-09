# Genesis requalification — batch 02: Platform200 and Desktop distribution

**Review baseline:** `96f273df8a5896e6aef0343b60d5a424ba5e2f66`.  
**Original body inventory:** run 48164631227, artifact 16217123512.  
**Status:** correction proposals and identity reconciliation only. All J1/J2 judgments and runtime binding remain pending. These records are not publishable Genesis bodies.

## 1. Population reconciliation

The historical 200 assigned paths are preserved. The three current-tree shards were combined and sorted; the ordered path digest matches the original manifest (`87b27e391d91a7371e5266ecbda370576032b7e125467d0a744b0585dea40e6f`). The ordered historical Git hash list was independently checked against the archived manifest (`b878928575711941fb8defc30a9ed9face5b10ef328ad75d863742fe2763faa3`). See [full reconciliation](platform200-tree-reconciliation.json).

- 135 identical Git objects and modes.
- 64 changed Git objects or modes.
- 1 absent at its assigned path; relocation verified below.
- No identity-only result is a semantic judgment, and the current-tree shards do not claim new SHA-256 byte capture.

### P150: confirmed relocation, not deleted knowledge

Original path: `packages/script/test/resource-paths.test.ts`, blob `414e49fddad99a401f4d703957dfb364b780368f` at historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`.

Current path: `apps/desktop/scripts/resource-paths.test.ts`, blob `ff823ff548259531c708a2c3737eec4890b88023` at the review baseline. Both complete connector captures were compared: replacing only the old relative import with `./resource-paths.ts` yields exact equality of returned text. The test still asserts resolution of resources from a relocated module registry. Implementation `apps/desktop/scripts/resource-paths.ts` (blob `0f7fdda3d1000df99a651c0c54fcecdab36ceb64`) delegates to `WorkspacePaths` for module/domain paths. This is static source evidence, not a fresh test result.

Preserve the P150 historical assignment; record the new path as a proposed successor, requiring fresh byte binding. The original reconciliation correctly reports one missing assigned path. The successor is not a 201st historical entry.

## 2. Targeted correction proposals

The following are replacement sections for the specifically identified historical claims. They do **not** transfer the full original bodies to the new baseline. Unreviewed historical text and citations stay historical. For each proposal the original body digest is preserved in batch-01.md or the impact worklist. Revisions must be reviewed and bound as a whole before admission.

### s2.l1.desktop-web — section 8, executable resources

At the current baseline, Desktop stages a target-specific Genesis companion alongside the owned CLI. The staging implementation refuses a missing or modified prebuilt companion, copies it to the target directory, invokes the applicable signing hook, then binds the resulting SHA-256 in the parent CLI manifest and the companion manifest. It verifies both artifacts. Packaged cache admission compares the cached Genesis pin to the source pin, rechecks the companion on cache hits, and stages and verifies it before publishing a cache entry. The legacy branch still accepts a legacy source manifest without a companion pin; that is not a waiver for a current source distribution.

The generation reader is a distinct lifecycle boundary: managed generation installation retains a private reader and validates its exact digest. The existing unsigned Linux packaged test at the #1974 head demonstrated a synthetic five-store installation and reads after transport removal and relocation, with tampered reader bytes refused; it did not exercise production Genesis approvals, and cannot establish equivalent behavior for every platform or signed release.

Evidence at the current baseline:
- `apps/desktop/scripts/cli-staging.ts` (7b39803a99088219fbf47eafa827c11c04e31434), lines 128–172.
- `apps/desktop/src/main/cli-install.ts` (e472ac7ba3f41a620661c8c33249bfd96aeb8a60), lines 35–60, 88–102, 126–128, 152–174.
- `packages/core/src/atlas-genesis-reader.ts` (2ed7224a11ece62a1bdb7f406231115e7a4cbdeb), lines 5–32.
- Historical execution evidence: run 48183693855, receipt 16228286763, exact PR head ea6c65823f6f3b70351519a945f5d22312f9eaee.

Only section 8's packaging/cache claims are amended; the remaining 148 original direct references are not fully requalified.

### platform200:a-02 — P033, unsigned Desktop smoke

At the current baseline, the manual smoke workflow has a default packaged application lane and distinct Lucy-skills, Lean-native and Activity Monitor modes. The ordinary Linux prebuilt producer restores required supervisor execute modes, builds three CLI targets (Windows x64, Linux ARM64 and Linux x64), exports the existing CLI artifact contract, attaches target-specific Genesis companions and includes them with tree-sitter, ripgrep and Omni in the Windows handoff. Only Windows sets the prebuilt-directory override. The ordinary smoke matrix selects Ubuntu, Windows and macOS unless the Windows Activity Monitor option selects Windows alone. The actual unsigned package is built before conditional Lucy, lifecycle, ripgrep and distributable checks. Independent mode-specific jobs and Windows artifact reuse mean that a green run is not necessarily evidence that all these modes ran. The workflow's dispatch declaration and individual conditions, not its name or historical comments, determine scope. No signing, publishing, or fresh run is asserted.

Evidence: `.github/workflows/omni-desktop-smoke.yml` (fb6dbbca68f52b918cb70b51397e021ee650aa8d), lines 3–65, 99–138, 140–260, 263–315, 384–420. The attachment producer `apps/cli/script/attach-genesis-artifacts.ts` (6b20fb1d985f6b17b2cf16c8b040c9f1e620e1e8), lines 9–71, validates exact version/build identity and manifest digest and verifies the companion after attachment. Other changed A-02 source IDs remain open.

### platform200:a-03 — P037, release Desktop

**Material contract change:** the old claim that release-desktop publishes versioned releases and updates desktop-latest is obsolete. The current workflow is build-only; publish=true is deprecated and explicitly refused by the plan job. A full release candidate requires a positive CLI source-run identifier for the retained models snapshot. A macOS-only update-proof mode is separately gated by signing and version checks. The plan selects the five full-release Desktop OS/architecture rows or just the two macOS rows for that proof. The full-build Linux producer builds four CLI targets, attaches Genesis after the standalone export and retains companion directories in the prebuilt artifact; macOS update-proof mode does not require that producer to succeed. The build consumes the retained models snapshot, separates unsigned from signed builds, and verifies platform signatures when applicable. It collects installers and per-target feed files. The feed job assembles and validates metadata and payload checksums, with macOS-only or full feed expectations, and uploads artifacts. There is no publishing job in this workflow.

Publication authority is instead assigned to `release-promote.yml`: its admission requires the frozen source, successful matching CLI, Desktop, distribution qualification and full test runs, and a validated receipt. Its publishing flag defaults to false. Static inspection of these gates does not prove that an actual release was promoted or that every delegated check passed.

Evidence:
- `.github/workflows/release-desktop.yml` (2e3e57e55b48ec8d876f548384d8854f3e45336a), lines 3–104 (build-only contract and admission), 166–207 (producer), 209–236 (matrix and signing), 459–518 (signature and evidence retention), 520–575 (feed; workflow ends).
- `.github/workflows/release-promote.yml` (e43994ff61b174edf217b531ac3fd5eb22e22679), lines 1–85 (declared promotion inputs and source/run/receipt gates). It is a new supporting source outside the frozen P200 assignment. Do not silently expand the historical population.
- Attachment producer as in P033.

Remaining changed A-03 source IDs require review, especially release-cli, distribution-bundle and test orchestration.

### platform200:a-04 — P112, Nix CLI derivation

The current derivation keeps the native CLI and its Genesis companion together. Linux checks interpreter, RPATH and DT_NEEDED for both compiled executables against the native compiler/linker, refusing failed read queries. Darwin ad-hoc signs both before export. Installation first performs the existing CLI export, attaches the companion manifest and payload, and installs the standalone reader next to the CLI for its consumer contract. The install check verifies the artifact version, the pinned Genesis companion and the tree-sitter bundles, alongside schema and Omni comparisons. Published executables remain unmodified by stripping or ELF patching. The passthru `cliArtifacts` still exposes the producer to Desktop and `validationStatus` still explicitly says UNVALIDATED. The green #1974 Nix toolchain matrix (run 48183693921) is scoped run evidence; it must not be turned into a claim of universal Nix distribution or signed Desktop release readiness.

Evidence: `nix/orchestra.nix` (0a5e08329fecf93cc7450adde4370241f1f2b173), lines 108–146, 151–178, 193–218. Related P110 and P127 corrections appear in batch-01; all other changed A-04 source IDs remain pending.

### platform200:a-05 — retained earlier correction

The batch-01 candidate already addresses the three changed references P110, P112 and P127 and the added canonical implementation `packages/script/src/workspace-config.ts`. The historical A-05 body remains intact; its carried-forward sections were not independently semantically requalified. The complete identity reconciliation agrees with the three changed source IDs.

## 3. Review boundaries

This batch completes the assigned-path identity reconciliation and the targeted post-#1974 correction proposals, not semantic requalification of six complete documents. The manifest requires fresh byte capture for changed/new sources and explicit successor binding for P150. The impact worklist identifies 22 archived bodies that cite these 65 Platform200 entries; unrelated documents still require their own review. No production facts, skills, store bindings, approvals or release metadata were altered. No new product tests or CI run were executed. No merge or activation is authorized by these records.
