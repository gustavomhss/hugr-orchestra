export * as ReviewAxeBrowser from "./axe-browser"

import { createHash, randomBytes } from "node:crypto"
import { lstat, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { ResearchProcess } from "../research-toolkit/process"
import { ToolSafety } from "../tool-safety"
import { ToolSafetySandbox } from "../tool-safety-sandbox"
import { ToolSafetySandboxRuntime } from "../tool-safety-sandbox-runtime"
import { Global } from "../global"
import { PinnedArtifact } from "../pinned-artifact"
import { ReviewAxeRuntime } from "./axe-runtime"

// Playwright 1.59.1 browsers.json: chromium-headless-shell revision 1217, Chrome for Testing 147.0.7727.15.
// Google Storage generation 1773965389417314 advertises MD5 2570e346a9e0007c16cfc6b7f08a3eeb.
// SHA-256 was computed on that exact object after matching the publisher's MD5; it is not a publisher SHA-256.
export const BROWSER = {
  version: "147.0.7727.15", revision: "1217", platform: "linux-x64",
  url: "https://storage.googleapis.com/chrome-for-testing-public/147.0.7727.15/linux64/chrome-headless-shell-linux64.zip",
  sha256: "cf779cd5486f3fc5a18bea4ac606026a1667ae16efaee15af51bd3ad3ae01092",
  closureSha256: "8fc5cca41c6d2a6cd797c3079caf3fc45653f39cb2b7a22327990f5b2b357f3d",
  executableSha256: "22d72b589f908111fa29ff4e61ead8a0601e925177f59c70e2e851c22e9b1886",
} as const

const root = path.join(Global.Path.cache, "lucy-axe", `${BROWSER.revision}-${BROWSER.sha256}`)

/** Explicit owner preparation. This never starts the browser or authorizes a review run. */
export const prepare = Effect.fn("ReviewAxeBrowser.prepare")(function* () {
  if (process.platform !== "linux" || process.arch !== "x64") return { status: "not-prepared", reason: "unsupported-host" } as const
  const installed = yield* PinnedArtifact.install(root, [
    { url: BROWSER.url, integrity: `sha256-${Buffer.from(BROWSER.sha256, "hex").toString("base64")}`, format: "zip",
      entries: [{ from: "chrome-headless-shell-linux64", to: "browser" }] },
    { url: ReviewAxeRuntime.PACKAGE.url, integrity: `sha512-${Buffer.from(ReviewAxeRuntime.PACKAGE.sha512, "hex").toString("base64")}`, format: "tar.gz",
      entries: [{ from: "package/axe.min.js", to: "axe.min.js" }, { from: "package/LICENSE", to: "axe-LICENSE" }] },
  ]).pipe(Effect.map(() => true), Effect.catch(() => Effect.succeed(false)))
  if (!installed) return { status: "not-prepared", reason: "artifact-install-failed" } as const
  const checked = yield* Effect.promise(() => verify().catch(() => false))
  if (!checked) return { status: "not-prepared", reason: "installed-content-mismatch" } as const
  return { status: "prepared", browser: BROWSER, axe: ReviewAxeRuntime.PACKAGE, execution: "unqualified" } as const
})

async function verify() {
  const directory = path.join(root, "browser")
  const rows: string[] = []
  const walk = async (relative: string): Promise<boolean> => {
    const entries = await readdir(path.join(directory, relative), { withFileTypes: true })
    for (const entry of entries) {
      const name = relative ? `${relative}/${entry.name}` : entry.name
      const file = path.join(directory, name)
      const stats = await lstat(file)
      if (stats.isSymbolicLink()) return false
      if (stats.isDirectory()) {
        if (!(await walk(name))) return false
        continue
      }
      if (!stats.isFile() || stats.nlink !== 1 || stats.size > 200_000_000 || rows.length >= 1000) return false
      const digest = createHash("sha256").update(await readFile(file)).digest("hex")
      rows.push(`chrome-headless-shell-linux64/${name}\0${digest}\n`)
    }
    return true
  }
  if (!(await walk("")) || rows.length !== 287) return false
  rows.sort()
  if (createHash("sha256").update(rows.join("")).digest("hex") !== BROWSER.closureSha256) return false
  const axe = path.join(root, "axe.min.js")
  const license = path.join(root, "axe-LICENSE")
  const axeStats = await lstat(axe)
  const licenseStats = await lstat(license)
  if (!axeStats.isFile() || axeStats.isSymbolicLink() || axeStats.nlink !== 1 || axeStats.size !== 653780 ||
    !licenseStats.isFile() || licenseStats.isSymbolicLink() || licenseStats.nlink !== 1 || licenseStats.size > 100_000) return false
  return createHash("sha256").update(await readFile(axe)).digest("hex") === ReviewAxeRuntime.PACKAGE.bundleSha256 &&
    createHash("sha256").update(await readFile(license)).digest("hex") === "af175b9d96ee93c21a036152e1b905b0b95304d4ae8c2c921c7609100ba8df7e"
}

/** Accept only inert image metadata encoded as JSON: {"images":[{}, {"alt":"description"}]}. */
export const run = Effect.fn("ReviewAxeBrowser.run")(function* (input: { readonly document: Uint8Array }) {
  const digest = createHash("sha256").update(input.document).digest("hex")
  const capture = { documentSha256: digest, rules: ReviewAxeRuntime.RULES, browser: BROWSER, axe: ReviewAxeRuntime.PACKAGE }
  const refused = (reason: string) => ({ status: "not-run" as const, reason, capture })
  if (input.document.byteLength > 64 * 1024) return refused("document-too-large")
  if (process.platform !== "linux" || process.arch !== "x64") return refused("unsupported-host")
  const parsed = ReviewAxeRuntime.images(input.document)
  if (!parsed) return refused("invalid-image-metadata")
  if (!(yield* Effect.promise(() => verify().catch(() => false)))) return refused("browser-not-prepared-or-changed")
  const runtime = yield* ToolSafetySandboxRuntime.resolve(false)
  if (runtime.reason !== undefined || !(yield* ToolSafetySandboxRuntime.seccomp(runtime.directory))) return refused("sandbox-unavailable")
  return yield* Effect.scoped(Effect.gen(function* () {
    const scratch = yield* Effect.acquireRelease(
      Effect.promise(() => mkdtemp(path.join(tmpdir(), "lucy-axe-")).then((made) => realpath(made))),
      (directory) => Effect.promise(() => rm(directory, { recursive: true, force: true })),
    )
    const source = yield* Effect.promise(() => readFile(path.join(root, "axe.min.js"), "utf8"))
    if (createHash("sha256").update(source).digest("hex") !== ReviewAxeRuntime.PACKAGE.bundleSha256 || /<\/script/i.test(source)) return refused("bundle-changed")
    // Keep the verified bundle and the fixed runner separate from the captured document.
    const encoded = Buffer.from(JSON.stringify({
      images: parsed, documentSha256: digest, policySha256: ReviewAxeRuntime.POLICY_SHA256,
    })).toString("base64")
    const nonce = randomBytes(24).toString("base64")
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'nonce-${nonce}'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>Lucy image accessibility</title></head>
<body data-lucy-input="${encoded}"><main id="fixture"></main>
<script nonce="${nonce}">${source}</script>
<script nonce="${nonce}">
(async () => {
  const bytes = Uint8Array.from(atob(document.body.dataset.lucyInput), c => c.charCodeAt(0))
  const input = JSON.parse(new TextDecoder().decode(bytes))
  for (const [index, item] of input.images.entries()) {
    const img = document.createElement("img")
    img.id = "lucy-image-" + index
    img.width = 40
    img.height = 40
    img.src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="40" height="40"%3E%3Crect width="40" height="40" fill="blue"/%3E%3C/svg%3E'
    if (Object.hasOwn(item, "alt")) img.setAttribute("alt", item.alt)
    document.querySelector("#fixture").append(img)
  }
  const result = await axe.run(document, { runOnly: { type: "rule", values: ["image-alt"] } })
  const summarize = rule => ({ id: rule.id, targets: rule.nodes.map(node => node.target[0]) })
  const output = {
    documentSha256: input.documentSha256,
    policySha256: input.policySha256,
    version: axe.version,
    violations: result.violations.map(summarize),
    passes: result.passes.map(summarize),
    incomplete: result.incomplete.map(rule => rule.id),
    inapplicable: result.inapplicable.map(rule => rule.id),
  }
  document.body.setAttribute("data-lucy-result", btoa(JSON.stringify(output)))
})().catch(() => document.body.setAttribute("data-lucy-error", "scan-failed"))
</script></body></html>`
    const fixture = path.join(scratch, "fixture.html")
    yield* Effect.promise(() => writeFile(fixture, html, { flag: "wx" }))
    const executable = path.join(root, "browser", "chrome-headless-shell")
    const env = { PATH: "/usr/bin:/bin", HOME: scratch, XDG_CONFIG_HOME: scratch, XDG_CACHE_HOME: scratch, TMPDIR: scratch, LANG: "C.UTF-8", LC_ALL: "C.UTF-8" }
    const wrapped = yield* ToolSafetySandbox.wrap(ChildProcess.make(executable, ["--headless", "--disable-gpu", "--disable-background-networking", "--disable-component-update", "--disable-extensions", "--no-first-run", `--user-data-dir=${path.join(scratch, "profile")}`, "--virtual-time-budget=10000", "--dump-dom", `file://${fixture}`], { cwd: scratch, shell: false, extendEnv: false, env }), { acquire: false }).pipe(
      Effect.provideService(ToolSafety.NativeContext, { directory: scratch }),
      Effect.provideService(ToolSafety.RuntimeProfile, { requireSandbox: true, writeRoots: [scratch], sandbox: { enabled: true, readRoots: [path.join(root, "browser"), scratch], unconfinedFallback: false } }),
    )
    const prefix = process.versions.bun ? ["--no-env-file", "--config=/dev/null", ToolSafetySandboxRuntime.cli(runtime.directory)] : [ToolSafetySandboxRuntime.cli(runtime.directory)]
    if (wrapped._tag !== "StandardCommand" || wrapped.command !== process.execPath || prefix.some((arg, index) => wrapped.args[index] !== arg)) return refused("unverified-sandbox-launcher")
    const outcome = yield* ResearchProcess.run({ command: wrapped.command, args: wrapped.args, cwd: scratch,
      env: Object.fromEntries(Object.entries(wrapped.options.env ?? {}).filter((entry): entry is [string, string] => entry[1] !== undefined)), timeoutMs: 30_000, maxBytes: 2 * 1024 * 1024, maxRssBytes: 1024 * 1024 * 1024 })
    if (!(yield* Effect.promise(() => verify().catch(() => false)))) return { ...refused("browser-changed-during-run"), raw: outcome }
    return ReviewAxeRuntime.replay(input.document, outcome)
  })).pipe(Effect.catch(() => Effect.succeed(refused("sandbox-unavailable"))))
})
