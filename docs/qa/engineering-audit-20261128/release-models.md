# Frozen release model qualification — ENG-08

The real release matrix passed for all **8 CLI release targets**, all **5 Desktop targets**, and a second build of all **8 CLI targets using the retained catalog**. Both CLI assembly jobs passed. The original Desktop workflow failed in its final feed job because workspace dependencies were absent; that failure is preserved. The minimal setup correction then passed a separate feed-only qualification using exactly the original five installer artifacts and their five metadata artifacts.

The three native runs used snapshot `224958f6a04ec4340ce2defa4b5cf247a3d57f74`, version `0.0.0`, with signing and publication disabled. The corrected feed used its separately identified source and did not recompile the installers.

The downloaded catalog and manifest are byte-for-byte identical across the producer, Desktop consumer and CLI rebuild. The complete machine-readable receipts, original artifact identities, per-target package hashes and saved log hashes are in [release-models.json](evidence/release-models.json).

## Runs and source identity

| Phase | Actions run | Workflow conclusion | Actual release targets | Original models artifact |
| --- | --- | --- | --- | --- |
| CLI acquisition | [46221218625](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625) | SUCCESS | 8/8 PASS | [15294012555](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625/artifacts/15294012555) |
| Desktop retained input | [46221529683](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683) | FAILURE | 5/5 PASS | [15293647688](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/artifacts/15293647688) |
| CLI retained rebuild | [46222445257](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257) | SUCCESS | 8/8 PASS | [15294925267](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257/artifacts/15294925267) |
| Corrected feed only | [46225531225](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46225531225) | SUCCESS | Reused the 5 original installer artifacts | Existing retained inputs |

- Production source: [`4efe874edf4d99b3c6ffc703c1078aa92f02f4c5`](https://github.com/gustavomhss/hugr-orchestra/commit/4efe874edf4d99b3c6ffc703c1078aa92f02f4c5), corresponding to local `f48fd76170faf527a630af2bd7c4a3fbf256d6eb` and tree `00d96be5263605d343fd15317ecb315396b393c6`.
- Qualification snapshot: [`224958f6a04ec4340ce2defa4b5cf247a3d57f74`](https://github.com/gustavomhss/hugr-orchestra/commit/224958f6a04ec4340ce2defa4b5cf247a3d57f74), tree `677680271d9cd1a9026425378bdfba235b633e34`.
- Only `.github/workflows/release-cli.yml` and `.github/workflows/release-desktop.yml` differ in the temporary snapshot. The overlays add narrow push triggers and fixed qualification inputs. The original jobs, matrices, build commands, timeouts, signing conditions and model-producer validation remain intact. The canonical `test-ci` workflow and `models-snapshot` action are byte-identical to the source.
- The qualification plan checked the exact parent, parent tree and two-file diff before starting builds. All three refs point to the same commit; subsequent phases supply the original CLI run ID through strictly parsed ref names.
- Corrected feed source: local `a8fe83b9f9c3d31e17398fec7219b5b4f0c2a54a`, remote [`10c1baaf9d20bbd184344d99384e4a24a08b6c3f`](https://github.com/gustavomhss/hugr-orchestra/commit/10c1baaf9d20bbd184344d99384e4a24a08b6c3f); qualification snapshot [`c034c8ccc7c80d954889e8a8a00d11dce98780c0`](https://github.com/gustavomhss/hugr-orchestra/commit/c034c8ccc7c80d954889e8a8a00d11dce98780c0). Its only temporary overlay is the feed-only workflow. The [native workflow patch](evidence/release-models-overlays/native-workflows.patch), [complete feed-only workflow](evidence/release-models-overlays/feed-only.yml) and [feed overlay patch](evidence/release-models-overlays/feed-only.patch) are committed as evidence, preserving their bytes after temporary refs are removed.

The Desktop consumer started after the original `models` job and its retained artifact succeeded, while some native CLI jobs were still running. The existing producer guard permits that dependency: it checks repository, workflow path, exact source SHA and the manifest. The CLI rebuild started after the first CLI workflow, including assembly, completed successfully. No guard was relaxed to change this scheduling.

## Retained input identity

| File | Exact bytes | SHA256 | Comparison |
| --- | ---: | --- | --- |
| `models-api.json` | 6,890,569 | `3d30d9b588dbb5300ac3e37d3bc198df4a327ee136be034db85ff527854aaa1d` | Identical in all three runs |
| `models-inputs.json` | 314 | `b598481ff5fef7940aad4de41625f5ba7932cf89f4e8008b822856c4e294673c` | Identical in all three runs |

The manifest binds `sourceSha=224958f6a04ec4340ce2defa4b5cf247a3d57f74`, version `0.0.0`, Bun `1.3.14` and lockfile SHA256 `64cefe9c4e770ad7c85591bd30f6fab8f406f86cc0c240fd2ddd811b723ad0b9`. The lockfile and Bun identities were also compared with the fixed production source. Each downloaded model ZIP was verified against its original GitHub artifact digest before parsing.

The ZIP containers have separately recorded identities because each consumer uploads a new artifact. Equality was checked on the retained catalog and manifest bytes. The native tar archives also have individual hashes: 8 of the 8 tar hashes differ between the first CLI build and rebuild. This report establishes exact retained inputs and successful rebuilds; it does not assert bit-identical native binaries or archive containers.

## Native CLI compilation and packaging

Every target's real `generate.ts` invocation reported `modelsSnapshotSha256=3d30d9b588dbb5300ac3e37d3bc198df4a327ee136be034db85ff527854aaa1d`. The completed job then compiled and packaged that target, emitted its tar archive hash and uploaded its original artifact. The receipt collector required each digest observation, matching job/run/source identity, package name, upload ID and ZIP digest before admitting the row.

| Release target | Initial build | Retained rebuild | Model input |
| --- | --- | --- | --- |
| `linux-x64-baseline` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625/job/141216334853) | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257/job/141220077589) | Same retained catalog |
| `linux-arm64` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625/job/141216334788) | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257/job/141220077511) | Same retained catalog |
| `darwin-arm64` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625/job/141216334750) | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257/job/141220077585) | Same retained catalog |
| `darwin-x64-baseline` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625/job/141216334738) | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257/job/141220077467) | Same retained catalog |
| `windows-x64-baseline` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625/job/141216334839) | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257/job/141220077505) | Same retained catalog |
| `windows-arm64` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625/job/141216334829) | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257/job/141220077514) | Same retained catalog |
| `linux-x64-baseline-musl` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625/job/141216334746) | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257/job/141220077381) | Same retained catalog |
| `linux-arm64-musl` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625/job/141216334744) | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257/job/141220077385) | Same retained catalog |

Both canonical assembly jobs passed: [initial assembly](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625/job/141218789293) and [rebuild assembly](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257/job/141222319616). They assembled all channels and performed the existing packed Linux and musl version checks. Their `release-assembled` artifact IDs are `15294725857` and `15294539534`. These are the eight targets in the release workflow; the four additional non-release targets exposed by the internal builder are outside this matrix.

## Desktop installers and the Windows handoff

The macOS and Linux installer jobs invoked the actual CLI generator during Desktop prebuild and reported the same retained catalog digest. Windows installer jobs consumed the original artifact from the [same-run Windows/WSL producer](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/job/141219578088). That producer actually compiled `windows-x64-baseline`, `windows-arm64`, `linux-arm64` and `linux-x64-baseline`; all four generator observations matched the retained digest. Each Windows installer log records the matching producer artifact digest and its prebuilt-CLI path, as well as the bound model digest. The Windows rows therefore record this handoff instead of claiming a generator invocation in the installer job.

| Desktop target | Installer job | Original artifact | Catalog path |
| --- | --- | --- | --- |
| `mac-arm64` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/job/141220010857) | [15294836533](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/artifacts/15294836533) | CLI prebuild generator |
| `mac-x64` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/job/141220010846) | [15295520019](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/artifacts/15295520019) | CLI prebuild generator |
| `win-x64` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/job/141220010898) | [15294228886](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/artifacts/15294228886) | Same-run Windows/WSL producer |
| `win-arm64` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/job/141220010859) | [15294214926](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/artifacts/15294214926) | Same-run Windows/WSL producer |
| `linux-x64` | [PASS](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/job/141220010860) | [15294772090](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/artifacts/15294772090) | CLI prebuild generator |

The installer builds used the real `prepare.ts`, `electron-vite` and `electron-builder --publish never` path. Their original artifacts were retained without rebuilding them for the feed correction.

### Original feed failure and focused recovery

The [original feed job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683/job/141225203299) failed with `Cannot find module '@orchestra/script/desktop-feed'` when invoking `finalize-latest-yml.ts`. It installed the Bun executable without installing the repository's workspace dependencies. Production was corrected by replacing that setup step with the common frozen `setup-bun` composite.

The [corrected feed-only job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46225531225/job/141229619593) retained the canonical **20-minute** budget and byte-identical feed/checksum commands. Before downloading, it validated the original producer repository, workflow path and exact SHA; all five original installer jobs had to be successful, and the only original failing job had to be the recorded feed failure. It pinned all ten input artifact IDs, names, digests, sizes and source/run identities, and downloaded by those explicit IDs. Its source helpers are byte-identical to the native snapshot's helpers.

That job passed the existing payload existence, size and SHA512 checks and emitted SHA256 checksums for all **9 installer payloads**: two macOS formats on each architecture, one Windows installer on each architecture, and the three Linux formats. The recovered `release-desktop-feed` artifact `15295238117` was downloaded and digest-verified; its exact checksum list and the runtime producer-verification receipt are retained in the JSON evidence. The original Desktop workflow remains `failure`; the successful feed correction is a separate run.

## Changed endpoints and missing or invalid inputs

[Board R5, job `141213050321`](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220235302/job/141213050321) passed the real generator test `release generation uses retained exact bytes with an unreachable endpoint and refuses missing or changed inputs` within its 77-pass, zero-failure result. That test ran `generate.ts` in actual subprocesses with two distinct unreachable configured endpoints and checked identical output. It also required failures for the absent release snapshot setting, an absent file and a mismatching expected digest.

The generator, model-snapshot helper and generator test blobs are identical between that focused source and this native source; the blob IDs and saved log hash are in `componentNegativeProof`. The endpoint changes and invalid-input cases were separate real component executions. The native matrix consumed the retained artifact and did not mutate the public endpoint during its execution.

## Evidence boundary and retained history

These native receipts qualify ENG-08-A3/A4 for the fixed source above, with the identified feed setup correction qualified separately against the original immutable artifacts. Other later enforcement added to direct-install paths for A1, the subsequent app-shell gates and the `dev818aed` integration have separate focused/full qualification. Native successes are not automatically attributed to those later changes.

The three native runs recorded 1 failed job across the collected attempts: the original Desktop feed failure documented above. Every native target build passed. Earlier focused failures remain in [qualification-runs.json](evidence/qualification-runs.json) and the [audit ledger](README.md); their history is preserved. Large native and installer ZIP identities come from original GitHub artifact metadata corroborated by completed upload logs. The three model ZIPs and the recovered feed ZIP were additionally downloaded and verified locally. Local work only parsed and hashed evidence; all project tests, compiler executions, package builds and runtime checks ran in Actions.
