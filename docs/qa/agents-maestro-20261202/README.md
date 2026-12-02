# Agents and Maestro — integrated visual acceptance

**Review date:** 2 December 2026  
**Result:** PASS within the captured states. Two reviewers independently rendered and inspected all 22 PNGs. No concrete blocking defect was found in the captured hierarchy, alignment, symmetry, surfaces, visible controls or clipping.

This directory preserves the original PNG bytes, a machine-readable [manifest](manifest.json), the visual assessment and the Intel Desktop validation candidate. It does not change application code.

## Open the candidate

[Download the Mac Intel validation artifact — desktop-mac-x64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46961629995/artifacts/15651981262)

The artifact contains `orchestra-desktop-mac-x64.dmg`, the application ZIP and its blockmap. The outer Actions download is about 617 MB. Version **0.3.9**, **macOS x64 / Intel**, **prod** channel, source [`1129908`](https://github.com/gustavomhss/hugr-orchestra/commit/1129908b52eb5e2e7cbab6596f00ea774d51408d). The [complete Desktop build](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46961629995) finished successfully.

The existing Intel job recorded successful signature validation, notarization, Gatekeeper acceptance and stapling. This review inspected those receipts; it did not initiate a macOS runner or install or launch the application on the owner's Mac.

This is a validation artifact with the ordinary application's identity and prod update channel, so it is not a separate, isolated development app. No production release was promoted by this review. The artifact expires on **16 December 2026 at 17:37:35 São Paulo time**.

Use the artifact named **desktop-mac-x64** linked above. The similarly named `update-baseline-mac-x64` artifact is a version 0.0.1 CI fixture and is not this candidate.

## What was reviewed

| Surface | Viewport | Dark + light captures |
| --- | --- | ---: |
| Agents directory and native backend profile | 1400×900 | 4 |
| Agents directory, profile and create dialog | 560×760 | 6 |
| Agents profile, independently captured by the geometry suite | 560×760 | 2 |
| Maestro discovery, Work list/reader and Session details | 1400×900 | 6 |
| Maestro discovery in a short window | 560×480 | 2 |
| Maestro Work reader | 390×560 | 2 |
| **Total** | | **22** |

There are 20 unique images. The two compact profile captures from the geometry suite have the same bytes as the corresponding Agents profile captures; both receipts and files are preserved.

### Visual findings

- **Agents desktop:** the list and profile have a clear division. Identity, role, configuration and capabilities form distinct groups. Selection is legible in both themes, and the light theme retains the same hierarchy.
- **Agents compact profile:** the back action, project context and identity are grouped coherently. Configuration facts and capabilities use balanced columns and consistent inner margins.
- **Create agent:** labels, fields and groups align consistently. Cancel and Save remain fully visible inside the dialog with adequate spacing.
- **Maestro discovery:** the title, explanatory copy, search and conversation selection share a clear alignment. The 560×480 state has no visible collisions.
- **Maestro Work:** the record list and reader remain distinct. The selected task, author, state and date are readable. At 390×560, all four tabs, return-to-list and the principal actions remain visible. Long content continues through a soft bottom fade.
- **Session details:** the dark and light popovers have clear surface separation, border and shadow; the visible text and values are not clipped.
- **Disposition:** no additional product change was justified by this visual inspection.

Criteria were taken from the product's [DESIGN.md](https://github.com/gustavomhss/hugr-orchestra/blob/1129908b52eb5e2e7cbab6596f00ea774d51408d/packages/app-shell/src/orchestra/DESIGN.md), including its Agents/Maestro composition, spacing, shared card material, compact layout and focus/scroll guidance. Visual inspection is not a numerical certification of every contrast ratio.

## Source and validation

The product changes had already merged through [PR #1820](https://github.com/gustavomhss/hugr-orchestra/pull/1820), commit `fdc8ac2f365892fbfee279faf5d6957246a34088`.

Both this visual review and the Desktop candidate use product source **`1129908b52eb5e2e7cbab6596f00ea774d51408d`**, tree **`93c0b9f36764b428ba49e8360ad9927b3e4f5f29`**. Its only intervening commit after #1820 is the Monitor/Activity change from [PR #1819](https://github.com/gustavomhss/hugr-orchestra/pull/1819); the comparison contains no Agents, Maestro, design-token or capture-fixture change.

[Visual CI run 46965107367](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46965107367) completed successfully: **16 tests passed**, one worker, zero retries. The [original Playwright artifact](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46965107367/artifacts/15651436242) remains available while Actions retention permits.

The visual run uses a production frontend build and preview with `ORCHESTRA_CHANNEL=prod`, Chromium and Ubuntu 24.04. Its API responses are **controlled synthetic fixtures**. Names, conversation content, projects, dates and status values in these screenshots are demonstration data, not a claim about the owner's live workspace.

Capture chain:

- CI snapshot: `d6baf16ba794fcea870cb5a97d36d65f710a16a9`.
- Diagnostic parent: `2dc059d0dac27e8ab3430df0d1d31012fb776f30`.
- Product parent: `1129908b52eb5e2e7cbab6596f00ea774d51408d`.

The diagnostic parent adds a PNG logging helper and an afterEach hook to each of the two existing specs. The original test bodies, assertions, screenshot calls, fixtures and timeouts are unchanged. The helper reads the original PNGs and emits their metadata and base64 chunks; it does not resize, crop or alter them. That overlay is **not** included in this evidence branch or the Desktop candidate.

All 22 PNGs were reconstructed, their decoded byte counts and IHDR dimensions checked, and their SHA-256 hashes independently recalculated before storage. The hashes below describe the exact PNG files. The Desktop and Playwright archive hashes in [manifest.json](manifest.json) describe their outer Actions ZIP archives, not individual installers or images.

### Limits of this acceptance

- This is a review of the captured states, not every possible task, tab, error/empty state, long-content case, language, animation or accessibility flow.
- These are web production renders, not screenshots of the packaged Electron app on the owner's Mac.
- The approved `agents-native-dark-desktop` composition informed the design criteria. No byte-for-byte or pixel-identity claim is made against the historic artifact in [PR #1811](https://github.com/gustavomhss/hugr-orchestra/pull/1811); the current screenshot hash differs.
- No new performance benchmark or performance claim is part of this visual review.
- The user's application was not restarted or installed, and no release was promoted.

## Gallery

Click an image to inspect its original resolution.

### Agents — directory and Maestro preview · 1400×900

| Dark | Light |
| --- | --- |
| [![Agents — directory and Maestro preview, dark](agents-native-dark-desktop.png)](agents-native-dark-desktop.png) | [![Agents — directory and Maestro preview, light](agents-native-light-desktop.png)](agents-native-light-desktop.png) |

### Agents — backend profile · 1400×900

| Dark | Light |
| --- | --- |
| [![Agents — backend profile, dark](agent-native-dark-profile.png)](agent-native-dark-profile.png) | [![Agents — backend profile, light](agent-native-light-profile.png)](agent-native-light-profile.png) |

### Agents — compact directory · 560×760

| Dark | Light |
| --- | --- |
| [![Agents — compact directory, dark](agents-dark-narrow.png)](agents-dark-narrow.png) | [![Agents — compact directory, light](agents-light-narrow.png)](agents-light-narrow.png) |

### Agents — compact profile · 560×760

| Dark | Light |
| --- | --- |
| [![Agents — compact profile, dark](agent-dark-narrow.png)](agent-dark-narrow.png) | [![Agents — compact profile, light](agent-light-narrow.png)](agent-light-narrow.png) |

### Agents — create dialog · 560×760

| Dark | Light |
| --- | --- |
| [![Agents — create dialog, dark](agent-create-dark-narrow.png)](agent-create-dark-narrow.png) | [![Agents — create dialog, light](agent-create-light-narrow.png)](agent-create-light-narrow.png) |

### Maestro — conversation discovery · 1400×900

| Dark | Light |
| --- | --- |
| [![Maestro — conversation discovery, dark](maestro-design-entry-dark-desktop.png)](maestro-design-entry-dark-desktop.png) | [![Maestro — conversation discovery, light](maestro-design-entry-light-desktop.png)](maestro-design-entry-light-desktop.png) |

### Maestro — discovery in a short window · 560×480

| Dark | Light |
| --- | --- |
| [![Maestro — discovery in a short window, dark](maestro-design-entry-dark-short.png)](maestro-design-entry-dark-short.png) | [![Maestro — discovery in a short window, light](maestro-design-entry-light-short.png)](maestro-design-entry-light-short.png) |

### Maestro — Work list and reader · 1400×900

| Dark | Light |
| --- | --- |
| [![Maestro — Work list and reader, dark](maestro-design-work-dark-desktop.png)](maestro-design-work-dark-desktop.png) | [![Maestro — Work list and reader, light](maestro-design-work-light-desktop.png)](maestro-design-work-light-desktop.png) |

### Maestro — compact Work reader · 390×560

| Dark | Light |
| --- | --- |
| [![Maestro — compact Work reader, dark](maestro-design-work-dark-compact.png)](maestro-design-work-dark-compact.png) | [![Maestro — compact Work reader, light](maestro-design-work-light-compact.png)](maestro-design-work-light-compact.png) |

### Maestro — Session details popover · 1400×900

| Dark | Light |
| --- | --- |
| [![Maestro — Session details popover, dark](maestro-design-popover-dark.png)](maestro-design-popover-dark.png) | [![Maestro — Session details popover, light](maestro-design-popover-light.png)](maestro-design-popover-light.png) |

### Agents — compact profile geometry suite · 560×760

| Dark | Light |
| --- | --- |
| [![Agents — compact profile geometry suite, dark](agents-design-profile-dark-compact.png)](agents-design-profile-dark-compact.png) | [![Agents — compact profile geometry suite, light](agents-design-profile-light-compact.png)](agents-design-profile-light-compact.png) |

## Original PNG integrity

| File | Dimensions | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| [agent-native-dark-profile.png](agent-native-dark-profile.png) | 1400×900 | 300,444 | `68e5348ed78db12eebaae1a264ab4938c3f81eedd34d6d60189af8833a072e9a` |
| [agents-native-dark-desktop.png](agents-native-dark-desktop.png) | 1400×900 | 294,277 | `5e8d5582b1178b3dda58d75727139e5ee4bd2a591d24a085e31e82d6a0d0b8ae` |
| [agent-create-dark-narrow.png](agent-create-dark-narrow.png) | 560×760 | 58,412 | `a0f21d88468ccc74954931eaaba9cedd4100aabbe7342aea5c9ae8637633a4a0` |
| [agent-dark-narrow.png](agent-dark-narrow.png) | 560×760 | 63,620 | `5e2c1cbd9aa4add12e10850c30673796bac1a63a627058fa013dfa819952d5f9` |
| [agents-dark-narrow.png](agents-dark-narrow.png) | 560×760 | 76,767 | `0a62f75db2cf24ec05b9adee7bf9d2d21a7d097da85cedb04b4c7767e55ec0b9` |
| [agent-native-light-profile.png](agent-native-light-profile.png) | 1400×900 | 322,369 | `06c8c6791c0d21644e8444abbefebc00542ec8bd8b5fcb4693583f2cc9951ee2` |
| [agents-native-light-desktop.png](agents-native-light-desktop.png) | 1400×900 | 316,355 | `7eea67156f62d251ae5499ba48d92117aa0f77044f00d4d75c0d5bfc6bd3b79c` |
| [agent-create-light-narrow.png](agent-create-light-narrow.png) | 560×760 | 64,476 | `cd3ac828e85aaf3049da9524cb5cd39a08db650393bb389f91615d5a8e69b7f6` |
| [agent-light-narrow.png](agent-light-narrow.png) | 560×760 | 64,284 | `81a7ff4c1026ec0dc47f661860e4000d6d85beae35cd052feae765216bc5b023` |
| [agents-light-narrow.png](agents-light-narrow.png) | 560×760 | 77,392 | `f83787e5ecd23311876e417d84d5e2c1c91e82895f512b900f2e64b4540fc183` |
| [maestro-design-entry-dark-desktop.png](maestro-design-entry-dark-desktop.png) | 1400×900 | 362,035 | `0bd6504d460efe66fc5905bae2903ca24fd60bd90d11ad27209736936c982574` |
| [maestro-design-entry-dark-short.png](maestro-design-entry-dark-short.png) | 560×480 | 33,824 | `5a08a5ef0c9294e5993b23a6c53664a839c5d94a05e25c47a10ec4f28fe1bce1` |
| [maestro-design-popover-dark.png](maestro-design-popover-dark.png) | 1400×900 | 336,041 | `a6c99172619381a6a102ab9cfdefc9fdfd7acf7d7f0117f4104beacacd61aec4` |
| [maestro-design-work-dark-compact.png](maestro-design-work-dark-compact.png) | 390×560 | 52,343 | `2bfe7b1a10ec9be635ccc118c8072ef50d1b59514afc75e6a383ca9bfde0be8d` |
| [maestro-design-work-dark-desktop.png](maestro-design-work-dark-desktop.png) | 1400×900 | 289,622 | `e6bb74f3031b01789e1f36379ac8161d4b04b90795d6336698e3b64782706c4c` |
| [agents-design-profile-dark-compact.png](agents-design-profile-dark-compact.png) | 560×760 | 63,620 | `5e2c1cbd9aa4add12e10850c30673796bac1a63a627058fa013dfa819952d5f9` |
| [maestro-design-entry-light-desktop.png](maestro-design-entry-light-desktop.png) | 1400×900 | 408,080 | `7e6207df1d886bbd18151e424c67c198e34c54204530bd7e66316596bc852c17` |
| [maestro-design-entry-light-short.png](maestro-design-entry-light-short.png) | 560×480 | 34,564 | `fc9e69b355112ead476058d736996db13998ae86858d4bed3f1c714780b7e7d1` |
| [maestro-design-popover-light.png](maestro-design-popover-light.png) | 1400×900 | 356,865 | `a8b1764c24b658c9a94f7f7e790404d444f96238818d10770745bd783b659b5f` |
| [maestro-design-work-light-compact.png](maestro-design-work-light-compact.png) | 390×560 | 52,012 | `427bae67d34c5b73f8b4baff245fbd7f74d39b20cb58ff783e1985f423bcc31a` |
| [maestro-design-work-light-desktop.png](maestro-design-work-light-desktop.png) | 1400×900 | 322,392 | `de4866e7aac76c7bcf6881ba970a0b115b8cbfb5af1c9829d016e48f9ac429ca` |
| [agents-design-profile-light-compact.png](agents-design-profile-light-compact.png) | 560×760 | 64,284 | `81a7ff4c1026ec0dc47f661860e4000d6d85beae35cd052feae765216bc5b023` |
