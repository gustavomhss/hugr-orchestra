# macOS Darwin spawn action attribution at 4d5b8b

**macOS K4 remains open on arm64 and x64.** The controlled measurements found no change that preserves
the launch contract and recovers the historical Rust PID deficits. This run did not execute original K4.

## Evidence identity

[Diagnostic run 47262419433](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262419433)
built the fixture from `4d5b8b0047da8d0fbb00b9ce0d61837d0c897a29` and the diagnostic from
`76040c06657add36909af6564bb5a6d83ae7d809` under workflow SHA
`7713e32f050b8bb8c781c012db2d8bdca73184e8`. Both jobs passed on native Darwin 24.6.0.
The downloaded ZIP digests matched GitHub. The archived pre- and post-run fixture and diagnostic
hash manifests matched byte for byte. Each ZIP retains `identity.txt`, `before.sha256`,
`after.sha256` and the raw `posix-spawn.csv`.

| Target | Diagnostic job | Official ZIP | ZIP SHA-256 |
| --- | --- | --- | --- |
| macOS arm64 | [144804843690](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262419433/job/144804843690) | [15807316867](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262419433/artifacts/15807316867) | `5cb87807d8141ea5bcf479d76bd11711c122a84b13ae054c874c38b1ae7831da` |
| macOS x64 | [144804843358](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262419433/job/144804843358) | [15807277013](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47262419433/artifacts/15807277013) | `7589388037a5510e784b654c559f2d4cc2339d9303c29756a86abd39f0af05cc` |

## Paired measurements

Each architecture retained 864 timed calls and ten semantic controls. The nine comparisons each contain
48 alternating pairs with the same release fixture, `exit=0` argument, inherited environment and final
working directory. Every timed row has a positive PID, zero spawn errno, natural exit status zero and
the expected empty stdout and stderr. Eight warm pairs per comparison remain in the CSV. The medians
below use the 40 other pairs. Each value is the median of the per-pair difference from the full action
set, in microseconds. Positive values indicate time saved. Total includes preparation, the
`posix_spawn` call and parent descriptor restoration.

| Comparison | arm64 call | arm64 total | x64 call | x64 total |
| --- | ---: | ---: | ---: | ---: |
| Narrow signal reset set | −3.0 | −4.0 | −8.5 | −8.0 |
| Inherited working directory | +1.5 | +2.0 | +31.5 | +32.0 |
| Open stdin in parent | +3.5 | −10.5 | +18.0 | −2.5 |
| Inherited stdout | −7.0 | −9.0 | 0.0 | −6.5 |
| Inherited stderr | −3.0 | −6.0 | −7.0 | −13.0 |
| Omit `POSIX_SPAWN_SETSIGDEF` | 0.0 | −1.0 | −31.5 | −31.5 |
| Omit `POSIX_SPAWN_SETSIGMASK` | +2.5 | +5.0 | −5.5 | −6.0 |
| Omit `POSIX_SPAWN_SETSID` | +4.0 | +4.0 | −4.0 | −3.5 |
| Omit `POSIX_SPAWN_CLOEXEC_DEFAULT` | +9.0 | +9.0 | −19.0 | −21.0 |

The working-directory comparison deliberately holds the parent in the requested directory. Inheriting it
would bypass resolution of the requested path during spawn. Its total savings had an interquartile range
of −36.75 to +48.50 µs on arm64 and −43.00 to +237.25 µs on x64. The x64 order-specific medians were
−16.5 and +43.0 µs. Opening stdin in the parent moved cost into setup and restoration.

All four flag-removal controls triggered their expected semantic difference in the inspection child.
They respectively retained ignored signal dispositions, kept a signal blocked, inherited the parent
session, or exposed an inheritable descriptor. Those flags remain required. The narrow reset set
preserved the observed child semantics and saved no time on either architecture.

## Qualification scope

The historical original K4 at `d2ba7be2a7022038f112aa99ae3d1a701f1a7c5e` exceeded the Rust PID
limits by 110.542 µs on arm64 and 157.208 µs on x64. Node PID also exceeded its arm64 limit
by 148.292 µs. Round-trip limits passed for both languages on both architectures. This control
does not supply a K4 verdict on `4d5b8b`. [Original macOS K4 receipts](../d2ba7be/README.md#original-k4)

The exact `4d5b8b` native package run passed installed K9 quickstarts with Node, Bun and Deno on both
macOS architectures, with the retained installed binary and tarball identities. That evidence covers
the retained packages and those quickstarts. Apple distribution signing and notarization are recorded
as a separate owner-run requirement. The Darwin diagnostic used its own fixture and executable, and no
macOS K4 qualification follows from either passing run.
[Exact macOS packaging and K9](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174)
· [Package identities](package-matrix.md#installed-k9-receipts)
· [Signing and notarization scope](../../../../orchestra-integration.md)
