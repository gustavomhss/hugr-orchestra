# CI evidence and reproducible inputs

Work packages keep focused CI. The epic runs the broad suite. The evidence below makes the result precise without changing that cadence.

## Windows Core startup

The full Core shards and focused Windows Core runs check Windows PowerShell and the .NET Framework ACL and serialization APIs before loading Bun tests. Compare that step's duration with the separate fixture directory and file timings in the test log. Each process still creates a private fixture and enforces the production ten-second deadline for each protection operation. A failed readiness check stops the job.

## Installed macOS server coexistence

Dispatch `omni-desktop-smoke` with `mac_startup_only=true` and `mac_owner_run` set to the original successful signed Desktop producer ID. The Intel job verifies the frozen release source and installer, starts the bundled CLI in a disposable profile and launches the app with no sidecar override. The app must use the original server PID, load the project, then quit while the same CLI registration still answers. The observer stops its own server afterward.

Inspect `install.json` and `installed-journey/journey.json` in the `mac-owner` artifact. Record the observer commit separately from the product source. This diagnostic cannot substitute for the clean installation or signed update receipts.

## Dependency installations

The shared Setup Bun action uses `--frozen-lockfile` on a cold install. An installed-tree cache hit also runs a frozen dry-run validation, and both paths require unchanged tracked dependency manifests and lockfiles before tests or builds. A mismatched manifest is a failure on either path.

The installed-tree identity hashes tracked workspace manifests, Bun locks/configuration, npm configuration, patches, repository installer scripts/hooks, the setup action and the actual Bun/Node/Node ABI versions. OS and architecture remain separate cache dimensions. Restored `node_modules` files never enter the key. A postinstall implementation change therefore invalidates the installed tree even if dependencies are unchanged. New installation inputs outside these tracked categories must be added to the identity function before their first use.

Both an empty `install-flags` and explicit `--frozen-lockfile` retain installed-tree cache eligibility. Extra installation flags keep the package download cache but do not reuse an installed tree made with different installation options. `allow-lockfile-update: true` is an explicit opt-out reserved for dependency-update jobs and disables installed-tree caching; ordinary validation and release jobs leave it false. `node-version` selects the Node toolchain and its resolved version participates in the identity.

For a full manual release qualification, including a cold run, the Windows Omni producer seeds a frozen dependency tree before the unit jobs start. The producer and Windows unit jobs use the same Node patch version. A cold run still executes every test and ignores recorded passes and Turbo results. Windows test jobs on that branch can reuse it with an exact installation identity. The test-only key keeps those dependencies separate from the build, signing and publishing workflows. The cache contains no test results.

These checks establish input and dependency graph coherence. They do not claim bit-identical signed binaries or independence from every native compiler and system library supplied by the runner.

## E2E quality and reuse

Every shard records the test IDs, files, titles, executed/skipped counts, actual attempts, flaky outcomes, retried cases and source/run/attempt/shard identity. A retry that ends in a skip still retains its earlier attempt and cannot count as clean. Quality has three values:

| Quality | Meaning | Clean-pass cache | Release qualification |
| --- | --- | --- | --- |
| `clean` | All expected outcomes occurred on the first attempt, with at least one executed test | Eligible after validation | Eligible |
| `unstable` | An expected outcome required a retry | Never | Never |
| `failed` | The run failed, had an unexpected result, lacked an executed test or had an invalid baseline | Never | Never |

The separate `admitted` field is the CI policy decision. A new flake remains `unstable` in its receipt and fails CI. Existing retries remain available for diagnosis. A known non-critical flake may be admitted temporarily through `packages/app-shell/e2e/flaky-baseline.json`; it still has unstable quality. Mark critical tests with Playwright's `@critical` tag: a baseline cannot admit their flakes.

A baseline entry requires the exact test ID from the receipt, a responsible `owner`, a repair `reason`, and an `expiresAt` UTC calendar date within fourteen days. Duplicate IDs, impossible dates, missing ownership and expired entries fail the baseline. Entries do not renew themselves. The committed baseline starts empty.

```json
{
  "schemaVersion": 1,
  "entries": [
    {
      "id": "the-exact-id-from-the-retained-receipt",
      "owner": "@responsible-maintainer",
      "reason": "Tracked repair and why temporary admission is appropriate",
      "expiresAt": "YYYY-MM-DD"
    }
  ]
}
```

The `e2e-stability-<platform>-<shard>of<N>` artifact contains the current qualification identity and its `origin` receipt. A cache hit sets `reused: true`, retains the original source/run/attempt and requires the same input key and shard. The cache validator recomputes counts from individual cases; a `clean` label without matching evidence is rejected. Old marker-only cache entries use a retired key version and cannot qualify.

The full test run retains `test-scope.json` after planning. Release promotion derives the expected platforms and every shard from that artifact, then requires one valid clean receipt per shard on the selected source and full run. Missing, duplicated, stale, unstable or wrongly attributed evidence stops promotion before publishing anything. Rerunning failed jobs may retain successful shards from an earlier attempt of that same run, with each attempt still explicit.

## Release catalog identity

The CLI producer acquires one catalog; Desktop consumes that producer's retained snapshot. Both artifacts bind the catalog SHA256 to source, release version, lockfile SHA256 and Bun version. All target builds verify the provided bytes against the expected digest and refuse release-mode network fallback. `VALIDATION.json.modelsSnapshotSha256` pins the catalog actually approved during candidate validation.

Producer artifacts retain the bytes and manifest for thirty days. Promotion also publishes both as immutable versioned release assets after digest verification. A missing original artifact is a blocked rebuild, not permission to acquire a different catalog under the same candidate identity. Follow the [release procedure](releases.md) for a new reviewed cut or recovery of original bytes.
