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

## Same-runner QA-C backend comparison

Hosted run `47278411634` used the original TypeScript QA-C driver, default text mode, ordinary
K1 observer and existing step bounds. Each cell received the same staged addon, fixture, native
`powershell.exe` and workload. Stock used a supervisor built without the vendor feature from
`57f94b8`; signed used the exact supervisor bytes from the earlier failing run. An external
bounded trace recorded input, output and terminal replies without hooks in the shell.
[Comparison job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47278411634/job/144857733248)

| Cell | Backend | Command send to `QA42` | PowerShell task |
| --- | --- | ---: | ---: |
| A first | Stock | 483.343 ms | 3,372 ms |
| A second | Signed | 80.641 ms | 378 ms |
| B first | Signed | 83.671 ms | 377 ms |
| B second | Stock | 83.373 ms | 396 ms |

Each cell also completed Ctrl-C, prompt recovery and normal exit. K1 recorded no Omni orphans,
unobserved tasks or remaining processes. Both signed cells answered the primary device-attributes
query. The stock trace did not record that reply. The ZIP has 13 CRC-clean entries and SHA-256
`f8abaf186ccb99d49877917c9bcc92b0521f3b825e22ec9ba2e0bc196c751ceb`.
The passing isolated driver used a PowerShell Actions step. The original failing run used an
Actions Git Bash step with the full workload sequence. The comparison did not reproduce the
failure and leaves the original workload gate open.
[Comparison artifact](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47278411634/artifacts/15813279553)

## Same-runner Actions step shell comparison

Run `47278913908` kept the signed supervisor, addon, QA host, K1, legacy PowerShell executable,
manifest and step deadlines constant. It ran the original TypeScript QA-C in four cells. The
Actions `pwsh` and Git Bash steps selected the environment and parent for the same diagnostic
command. All four traces recorded the same initial command bytes and the signed backend's device
attributes reply. No trace reported truncation or output loss.
[Comparison job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47278913908/job/144859407914)

| Cell | Actions step shell | Original QA-C PowerShell result |
| --- | --- | --- |
| First | PowerShell | PASS, `QA42` at 658.741 ms after send, zero orphans |
| Second | Git Bash | FAIL, echo without `QA42` by the original deadline, two orphan observations |
| Third | Git Bash | FAIL, echo without `QA42` by the original deadline, two orphan observations |
| Fourth | PowerShell | PASS, `QA42` at 89.178 ms after send, zero orphans |

The `pwsh` and Node REPL workload cases passed in all four cells. No recorded Omni process was
left after any invocation. The two Git Bash cases reproduce the terminal failure from the full
run while the native step host produces the required dialogue with the same package. The measured
factor is the step shell and the environment it creates. The control does not isolate an individual
environment variable or process launch attribute. The corrected Windows ARM64 workflow calls the
same QA wrapper from a native PowerShell step with identical gates and budgets.
[Workflow correction](https://github.com/gustavomhss/hugr-orchestra/commit/1abd2024) · [Original QA revalidation](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47279528510)

The original comparison ZIP `15813919002` has 13 CRC-clean members, 10,788 bytes and SHA-256
`3739af9924121067c84991ff92df5089b1674651ef3e0037d30dc48187c426f1`.
[Comparison artifact](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47278913908/artifacts/15813919002)

## Native step revalidation

Run `47279528510` rebuilt the same source and passed the artifact controls and K9 with Node
22.23.5, Bun 1.4.5 and Deno 2.9.6. The new native tarball has 1,974,857 bytes and SHA-256
`1213916017a18598435cc64f69d2e3c71ad826e47f74bc2ffc00574642222e94`. All six declared file hashes
matched the staged files and the installed receipts. The main tarball is byte-identical to the
earlier main tarball. The three rebuilt Omni PE files differ from the preceding build only in
the same 24 timestamp and debug identifier bytes per file. The six other members are identical.
[Staged build](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47279528510/artifacts/15815082919)
· [Tarballs and K9 receipts](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47279528510/artifacts/15815033263)

The original full workload and negative control passed in the native PowerShell step. The two
focused Rust regression tests for the TypeScript injection receipt passed in the same job.
[Hosted job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47279528510/job/144861602513)

| Check | Qualified result |
| --- | --- |
| Full | 20 invocations, 249 Omni tasks per language, zero Omni faults or leftovers. Exit 0 in 1,270.860 s. |
| Negative | 20 invocations, 217 Omni tasks per language. Ten injected orphans observed, five in Rust and five in TypeScript, with zero extra orphans or leftovers. Expected exit 1 in 760.152 s. |
| K6 | Each language completed 1,000 tasks per phase with zero host and supervisor handle growth. |
| Custody | All 94 input identities and both source trees matched after each phase. All 48 output sizes and SHA-256 hashes matched. |

The retained ZIP `15816963134` has 65 CRC-clean members, 5,644,307 bytes and SHA-256
`2e4435520fa5a784fa192658666768aea0a51ab57bf5ebcdbb70dac4d84d8838`.
The QA receipt records K8 `PENDING_SEPARATE_K4`. The original K4 verdict remains associated with
the earlier `4d5b8b0` package and its distinct hashes.
[QA evidence ZIP](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47279528510/artifacts/15816963134)

## Binary comparison with the original Windows K4 packages

I compared the uncompressed members of the earlier native tarballs with `57f94b8`, on ARM64
and x64. The license files, package metadata, `conpty.dll` and `OpenConsole.exe` matched byte
for byte. For each Omni addon, supervisor and service binary, precisely 24 bytes differed.
Eight were in the COFF and debug directory timestamps, and 16 were in the CodeView GUID.
Every byte outside those fields matched. The two package versions retain distinct SHA-256
identities and the K4 verdict stays with its original receipt.
[K4 package matrix](../4d5b8b/package-matrix.md) · [x64 QA package](windows-x64-qa.md) · [PE file format](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#debug-directory-image-only)
