# Atlas native Desktop delivery

## Mandate and frozen scope

The owner corrected the Linux-only delivery: **“Tem que fazer direito, nao e so linux nao.”** This authorizes native
CI on the supported Desktop platforms and supersedes the earlier Linux-only execution restriction for this campaign.
It does not authorize changing the owner's installed application or data, publishing a stable release, changing an
update feed, creating a release tag, or publishing npm packages.

Baseline: `e1490d9c0f2a6244ee10677322253d672d43861c`, tree
`fd766099a9b301f0e22745fc61d01edf09447468`. Work uses the isolated `atlas-platform-delivery` branch/worktree.
Source changes, including a necessary native-runtime correction, will be frozen into a new candidate before execution.
Every required cell must consume that exact candidate source/tree. The previously qualified Linux candidate
`d8996210286c2af4351dcdee451775a27f63a8de` and its original receipts remain historical; they fill no cell here.

All application execution, tests, typechecks and builds run in GitHub Actions. Local work is limited to source edits,
Git operations, retained-data inspection and artifact custody. Remote GitHub mutations use the GitHub connector.
Independent review approves this contract before implementation and decides qualification from original results.

## Required matrix

The source of truth is the baseline's `release-desktop.yml` and `electron-builder.config.ts`, confirmed against the
current GitHub-hosted runner reference. The matrix contains five native platform/architecture targets and nine
distribution-format cells:

| Target | Native host | Required artifact consumers |
| --- | --- | --- |
| macOS Intel / x64 | `macos-15-intel` | DMG installation; ZIP installation |
| macOS Apple Silicon / arm64 | `macos-15` | DMG installation; ZIP installation |
| Windows x64 | `windows-2022` | NSIS installer |
| Windows ARM64 | `windows-11-arm` | NSIS installer |
| Linux x64 | `ubuntu-24.04` for AppImage/DEB; identified RPM-compatible x64 environment for RPM | AppImage runtime; DEB installation; RPM installation |

Linux ARM64 is a CLI/WSL guest target in the existing release graph, not a sixth Desktop target. Windows bundles
the original native CLI and its Linux guest CLIs; those resources retain their own exact source/architecture receipts.
An emulated x64 process on ARM cannot qualify the ARM64 cell. Each job records the actual OS version, CPU architecture,
runtime architecture and source identity rather than inferring them from a runner label.
Each distribution-format cell starts with a fresh profile and store. Reuse is permitted only between that cell's
first launch and its own close/reopen generation; no state is shared between DMG and ZIP or other format consumers.

## Acceptance criteria

| ID | Required evidence |
| --- | --- |
| N1 — complete native matrix | All nine cells execute on their matching native OS/architecture or the declared native Linux RPM environment. Every cell has a final structured result; missing, skipped, cancelled, unsigned or failed trust states cannot be relabeled successful. Functional and platform-trust verdicts remain separate. |
| N2 — one reproducible candidate | One frozen source/tree, explicit beta version and single retained models snapshot bind all producers and consumers. Record lock/Bun/Node, native inputs, transformations, final payload inventory and installer hashes. Build through canonical staging/resource/fuse checks and beta configuration with `publish:null`. Never stamp tracked source files to hide build changes. |
| N3 — consume the distributed artifact | Install or open each final artifact through its real supported mechanism, then run its installed payload outside the build output. DMG and ZIP have separate consumers; NSIS must install; AppImage must execute its own runtime; DEB/RPM must be accepted by the corresponding package manager with dependencies satisfied. An extracted `--dir`, `alien`, `--nodeps`, or a different executable does not qualify installation. |
| N4 — isolated native lifecycle | Use fresh disposable CI users/machines and record effective native Electron profile, Core/config/cache/DB paths, integration changes, actual executable/resources and backend hash. Refuse a pre-existing unrelated profile. Preserve production security fuses, sandbox behavior and disk persistence; no owner credentials, onboarding/smoke hooks or in-memory DB. Normal Quit must terminate the actual main/backend identities; cleanup kills never count as success. |
| N5 — real preparation and code exploration | Use the complete identified `@atlas/contracts` package and original relative base configuration, with exact Git bytes on every OS. Real UI preparation must report installed, index ran, exit zero and expected documents/catalog/edge. Map and List must expose the same actual object. Windows ARM64 must acquire and run its own pinned native Node; neither host Node, an emulated x64 runtime nor a preloaded index can substitute. |
| N6 — persisted fact, source and reopen | Preserve the previous strong identity checks: declared controlled T2 admission; unique fact row/key/content hash/full revision; exact displayed representation; recorded reference versus exact current-file bytes; return and focus. Normal close, fresh main/backend processes and reopen use the same installed artifact/profile/project/store without reinstall, rebuild, reseed or mutating harness calls. The exact project/catalog/fact/source and original store fingerprints must persist. |
| N7 — original custody for every attempt | Preserve installer bytes, build and installation receipts, original job/app logs, screenshots and responses. Retain raw SCIP, native projection and the controlled fact's authorized CAS/blob bytes in addition to hashes; these contain only the disposable corpus. Record redaction/export custody and never export credentials or an unrestricted private profile. Keep every failed attempt and zero automatic test retries. |
| N8 — platform trust is observed | Use the existing signing mechanism when configured and authorized. Record signing identity/verification and the actual Gatekeeper/notarization/stapling or Authenticode outcomes on the final consumed bytes. A functional unsigned run remains explicitly limited and cannot become signed/trusted delivery evidence. Do not remove quarantine, disable Gatekeeper/SmartScreen or bypass signature checks to turn failure into PASS. Valid Authenticode does not establish SmartScreen reputation for a new hash. |
| N9 — independent decision and integration | Change-scoped product/instrument types, tests and guards run in CI. `fail-fast:false` retains all matrix outcomes. Aggregate functional qualification requires all nine functional cells at the same candidate identity; trusted-distribution approval additionally requires the applicable trust checks. Review originals independently before merge and artifact delivery. Bind the integrated source accurately if concurrent work changes the merge tree; do not transfer a candidate's runtime result to a different tree. |

## Installer and process rules

- **macOS DMG:** mount read-only, copy the `.app` with metadata/symlinks intact to an exclusive installation path,
  unmount, and execute that installed bundle. **ZIP:** extract with the native preserving tool into its own exclusive
  installation path and run it. Retain each artifact's manifest, final bundle identity and signature state.
- **Windows NSIS:** run the original installer, await its exit and prove the installed path and inventory. Preserve
  CRC checks and the existing ARM64 `BCJ` packaging workaround. Prevent a silent install from creating an uncontrolled
  first launch; record native registration/shortcut changes in the disposable VM.
- **Linux AppImage:** use FUSE and the AppImage runtime in the normal cell. Identify the launcher and the mounted
  payload separately and bind the running Electron/CLI bytes to the delivered artifact. An extract-and-run diagnostic
  must be labeled as that alternate mode and cannot silently fill the normal-runtime cell.
- **DEB/RPM:** install using the real package manager in a compatible identified distribution and launch the registered
  executable. RPM qualification must identify its native x64 image/digest and installed dependencies; forcing an RPM
  into Ubuntu does not establish this criterion. The GUI and indexer run as an ordinary user with the sandbox intact.
- Electron's native `appData` determines its profile on macOS/Windows. A supplied `--user-data-dir` is insufficient
  because the product sets `userData` itself. Check the effective beta profile is absent before first launch and keep
  that profile for the second generation. Never repurpose `HOME` or use `ORCHESTRA_TEST_ONBOARDING` to obtain isolation.
- On macOS, closing the final window deliberately leaves the app alive. Request normal application Quit through the
  native application API bound to the observed instance, and then prove exit. Linux/Windows may keep the existing
  production window-close action. No new product shutdown hook is added for the test.
- Process observations retain PID plus birth identity, parent relationships, executable and termination state with
  native OS facilities. Access errors and unknown observations are not evidence of death. An AppImage wrapper PID is
  not automatically the Electron main PID. Revalidate ownership before emergency cleanup.

## Windows ARM64 runtime correction

The baseline's `BackendToolkitTarget.detect()` rejects Windows ARM64. Atlas asks that engine-target service before
acquiring Node, and the Node manifest has no ARM64 Windows artifact. Merely installing the Desktop does not resolve
this: the native Set up Atlas journey would return `index.ran=false`.

The correction must add genuine, checksum-pinned native Node acquisition for the Atlas runtime. It must preserve the
closed support claims and total manifests of unrelated backend/research engines. A broader runtime-install target
vocabulary or a narrowly owned Node target resolver is acceptable; a cast to x64, use of the runner's interpreter,
unverified download, skipped index, or declaration that all existing engines support ARM64 is not.

Keep runtime-cache receipt and executable validation, Windows OS floors, guarded on-demand acquisition, exact runtime
version and error behavior. Pin upstream bytes using a retained authoritative checksum; native CI must observe the
runtime's actual `process.platform`/`process.arch`, successful TypeScript indexing and the resulting real index.
Product changes require focused positive and negative CI checks in addition to the nine installed journeys.

## Qualification and trust boundaries

This campaign produces beta evaluation installers and an honest native-platform qualification. It does not promote a
stable release, update the installed owner application, or exercise every unrelated Orchestra feature. The real corpus
remains the complete small contracts package; coverage/freshness limitations remain visible in the native catalog.
The supplied T2 fact does not establish model inference or independent human ratification. One normal close/reopen
cycle per cell does not establish crash recovery, upgrades or long-running durability.

Signing credentials and environment protections stay in the existing protected CI mechanism. Availability is verified
without revealing values. A missing credential, denied deployment branch or required environment approval is recorded
as an infrastructure blocker; it is not bypassed. Complete the authorized implementation, functional proofs and
reviewable artifact identities before asking the owner to resolve a concrete protected-environment blocker.

Signed and unsigned products have separate byte identities and verdicts. Signing after a journey changes the product
and requires consuming and qualifying those final bytes. No branch, check label or unsigned result may waive a trust
gate. SmartScreen reputation is reported only to the extent actually observed; a new binary's valid signature is not a
promise that Windows will show no warning. No new signing service purchase or credential provisioning is implied.
Record the presence or absence of macOS quarantine and Windows Mark-of-the-Web on the final artifact and installed
payload. A direct launch without those marks establishes functionality, not the full operating-system admission
experience. Preserve any observed marks and distinguish explicit native policy assessment from a user-facing prompt.

Each distribution payload is retained separately, with its original name/bytes/hash, so large DMG+ZIP combinations do
not exceed the artifact storage limit. Failed artifacts remain diagnostic. A report/index groups the nine payloads,
original attempt receipts, exact source/tree/run identities, native-install outcomes and independent decision.

## Owner signing decision — 2026-12-07

After the integrated Native07 campaign, the owner clarified that only Apple signing is available and authorized
continuing with signed macOS, explicitly unsigned Windows evaluation installers, and Linux. Azure provisioning,
certificate purchase and public-release promotion are outside this campaign.

The campaign policy is now distinct from each payload's existing `signed | functional` mode:

| Campaign policy | macOS payloads | Windows payloads | Linux payloads |
| --- | --- | --- | --- |
| `functional` | `functional`, observed `unsigned` | `functional`, observed `unsigned` | `functional`, observed `not-applicable` |
| `signed` | `signed`, observed `verified` | `signed`, observed `verified` | `functional`, observed `not-applicable` |
| `macos-signed` | `signed`, observed `verified` | `functional`, observed `unsigned` | `functional`, observed `not-applicable` |

`atlas-apple-signing` and `atlas-platform-delivery` use `functional` before review and integration.
Both feature refs run the base guard engine with an empty approval set. Neither may inherit PR labels.
Only an eligible merge on `dev` can resolve an approval. A new
legitimate `dev` merge uses `macos-signed`; only its two Mac producers request the existing `release` environment.
Windows never attempts Azure signing in this policy, and a failed Apple signature never falls back to unsigned.
The protected environment's branch policy and the strict meaning of `signed` remain unchanged.

All nine new installers must be consumed at one frozen source/tree/model/run identity. The aggregate additionally
binds the reported target and each candidate's source, tree, version, channel, models, run and attempt. Missing,
duplicate, foreign or substituted results cannot satisfy the new signing-policy gate. CI succeeds only when all
nine functional gates and the explicitly selected signing policy pass. In a successful mixed campaign,
`platformTrustGates` still says `incomplete-or-limited` because both Windows cells are unsigned; a passing
`signingPolicyGates` does not assert full signed distribution or independent approval.

Native07 at `11a76d7e7e7176f7c5286dfe2b64eb5e066367e8` / run `47753908822` remains an incomplete signed campaign
with seven qualified cells and two Windows signing-preflight failures. Native06's functional Windows receipts
remain tied to their earlier source. Neither campaign is relabeled or substituted into a new execution. Windows
SmartScreen/admission remains unqualified; no policy, Mark-of-the-Web or quarantine bypass is authorized.

## Final Atlas 2.0 evaluation candidate — 2026-12-07

The owner authorized proceeding with the final native evaluation matrix after the
integrated interface closeout. Freeze the product from merged [PR #1927](https://github.com/gustavomhss/hugr-orchestra/pull/1927),
source `eb7676021803dfbcfb2ed02dbe9256ffc23315f7`, tree `1d7f73cdd4ca732644f31bcf6923513e6397a17a`. This incorporates the accepted semantic map layout,
the integrated reading/focus corrections, and the revised preparation and ownership
journeys. The trigger change is documentary only. The new legitimate dev merge
is the exact source/tree to build and consume; its product inputs must match the
frozen baseline.

Browser qualification: 108 unique production UI cases passed in composed evidence,
42 unit cases / 1,926 assertions, and 7/7 native assistive cases. The final
assistive/typecheck and guards passed on the exact PR #1927 candidate. See
[the integrated journey record](INTEGRATED-JOURNEYS-2026-12-07.md).
These results are not installed-artifact qualification.

Run the existing nine-cell native delivery workflow with the existing
`macos-signed` policy on dev: signed macOS Intel and Apple Silicon (DMG and ZIP),
unsigned Windows x64 and ARM64 evaluation installers (NSIS), and Linux x64
(AppImage, DEB, RPM). Do not change production code, workflow protections,
credential handling, test instruments, version stamping, or publication settings
to initiate this campaign. Every consumer must use the corresponding new
artifact bytes. Do not substitute an earlier installer or a previous result.

The earlier successful [native evaluation run 47825434526](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47825434526)
remains bound to source `7ed64a97bcb93fb3b8120e280f39a5f231745514`; its results
cannot qualify this final product. The new run is unqualified until its own
aggregate, original evidence and exact installer identities are checked.
The authorized solo continuation does not constitute an independent reviewer
sign-off. No stable release, feed update, installation on the owner's machine,
or claim of full Windows distribution trust is authorized.

## Final candidate correction — pointer activation

The first final-candidate matrix [47928525616](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47928525616)
at source `4910c1dc029c111edc6bfd91c2c490cef9d4ed74` is a terminal functional failure:
six installed journeys passed (three Linux formats, two Intel Mac formats and Windows x64);
three failed (Apple Silicon DMG and ZIP, and Windows ARM64 NSIS). All three failing cells
installed the exact native artifact and reached the map; the inspector for `src/status.ts`
did not open after the click. The selected signing policy passed, including verified Mac
signatures and explicitly unsigned Windows evaluation artifacts. Aggregate functional
gates are incomplete-or-failed; platform trust remains incomplete-or-limited.
Original matrix artifact 16111666350, SHA-256
`adb1b4d338fff7897ed9dd2e42dd3a986ef3074b122bb70c24ed65cdea86d342`,
and failure evidence 16108564975, 16108689871 and 16111004102 remain historical.
No failed cell is reclassified or substituted.

An independent reproducible product defect was isolated: focus during a native pointer press
could schedule a camera reveal before release, shifting the button underneath the pointer.
The frozen original-product regression [47934138894](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47934138894)
failed exactly that assertion (11 other cases passed); camera x changed from 331 to 108
at k=1 while y was unchanged. The original request 47933791197 failed request validation,
not product execution. The corrected product [47933930471](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47933930471)
passed 25/25 production-browser map cases, including the same trusted press/click test.
[Assistive and typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47933919598) passed 7/7,
[Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47933919542) and
[repository guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47933919453) passed.
Baseline and corrected original Playwright artifacts are 16111199079 and 16110683166.
The baseline is synthetic browser data, not a reconstruction of the exact native event trace.

The correction prevents focus-originated reframing of the pressed map object or wire
until the native press completes. Keyboard/programmatic focus reveal remains available.
Tracking is cleared on release, cancellation, blur and viewport/scope replacement.
Normal selection and inspection remain unchanged. No layout, native instrument, signing,
trust or publication rule is changed.

PR #1929 integrates the corrected product and this documentary trigger. Run the complete
nine-format matrix again on the exact legitimate dev merge under macos-signed.
The browser proof establishes the race and its correction in the tested case, not that
it was definitively the cause of each native failure. Only a new installed-artifact
qualification may establish closure. Do not transfer previous cell outcomes or
perform automatic journey retries. Solo adversarial review does not imply independent
reviewer approval. No release or installed owner application change.

## Authoritative references

- Frozen repository: `.github/workflows/release-desktop.yml`, `apps/desktop/electron-builder.config.ts`,
  `apps/desktop/scripts/prebuild.ts`, `docs/guides/releases.md`.
- GitHub native runners: https://docs.github.com/en/actions/reference/runners/github-hosted-runners
- Apple notarization: https://developer.apple.com/documentation/security/customizing-the-notarization-workflow/
- Apple normal Quit: https://developer.apple.com/documentation/appkit/nsrunningapplication/terminate()
- Windows reputation: https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation
- Existing Linux proof and limits: `DELIVERY-CANDIDATE.md` and the immutable attempt-10 external qualification.

## Original state at contract freeze

The original contract was written before implementation, when the five-platform/nine-format matrix had not executed.
That historical state is not the current campaign verdict; each later execution retains its own source-bound receipts
and independent decision, including the owner signing decision recorded above.
