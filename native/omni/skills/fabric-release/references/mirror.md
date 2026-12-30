# Fabric source and the Orchestra copy

Since 2026-12-16, [gustavomhss/hugr-fabric](https://github.com/gustavomhss/hugr-fabric) owns the source,
issues, pull requests, CI and releases. Target `main` for changes. Keep package names and versions in sync
with the [release procedure](../../../RELEASING.md).

## Release evidence

Record the Fabric commit and root tree, CI run and job URLs, package hashes and installed-consumer receipts.
Fabric runs `ci.yml` for PRs, manual checks and `v*` tags. Use its manual `qualification.yml` for Linux and
`release.yml` for native packaging. The protected `publish.yml` workflow requires a separate approval for the
specific candidate. Create a `v<version>` tag in Fabric only with explicit owner approval. Never move an
existing tag. Preserve `v0.1.0` and the nine published packages.

## Downstream updates

Orchestra keeps a copy in `native/omni`. Its `native/omni-source.json` records the Fabric repository, commit
and root tree. Review the update separately in Orchestra. The `fabric-sync.yml` workflow verifies the source
and compares the tree at that path with the Fabric tree. A downstream update is independent of a Fabric release.

If the trees differ, identify the local changes before refreshing the copy. Submit any desired product changes
to Fabric first. Keep consumer-specific adaptations in Orchestra outside the copied tree.

## Historical provenance

Up to `415038b`, the standalone repository held its original history. Orchestra then exported first-parent
changes from `packages/omni` and later `native/omni` into the standalone repository. Those commits retain
their `Orchestra-Commit` trailers. The last exported commit was `0e6fa104bf7da7fc7aadf49b5bd1e9d626efbe6d`.
The Orchestra tag `omni-v0.1.0` and historical receipts document that earlier process. Keep them unchanged.
