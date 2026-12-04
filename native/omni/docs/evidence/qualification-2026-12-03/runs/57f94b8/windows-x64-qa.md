# Original Windows x64 QA and negative orphan control

The original full workload and negative control both passed on exact QA source
`57f94b8bc660c4e496a50e3e8f3b3b283719a98e` with its own signed Windows x64 package.
Two focused Rust regressions for the injection receipt passed in the same job.
[Hosted job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262049639/job/144803741817)

| Check | Qualified result |
| --- | --- |
| Full | 20 invocations, 249 Omni tasks per language, zero Omni faults or leftovers. Exit 0 in 1,021.248 s. |
| Negative | 20 invocations, 217 Omni tasks per language, ten distinct injected PIDs observed, five in Rust and five in TypeScript, with zero extra orphans or leftovers. Expected exit 1 in 575.801 s. |
| K6 | Each language completed 1,000 tasks per phase with zero host and supervisor handle growth. |
| Custody | All 94 input identities matched before and after both phases. All 48 phase output sizes and SHA-256 digests matched. |

The [retained ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262049639/artifacts/15808337196)
has 65 CRC-clean members and SHA-256 `687ad84f6124768b23fe8b673193068bf253cd4e544f71eb61130eca87e25a3b`.
The [manifest](windows-x64-qa-manifest.json) binds both phases and all ZIP members. The final package
receipt contains the exact native tarball SHA-256
`8dad63127b5860ada0d1a14108ca3131d42f8ee9748b0c8c50ccb2e7574df3fe`.

This QA run used the unchanged `--no-k4` phase flags and reports K8 as `PENDING_SEPARATE_K4`.
The original Windows K4 receipt retains its earlier `4d5b8b0` artifact identity.
[Original K4](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688)
