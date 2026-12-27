// The opencode -> Orchestra rename ledger. packages/core/test/rename-guard.test.ts fails on any "opencode" (any case)
// that neither entry covers. Every entry must still match something in the tree; the guard fails on dead entries.
// Exemption changes require diff review. An entry with `requires` is checked only once that directory is tracked,
// so a branch that has not landed yet (packages/relay) can rely on it.

export type Kept = { path: RegExp; reason: string; requires?: string }
export type Protected = { pattern: RegExp; reason: string; paths?: RegExp }

// Whole files the codemod leaves alone and the guard does not scan.
export const keptPaths: Kept[] = [
  {
    path: /^script\/rename-codemod\.ts$|^packages\/script\/src\/rename-ledger\.ts$|^packages\/core\/test\/rename-(?:guard|codemod)\.test\.ts$/,
    reason: "the rename tooling names the old strings it replaces",
  },
  { path: /(?:^|\/)(?:LICENSE|NOTICE)(?:\.[a-z]+)?$/, reason: "license and notice texts keep their copyright lines" },
  {
    path: /^packages\/app(?:-shell)?\/src\/i18n\/branding\.test\.ts$/,
    reason: "branding detector and its planted old-product counterexamples must keep the name they reject",
  },
  { path: /^docs\/specs\/hugr-maestro\/BASELINE-EVIDENCE\.md$/, reason: "baseline evidence record" },
  {
    path: /^docs\/specs\/one-box\/evidence\/qa-receipts\.md$/,
    reason: "QA evidence record naming the disposable QA root the session actually used",
  },
  {
    path: /^docs\/architecture\/(?:monolith-map|restructure-plan|phase-plans\/(?:70-90|80-90-source|convergence|70c\/v2-route-inventory))\.md$/,
    reason: "restructure plans inventory the upstream names and vendored client they schedule for removal",
  },
  {
    path: /^specs\/atlas-ui\/build\/|^specs\/atlas-ui\/mock\/data-spawns\.js$/,
    reason: "the Atlas UI build runner drives external executor CLIs, and the mock replays recorded spawn logs verbatim",
  },
  {
    path: /^nix\/W5-readiness\.md$/,
    reason: "Nix readiness record naming the upstream npm packages it pins and replaces",
  },
  {
    path: /^(?:packages|modules)\/relay\/docs\/reviews\/[^/]+\.json$/,
    reason: "relay review records; their approvals bind artifact hashes taken before the rename",
    requires: "modules/relay",
  },
  {
    path: /^(?:packages|modules)\/relay\/test\/golden\/PARITY-EXCEPTIONS\.md$/,
    reason: "frozen golden corpus exception register; historical test paths retain pre-rename provenance",
    requires: "modules/relay",
  },
  {
    path: /^apps\/desktop\/docs\/plans\/dock-accessibility\/(?:recovery-\d+|handoff(?:-claude)?)\.md$/,
    reason: "recovery and handoff records that cite the real paths of past sessions",
  },
  {
    path: /^packages\/codemode\/test\/fixtures\/opencode-v2-openapi\.json$/,
    reason: "frozen upstream OpenAPI fixture",
  },
  {
    path: /^(?:(?:packages|apps)\/[^/]+|tooling\/http-recorder)\/test\/fixtures\/recordings\//,
    reason:
      "recorded HTTP cassettes; replay matches request bodies byte for byte, so they are re-recorded, not renamed",
    // Dormant where apps/orchestra is gone: no tracked cassette there names the old name, so the entry would match nothing.
    requires: "apps/orchestra",
  },
  {
    path: /^packages\/tui\/test\/cli\/tui\/(?:inline-tool-wrap-snapshot\.test\.tsx|__snapshots__\/inline-tool-wrap-snapshot\.test\.tsx\.snap)$/,
    reason: "line-wrap fixture whose arbitrary transcript text fixes the wrap points of its snapshot",
  },
]

// Strings that keep the old name wherever they appear (or only in `paths`).
export const protectedStrings: Protected[] = [
  // Integrity
  { pattern: /opencode:event-seal:v1/g, reason: "legacy seal domain, still accepted when verifying stored event seals" },

  // Upstream project and hosted services Orchestra does not run
  {
    pattern: /(?:[A-Za-z0-9-]+\.)*opencode\\?\.(?:ai|cafe)\b/g,
    reason: "upstream-hosted domain; renaming would point at an unrelated domain",
  },
  { pattern: /\b(?:sst|claudianus)(?:\/|\\+)opencode\b/g, reason: "upstream repository" },
  { pattern: /\bupstream (?:opencode|OpenCode)\b/g, reason: "sentence about the upstream project" },
  { pattern: /\bOpenCode's historical\b/g, reason: "sentence about upstream history" },

  // Third-party packages
  {
    pattern: /(?:@gitlab\/)?opencode-(?:gitlab|poe|openai-codex|copilot)-auth\b/g,
    reason: "third-party plugin package",
  },
  { pattern: /\boh-my-opencode\b/g, reason: "third-party plugin package" },

  {
    pattern:
      /^    \["packages\/core\/src\/plugin\/provider", \[36\], \["gitlab\.ts", "google-vertex\.ts", "google\.ts", "groq\.ts", "kilo\.ts", "llmgateway\.ts", "mistral\.ts", "nvidia\.ts", "openai-compatible\.ts", "openai\.ts", "opencode\.ts", "openrouter\.ts"\]\],$/gm,
    paths: /^modules\/atlas\/docs\/genesis-maintenance\/watch\/S1\.json$/,
    reason: "the pinned Genesis provider row stores the Zen plugin basename separately from its directory",
  },
  // OpenCode Zen and Go: a third-party provider whose id, env var, console and wire protocol are not ours.
  // Context patterns come before the plain `opencode-go` entry, which would otherwise hide their context.
  { pattern: /"opencode"(?=,\s*"opencode-go")/g, reason: "the Zen provider id in a provider list" },
  { pattern: /(?<=connected[^\n]{0,40})"opencode"/g, reason: "the Zen provider id in a connected-provider fixture" },
  { pattern: /\bOpenCode (?:Zen|Go)\b/g, reason: "third-party provider name" },
  {
    pattern: /\bopencode-go\b|\bopencode(?:Zen|Go)\b/g,
    reason: "Zen/Go provider id and the i18n keys derived from it",
  },
  { pattern: /OPENCODE_API_KEY\b/g, reason: "Zen's own API key variable, as published by models.dev" },
  { pattern: /\bx-opencode-session\b/g, reason: "the session header Zen and Go require on every call" },
  {
    pattern: /opencode(?:#credential|-test)\b|\bheaders\("opencode"\)/g,
    paths: /^packages\/core\/test\/session-runner-model\.test\.ts$/,
    reason: "Zen provider-family fixture proving the configured User-Agent is never overridden",
  },
  {
    pattern: /opencode:free-model/g,
    paths: /^packages\/app(?:-shell)?\/e2e\/regression\/model-picker-virtual-list\.spec\.ts$/,
    reason: "Zen provider id in the model picker's selected-row locator",
  },
  {
    pattern: /opencode\|OC-2/g,
    paths: /^packages\/app(?:-shell)?\/e2e\/orchestra\/chapter-settings\.spec\.ts$/,
    reason: "negative assertion against the inherited theme names, not against Orchestra",
  },
  {
    pattern: /\b(?:providerID|provider|id|router)\s*[!=]==?\s*(["'])opencode\1/g,
    reason: "comparison with the Zen provider id",
  },
  {
    pattern:
      /\bproviderID:\s*(["'])opencode\1|\bID\.opencode\b|\bID\.make\((["'])opencode\2\)|\bopencode: schema\.make\("opencode"\)/g,
    reason: "the Zen provider id",
  },
  {
    pattern:
      /\bid:\s*(["'])opencode\1|\b(?:v[12]Provider|v2Model|renderConnection|selectOption)\("opencode"|data-provider-id="opencode"/g,
    reason: "the Zen provider id in a provider object or fixture",
  },
  {
    pattern: /(?<![\w./-])opencode(?=:\s*\{)|\?\.\[(["'])opencode\1\]|(?<=providerOptions\??\.)opencode\b/g,
    reason: "the Zen provider id as a provider config, auth or options key",
  },
  { pattern: /\bdialog\.provider\.opencode\b/g, reason: "i18n key derived from the Zen provider id" },
  { pattern: /\bopencode\/(?:gpt-[\w.-]+|big-pickle|mimo|other|next)\b/g, reason: "Zen model reference" },
  {
    pattern: /\bprovider\/opencode(?:-go)?(?:\.svg)?\b|\bprovider-opencode\b|\bOpencodePlugin\b/g,
    reason: "the Zen provider plugin, its test and its icons keep the provider id as file name",
  },
  {
    pattern:
      /"opencode"|'opencode'|\bOpencodePlugin\b|\bOpenCode Console\b|\bOpenCode (?:provider|server)\b|\bnon-opencode\b|\bopencode small model\b|"OpenCode"/g,
    paths: /^packages\/core\/(?:src\/plugin\/provider\/opencode\.ts|test\/plugin\/provider-opencode\.test\.ts)$/,
    reason: "the Zen provider plugin",
  },
  {
    pattern: /"opencode"/g,
    paths:
      /^packages\/ui\/src\/components\/provider-icons\/(?:sprite\.svg|types\.ts)$|^packages\/app(?:-shell)?\/src\/hooks\/use-providers\.ts$|^apps\/storybook\/\.storybook\/mocks\/app\/(?:hooks\/use-providers|context\/server-sdk)\.ts$|^packages\/app(?:-shell)?\/src\/orchestra\/(?:model-logo-resolver(?:\.test)?\.ts|chapters\/providers-data\.test\.ts)$|\/test\/session\/retry\.test\.ts$/,
    reason: "the Zen provider id",
  },
  {
    pattern: /(?<=catalog\.all\.get\()"opencode"/g,
    paths: /^packages\/app-shell\/src\/context\/global-sync\/provider-bootstrap\.test\.ts$/,
    reason: "Zen provider map lookups after normalization through the vendored promise client",
  },
  {
    pattern: /\bcatalog\("opencode"\)/g,
    paths: /^packages\/app-shell\/src\/context\/server-provider-refresh\.test\.ts$/,
    reason: "Zen provider id in the pre-auth catalog refresh fixture",
  },
  {
    pattern: /"opencode\/zen-free"/g,
    paths: /^packages\/app-shell\/src\/hooks\/model-execution\.test\.ts$/,
    reason: "Zen provider/model wire reference retained among API execution choices",
  },
  {
    pattern: /\bprovider\("opencode"\)|\bmodel\("opencode", "zen-free"\)/g,
    paths: /^packages\/app-shell\/src\/testing\/model-execution-fixture\.ts$/,
    reason: "Zen provider and free-model wire ids in the mixed-engine normalization fixture",
  },
  {
    pattern: /\bprovider\("opencode"|"opencode\/free"/g,
    paths: /^packages\/app-shell\/test-browser\/model-catalog\.test\.ts$/,
    reason: "Zen provider/model wire ids used to prove older free models remain selectable",
  },
  {
    pattern: /\bproviders: \["opencode"\]/g,
    paths: /^packages\/app-shell\/test-browser\/provider-resource\.test\.ts$/,
    reason: "Zen provider id in the catalog returned before and after an auth refresh failure",
  },
  {
    pattern: /\bresource: "opencode"/g,
    paths: /^packages\/core\/test\/catalog\.test\.ts$/,
    reason: "provider.use policy resource must match the external Zen provider id",
  },
  {
    pattern: /\b(?:enabled|disabled)_providers: \["opencode"|"provider\.use", "opencode", "allow"/g,
    paths: /^packages\/core\/test\/config\/provider-policy-migration\.test\.ts$/,
    reason: "legacy provider restrictions and migrated policy decisions retain the Zen wire id",
  },
  {
    pattern: /"opencode"(?=:\s*\{)|"id": "opencode"|"name": "OpenCode"/g,
    paths: /^packages\/core\/test\/plugin\/fixtures\/models-dev-public\.json$/,
    reason: "verbatim models.dev snapshot retains its external Zen provider key, id and published name",
  },
  {
    pattern: /\["deepinfra", "poe", "opencode"\]/g,
    paths: /^packages\/core\/test\/plugin\/models-dev\.test\.ts$/,
    reason: "decoded provider keys must equal the raw models.dev snapshot's external ids",
  },
  {
    pattern: /\bopencode-v2-openapi\.json\b/g,
    paths: /^packages\/codemode\/test\/openapi\.test\.ts$/,
    reason: "reference to the frozen upstream OpenAPI fixture, whose basename is kept",
  },

  {
    pattern: /"packages\/codemode\/test\/fixtures\/opencode-v2-openapi\.json": "934b22e389f4ae86039967dd8134d750780b025c"/g,
    paths: /^docs\/audits\/evidence\/m13-and-native-component-gates\.json$/,
    reason: "historical component-gate receipt binds the frozen upstream fixture path to its immutable Git blob",
  },
  {
    pattern: /^\| H1 \| `2f09bc007fce3fb837aadf16f55d39ae6e2779b6:packages\/opencode\/specs\/context-continuity-format-v4\.md`(?=, §§0–2\.4, §3 \(C1–C13\), §§7, 9–12\.)/gm,
    paths: /^docs\/specs\/rivet\/working-memory\.md$/,
    reason: "the exact pinned historical H1 Git object is provenance, not a current product or package name",
  },
  {
    pattern: /^[ \t]*"path": "modules\/atlas\/docs\/design\/genesis-ownership-prompts\/opencode-[12]\.md",$/gm,
    paths: /^modules\/atlas\/docs\/design\/genesis-chatgpt-results\/20261111-v3-fresh\/s4\/(?:inventory|source-capture-receipt|producers\/l1b\/(?:artifacts|coverage)|runtime\/baseline-preservation-dce9069)\.json$/,
    reason: "historical S4 receipts bind the original prompt paths to their captured evidence",
  },
  {
    pattern: /^[ \t]*"file:modules\/atlas\/docs\/design\/genesis-ownership-prompts\/opencode-[12]\.md",$/gm,
    paths: /^modules\/atlas\/docs\/design\/genesis-chatgpt-results\/20261111-v3-fresh\/s4\/producers\/l1b\/artifacts\.json$/,
    reason: "historical S4 producer evidence records the original prompt file identifiers",
  },
  {
    pattern:
      /^2026-11-11T17:12:38\.3627063Z  \* \[new branch\] {12}v2-parity-opencode {6}-> origin\/v2-parity-opencode$/gm,
    paths: /^modules\/atlas\/docs\/design\/genesis-chatgpt-results\/20261111-v3-fresh\/s4\/runtime\/ci-v1\/job-output\.txt$/,
    reason: "historical S4 ci-v1 runtime log retains its exact captured checkout output",
  },
  {
    pattern:
      /^2026-11-11T17:37:49\.4876101Z  \* \[new branch\] {12}v2-parity-opencode {6}-> origin\/v2-parity-opencode$/gm,
    paths: /^modules\/atlas\/docs\/design\/genesis-chatgpt-results\/20261111-v3-fresh\/s4\/runtime\/ci-r1\/job-output\.txt$/,
    reason: "historical S4 ci-r1 runtime log retains its exact captured checkout output",
  },
  {
    pattern:
      /^2026-11-11T17:41:33\.6302437Z  \* \[new branch\] {12}v2-parity-opencode {6}-> origin\/v2-parity-opencode$/gm,
    paths: /^modules\/atlas\/docs\/design\/genesis-chatgpt-results\/20261111-v3-fresh\/s4\/runtime\/ci-r1b\/job-output\.txt$/,
    reason: "historical S4 ci-r1b runtime log retains its exact captured checkout output",
  },

  // Unrelated words
  {
    pattern: /\bopenCode\b/g,
    paths: /^packages\/session-ui\/src\/components\/markdown-stream\.ts$/,
    reason: "opens a code fence; not the product name",
  },
]

export const OLD_NAME = /opencode/i

export function kept(file: string) {
  return keptPaths.some((entry) => entry.path.test(file))
}

// The old names left in a file (and its path) once protected strings are taken out, as "file:line: text".
export function oldNames(file: string, text: string) {
  const strip = (value: string) =>
    protectedStrings.reduce(
      (current, item) => (item.paths && !item.paths.test(file) ? current : current.replace(item.pattern, "")),
      value,
    )
  const found = OLD_NAME.test(strip(file)) ? [`${file}: path`] : []
  if (!OLD_NAME.test(text)) return found
  return [
    ...found,
    ...strip(text)
      .split("\n")
      .flatMap((line, index) => (OLD_NAME.test(line) ? [`${file}:${index + 1}: ${line.trim().slice(0, 160)}`] : [])),
  ]
}
