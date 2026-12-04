# Windows ARM64 signed distribution qualification

Run `47272481528` used exact source `57f94b8bc660c4e496a50e3e8f3b3b283719a98e` on a
native Windows ARM64 runner. It retained the build and clean-install artifacts before the
full workload and the 10-orphan negative control. [Hosted job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47272481528/job/144838400706)

## Installed-package gate

Node 22.23.5, Bun 1.4.5 and Deno 2.9.6 each passed the clean-install quickstart. The six staged
files matched the native tarball and all three installation receipts. The five binary members
parsed as ARM64 PE, and the Omni binaries imported no dynamic CRT. The three licenses and
`package.json` were present in the package. The hosted NuGet signature and both Authenticode
checks passed for Microsoft ConPTY `1.25.261109001`. The artifact mutation controls passed.
[Staged build](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47272481528/artifacts/15812450688)
· [Tarballs and K9 receipts](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47272481528/artifacts/15811719011)

| Object | SHA-256 |
| --- | --- |
| Staged build ZIP `15812450688` | `f32692f02732bfa12479df99568a763dc7e629a8b850fab5ac7cd056b1b2c75a` |
| Tarballs and K9 ZIP `15811719011` | `4a8f223796b157a8680c53487edc5aab66cdd1485d6b6d660cb99015d8d7b0f6` |
| Canonical main ZIP `15812010749` | `7f63e7c948a5a54a7923288b8d7ef046526593740a1d619eaeaf6a99ea28e722` |
| Native tarball | `e51949da014ff5d0cc680dcd5580f0dc7eeef16e5ecf719d76496b35f0e40794` |
| Main tarball | `cc9b88ffcf98e135a9e7168fe6677f924cea414931e33c29a4d75b411d2ecb12` |

## Original QA and negative control

Both phases failed because `powershell.exe` echoed the submitted command without returning `QA42`
within the original observation window in Rust and TypeScript. The modern `pwsh` and Node REPL
passed in both phases. The run records K8 `NOT_QUALIFIED_QA_FAILED`. The earlier Windows ARM64 K4
PASS remains associated with its `4d5b8b0` package and run.
[Original K4](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688)

| Check | Observed result |
| --- | --- |
| Full | 1,354.174 s, 20 invocations and 249 Omni tasks per language. Legacy PowerShell failed once per language. TypeScript recorded two orphans during that task. |
| Negative | 810.404 s, 20 invocations and 217 Omni tasks per language. Logs contain all ten distinct injected PIDs. The oracle recorded five in Rust and seven in TypeScript, with both excess counts in legacy PowerShell. The raw task records retain counts. |
| Cleanup | The oracle self-control passed in both phases. Zero Omni processes remained after any invocation. |
| K6 | Each language completed 1,000 measured tasks per phase. Host and supervisor handle counts returned to baseline. |
| Custody | All 94 input identities and source trees matched after each phase. All 48 output sizes and SHA-256 hashes matched. |

The retained ZIP `15814198174` has 65 CRC-clean members, 5,645,892 bytes and SHA-256
`37d870c85e403325682deb13a142e3c650357a6af99473b6127ae0ba651d85d2`.
[Original workload and oracle artifacts](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47272481528/artifacts/15814198174)

## Binary comparison with the original Windows K4 packages

I compared the uncompressed members of the earlier native tarballs with `57f94b8`, on ARM64
and x64. The license files, package metadata, `conpty.dll` and `OpenConsole.exe` matched byte
for byte. For each Omni addon, supervisor and service binary, precisely 24 bytes differed.
Eight were in the COFF and debug directory timestamps, and 16 were in the CodeView GUID.
Every byte outside those fields matched. The two package versions retain distinct SHA-256
identities and the K4 verdict stays with its original receipt.
[K4 package matrix](../4d5b8b/package-matrix.md) · [x64 QA package](windows-x64-qa.md) · [PE file format](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#debug-directory-image-only)
