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

The full workload and negative control are running. The original K4 remains associated with its
earlier `4d5b8b0` package and run. [Original K4](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688)

## Binary comparison with the original Windows K4 packages

I compared the uncompressed members of the earlier native tarballs with `57f94b8`, on ARM64
and x64. The license files, package metadata, `conpty.dll` and `OpenConsole.exe` matched byte
for byte. For each Omni addon, supervisor and service binary, precisely 24 bytes differed.
Eight were in the COFF and debug directory timestamps, and 16 were in the CodeView GUID.
Every byte outside those fields matched. The two package versions retain distinct SHA-256
identities and the K4 verdict stays with its original receipt.
[K4 package matrix](../4d5b8b/package-matrix.md) · [x64 QA package](windows-x64-qa.md) · [PE file format](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#debug-directory-image-only)
