# Omni 0.1.0 distribution evidence at 4d5b8b0

The tarballs were built from `4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29`, repository tree
`7505f8581087f707d691ae76d67b7f2f9f0187f4`, and Omni tree `3e7e0648073e2c1b367ea954ef410ae4736e9dc4`.
All eight target archives retain the same 33,881-byte main tarball. Its package metadata declares all eight
native packages at exactly `0.1.0` and exposes the `omni` bin at `cli/main.cjs`. Native archive members
match the staged build hashes and the installed proof hashes. The package OS, CPU and Linux libc selectors
agree with the target.

| Retained tarball | Bytes | Tarball SHA-256 | Official ZIP |
| --- | ---: | --- | --- |
| `hugr-omni-0.1.0.tgz` | 33,881 | `cc9b88ffcf98e135a9e7168fe6677f924cea414931e33c29a4d75b411d2ecb12` | [macOS canonical](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174/artifacts/15792384625) · [Windows canonical](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792168231) · [Linux copy](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793994543) |
| `hugr-omni-linux-x64-gnu-0.1.0.tgz` | 2,024,300 | `d63867c8b1641d9a7d2684790299997aee8b8322cf66bc7c57062ae6b1b7c93c` | [15793994543](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793994543) |
| `hugr-omni-linux-arm64-gnu-0.1.0.tgz` | 1,978,135 | `8be01d014334788369ec7a58cdf119783905fb1fb8cef0d65212617f9b86585d` | [15794950098](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15794950098) |
| `hugr-omni-linux-x64-musl-0.1.0.tgz` | 2,159,574 | `57a03cb02896f07ac7327d2483fe9e0fad26453c0b2f95478137b26d8f411644` | [15793184364](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793184364) |
| `hugr-omni-linux-arm64-musl-0.1.0.tgz` | 2,139,403 | `b2197df2559115400af8de41b56a1ca8603ca78650e9ac3cfc19e6d2bf7dca33` | [15793967201](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793967201) |
| `hugr-omni-win32-x64-msvc-0.1.0.tgz` | 2,102,919 | `63109e602d0f2b3540ebb23f467fb7fd0b112df91d549468e01e8aebf24fe399` | [15792013657](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792013657) |
| `hugr-omni-win32-arm64-msvc-0.1.0.tgz` | 1,974,858 | `e789f6fdbe1811338b6b0bf1a76bc9dc3d9eb0daf1a47e5ca8ae851bed40f242` | [15792129496](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792129496) |
| `hugr-omni-darwin-x64-0.1.0.tgz` | 1,580,053 | `d9f6ae025f9932c493a14cf07d397223540b179f3f6ef596c4c6fdd23b2ab4f1` | [15797715073](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174/artifacts/15797715073) |
| `hugr-omni-darwin-arm64-0.1.0.tgz` | 1,545,145 | `db13218694bd3dec5a59b249c0b4b93a04679e660040f8b89fa3149fd2cfa9d1` | [15794283953](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174/artifacts/15794283953) |

The native archives use `tarballs/<filename>` and `proofs/<target>-<runtime>.json`. The Linux ZIPs use
the same member paths under `dist/npm/`. The canonical native ZIPs retain the main tarball at the ZIP root.

## Installed K9 receipts

Each runtime link opens the ZIP containing the corresponding JSON receipt under the path above. A link
in a runtime column indicates a clean-install quickstart tied to the exact main and native tarball hashes.

| Target | Node | Bun | Deno |
| --- | --- | --- | --- |
| `linux-x64-gnu` | [Node 22.23.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793994543) | [Bun 1.4.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793994543) | [Deno 2.9.6](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793994543) |
| `linux-arm64-gnu` | [Node 22.23.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15794950098) | [Bun 1.4.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15794950098) | [Deno 2.9.6](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15794950098) |
| `linux-x64-musl` | [Node 22.23.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793184364) | [Bun 1.4.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793184364) | — |
| `linux-arm64-musl` | [Node 22.23.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793967201) | [Bun 1.4.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793967201) | — |
| `win32-x64-msvc` | [Node 22.23.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792013657) | [Bun 1.4.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792013657) | [Deno 2.9.6](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792013657) |
| `win32-arm64-msvc` | [Node 22.23.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792129496) | [Bun 1.4.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792129496) | [Deno 2.9.6](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792129496) |
| `darwin-x64` | [Node 22.23.2](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174/artifacts/15797715073) | [Bun 1.4.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174/artifacts/15797715073) | [Deno 2.9.6](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174/artifacts/15797715073) |
| `darwin-arm64` | [Node 22.23.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174/artifacts/15794283953) | [Bun 1.4.5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174/artifacts/15794283953) | [Deno 2.9.6](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174/artifacts/15794283953) |

## Native source contracts and hardening

All four source jobs checked out `4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29` under workflow SHA
`a4ba1761c7948ee3d6f4258fd1ff1c6928ad875b` and completed successfully. The Rust contract runner passed
in all four jobs. Each executed 19 idioms per runtime on Node 22, Node 24, Bun and Deno, and 11 hardening
checks each on Node 22 and Bun. The Windows C-ENV-01 case for the matching CPU passed in each of the four
TypeScript runtime suites. The ARM64 adendo remains specific to `C-ENV-01.windows-clean-arm64`.
[Native source run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247619668)

| Source target | Job | Verdict | Contract cases per TS runtime | Windows C-ENV-01 | Raw job log SHA-256 |
| --- | --- | --- | ---: | --- | --- |
| macOS ARM64 | [144754817574](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247619668/job/144754817574) | PASS | 38 | — | `d1d1eb4490716cdc8ec354dc2a3e00a8db74dea70d6bc9095eb9a943113ced8f` |
| macOS x64 | [144754817144](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247619668/job/144754817144) | PASS | 38 | — | `97789f7f339ea87975ad9570df54e66c32b38b6ab259f5268274557f93e41e29` |
| Windows ARM64 | [144754817632](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247619668/job/144754817632) | PASS | 41 | `C-ENV-01.windows-clean-arm64` | `c33007e020ecb69a21255c496720155836bc5c8aaa0d58c2275a863e11659104` |
| Windows x64 | [144754817559](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247619668/job/144754817559) | PASS | 41 | `C-ENV-01.windows-clean-x64` | `7fc118604a9a62a0874bfc47a6c38dd65db5575475a50e2a750474287c9c9ea3` |

## Qualification scope

- Linux x64 glibc passed the original K4 and the full and negative workloads. The other three Linux lanes
  passed source contracts and the installed SDK gates. The two musl lanes cover Node and Bun.
  [Linux run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541) · [Full and negative Linux QA](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15792863524)
- Windows x64 and ARM64 passed signed K9 and the original K4. The K4 receipts are retained. The workflow
  ended in a duplicate artifact upload error after producing the receipts. Full Windows QA uses a separate
  workflow. [Windows run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688) · [x64 K4](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15794388323) · [ARM64 K4](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792568022)
- Both macOS jobs passed K9 on the retained packages. The macOS packaging workflow ran K9 for both native
  CPUs. [macOS run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174)

The Linux registry observation recorded HTTP 404 for all nine public package names. Publisher authority and
name ownership are `NOT_VERIFIED`. [Registry receipt](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541/artifacts/15793777151)
