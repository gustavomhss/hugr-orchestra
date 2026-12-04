# Windows x64 packages at 2594e89 and 4d5b8b0

The runs built and installed separate Windows x64 packages for version `0.1.0`. The Git comparison
between the measured checkouts contains only `native/omni/qa/src/invoke.rs`.

| Measured source | Repository tree | Omni tree | Workflow SHA | Job |
| --- | --- | --- | --- | --- |
| `4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29` | `7505f8581087f707d691ae76d67b7f2f9f0187f4` | `3e7e0648073e2c1b367ea954ef410ae4736e9dc4` | `493cbd5d17020b48c9b7e6f07fac4f3fb5d7ecd5` | [47245750688 / 144748670344](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/job/144748670344) |
| `2594e892d29aaae6db3f91cbd59d8e5da92dc871` | `7122d8767e5c07501a1992c6a5780ddea7e6436a` | `a0c29f89cb31a3ea0c956aaa540684ab32d895e9` | `2ff1e12f16dfc9f7ee04b808308c44b85410f42a` | [47252753701 / 144772524006](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47252753701/job/144772524006) |

## Original ZIPs and tarballs

| Source | ZIP | SHA-256 |
| --- | --- | --- |
| `4d5b8b0` | [15792168231, canonical main](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792168231) | `ecbc15dfe23320d7e107dfdacba872d0d077282071e7ba83657b5d2f824ed356` |
| `4d5b8b0` | [15792532695, staged build](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792532695) | `1678c54cb455982a92f52eb43e2e1c05bd5036be16dc7da39ed94158367f47df` |
| `4d5b8b0` | [15792013657, npm package and K9 receipts](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688/artifacts/15792013657) | `87a4240cd8746e60dd3e8907eec4b2177ffbe39bf32126217ca4ea98bff5dc2d` |
| `2594e89` | [15802416867, canonical main](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47252753701/artifacts/15802416867) | `7445c7b9c8acedca2ea5a05022d3a1e5a49e784ccc44320d00d35eb2c14b9988` |
| `2594e89` | [15802438316, staged build](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47252753701/artifacts/15802438316) | `e6805123d86bb55a455bcd44de705cb32762688f2bb8d3133a390c7527964eed` |
| `2594e89` | [15803546646, npm package and K9 receipts](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47252753701/artifacts/15803546646) | `91f5ea21ade2a353520e302889519cd9aff7f276e3c47f4019a5abcce96083a5` |

Both canonical ZIPs and both npm ZIPs contain identical `hugr-omni-0.1.0.tgz` bytes. The tarball
is 33,881 bytes with SHA-256 `cc9b88ffcf98e135a9e7168fe6677f924cea414931e33c29a4d75b411d2ecb12`.
Each npm ZIP retains the platform tarball as `tarballs/hugr-omni-win32-x64-msvc-0.1.0.tgz`.

| Source | Platform tarball bytes | Platform tarball SHA-256 |
| --- | ---: | --- |
| `4d5b8b0` | 2,102,919 | `63109e602d0f2b3540ebb23f467fb7fd0b112df91d549468e01e8aebf24fe399` |
| `2594e89` | 2,102,923 | `f9b346f901d1d23ecde23a2f459bd1f665ee87b31e74ce1eb8d937b3a00bf3fd` |

Each staged build proof matches the six relevant tarball members and all three of its own K9 receipts.
Node 22.23.5, Bun 1.4.5 and Deno 2.9.6 passed the clean-install quickstart in both runs. Both proofs
record valid Microsoft ConPTY `1.25.261109001` signatures with the same pinned signer.

## Shipped bytes

Six tarball members are byte-identical across the runs. They are `conpty.dll`, `OpenConsole.exe`,
`LICENSE-APACHE`, `LICENSE-MIT`, `LICENSE-Microsoft-ConPTY.txt` and `package.json`. All nine members
retain the same name, mode, ownership, modification time and size.

| Shipped PE | Bytes | Differing bytes | SHA-256 at 4d5b8b0 | SHA-256 at 2594e89 |
| --- | ---: | ---: | --- | --- |
| `hugr-omni.node` | 2,422,272 | 24 | `16e028ea9728c9e1f3bbef99c6c9f05c426006e42577d226c0cf89d4c3dabb74` | `300a755f557a10d154d277e6a7ddd7b5e16605c4b1bd7670335741e67aa2112f` |
| `hugr-omni-supervisor.exe` | 788,480 | 23 | `433e7acb2850881fa920a588eb7c834d138578fb3edd3b3dd397fe35a013fd59` | `8fed1e52586f8064c1312e2c53dc7c122bd06eaa2afa127e4406ec76f1364cba` |
| `hugr-omni-service.exe` | 360,448 | 23 | `6a786f0945780ab04f96dea8775a54d382a95106280bb6c1e4371154d8f0cfac` | `6ff51ab397d087b71b39fb1a38741ac5effa1c9ae729e6ce4ad41f3469cc700c` |

Every changed offset falls within the COFF timestamp, the timestamps of three PE debug-directory entries
(types 2, 12 and 13), or the CodeView RSDS PDB GUID. Clearing those fields in memory made each complete
PE byte-identical. The entire `.text`, `.data`, `.pdata`, `.fptable` and `.reloc` sections already match
as shipped.

K9, K4 and workload receipts apply to the exact source and unmodified package hashes recorded by their
own run. The normalized comparison establishes where the binary differences occur. The native tarball
hashes identify two distinct shipped packages.
