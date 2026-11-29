export * as ReviewAxeRuntime from "./axe-runtime"

import { createHash } from "node:crypto"
import { gunzipSync } from "node:zlib"
import { Effect } from "effect"
import type { ResearchProcess } from "../research-toolkit/process"

// Official npm package, MPL-2.0. These pins qualify bytes only, not browser execution.
export const PACKAGE = {
  name: "axe-core",
  version: "4.14.1",
  license: "MPL-2.0",
  url: "https://registry.npmjs.org/axe-core/-/axe-core-4.14.1.tgz",
  sha512: "1477dafa598d8d065f273d6af302aa203c02e83131707b7fa648cd41bd3d6b734f8c22a0dab86ee6a6f64b8afbe804b214d36db85a2826965edfb3a0b9d546b5",
  bundleSha256: "29348999450cdf2849a8e70b7912fc2da85a849da39c0d0d5394f51d4a9ed95c",
} as const

export const RULES = ["image-alt"] as const
const PACKAGE_LIMIT = 1_000_000
const ARCHIVE_LIMIT = 4_000_000

/** Validate an explicitly supplied upstream tarball; no network, filesystem, or code execution. */
export function stage(bytes: Uint8Array) {
  if (bytes.byteLength > PACKAGE_LIMIT) return { status: "invalid-package", reason: "package-too-large" } as const
  if (createHash("sha512").update(bytes).digest("hex") !== PACKAGE.sha512)
    return { status: "invalid-package", reason: "package-digest-mismatch" } as const
  try {
    const archive = gunzipSync(bytes, { maxOutputLength: ARCHIVE_LIMIT })
    for (let offset = 0; offset + 512 <= archive.length;) {
      const header = archive.subarray(offset, offset + 512)
      const name = header.subarray(0, 100).toString().replace(/\0.*$/, "")
      const field = header.subarray(124, 136).toString().replace(/\0.*$/, "").trim()
      if (!/^[0-7]+$/.test(field)) break
      const size = Number.parseInt(field, 8)
      const start = offset + 512
      if (!Number.isSafeInteger(size) || start + size > archive.length) break
      if (name === "package/axe.min.js") {
        const source = archive.subarray(start, start + size)
        if (createHash("sha256").update(source).digest("hex") !== PACKAGE.bundleSha256)
          return { status: "invalid-package", reason: "bundle-digest-mismatch" } as const
        return { status: "staged", package: PACKAGE, bundle: Uint8Array.from(source), bundleSha256: PACKAGE.bundleSha256 } as const
      }
      offset = start + Math.ceil(size / 512) * 512
    }
  } catch {
    return { status: "invalid-package", reason: "archive-invalid" } as const
  }
  return { status: "invalid-package", reason: "bundle-missing" } as const
}

export const POLICY = "lucy-axe-image-alt-v1:inert-json-images:axe-core-4.14.1:image-alt"
export const POLICY_SHA256 = createHash("sha256").update(POLICY).digest("hex")
export const RUNTIME = { version: "147.0.7727.15", target: "linux-x64", integrity: "sha256-j8XMpBxtKmzXl8MHnK8/xFZT85yyt6IjJ5kPWys1fz0=" } as const

export function images(document: Uint8Array): Array<{ alt?: string }> | undefined {
  if (document.byteLength > 64 * 1024) return
  try {
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(document))
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || Object.keys(parsed).join() !== "images" || !("images" in parsed) ||
      !Array.isArray(parsed.images) || parsed.images.length < 1 || parsed.images.length > 100 ||
      parsed.images.some((image: unknown) => !image || typeof image !== "object" || Array.isArray(image) ||
        Object.keys(image).some((key) => key !== "alt") || ("alt" in image && (typeof image.alt !== "string" || image.alt.length > 1024)))) return
    return parsed.images as Array<{ alt?: string }>
  } catch { return }
}

/** Replay only a complete result from the closed fixture, bound to the exact input and policy. */
export function replay(document: Uint8Array, raw: ResearchProcess.Outcome) {
  const input = { documentSha256: createHash("sha256").update(document).digest("hex"), policySha256: POLICY_SHA256 }
  const invalid = (reason: string) => ({ status: "acquisition-error" as const, reason, input, runtime: RUNTIME, raw })
  const source = images(document)
  if (!source) return invalid("invalid-image-metadata")
  if (raw.exitCode !== 0 || raw.timedOut || raw.overflow || raw.memoryExceeded || raw.failure || raw.stdout.truncated || raw.stderr.truncated)
    return invalid("browser-execution-failed")
  const matches = [...raw.stdout.data.toString("utf8").matchAll(/data-lucy-result="([A-Za-z0-9+/=]+)"/g)]
  if (matches.length !== 1) return invalid("browser-result-missing")
  try {
    const value = JSON.parse(Buffer.from(matches[0]![1]!, "base64").toString("utf8"))
    if (value.documentSha256 !== input.documentSha256 || value.policySha256 !== POLICY_SHA256 || value.version !== PACKAGE.version ||
      !Array.isArray(value.violations) || !Array.isArray(value.passes) || !Array.isArray(value.incomplete) || !Array.isArray(value.inapplicable) ||
      value.incomplete.length || value.inapplicable.length || value.violations.length > 1 || value.passes.length > 1 ||
      [...value.violations, ...value.passes].some((rule: { id?: string; targets?: unknown }) => rule.id !== "image-alt" || !Array.isArray(rule.targets))) return invalid("browser-result-invalid")
    const targets = (rules: Array<{ targets: unknown[] }>) => rules.flatMap((rule) => rule.targets).sort()
    const passed = source.flatMap((image, index) => Object.hasOwn(image, "alt") ? [`#lucy-image-${index}`] : []).sort()
    const failed = source.flatMap((image, index) => Object.hasOwn(image, "alt") ? [] : [`#lucy-image-${index}`]).sort()
    if (JSON.stringify(targets(value.passes)) !== JSON.stringify(passed) || JSON.stringify(targets(value.violations)) !== JSON.stringify(failed)) return invalid("browser-result-target-mismatch")
    return { status: failed.length ? "fail" as const : "pass" as const, messages: failed.length ? ["image-alt: image alternative text is missing"] : ["image-alt: no violations"], input, runtime: RUNTIME, raw }
  } catch { return invalid("browser-result-invalid") }
}

// Lazy loading keeps the pure staging and replay surface usable by Node/Playwright.
export const prepare = Effect.fn("ReviewAxeRuntime.prepare")(function* () {
  const browser = yield* Effect.promise(() => import("./axe-browser"))
  return yield* browser.prepare()
})
export const run = Effect.fn("ReviewAxeRuntime.run")(function* (input: { readonly document: Uint8Array }) {
  const browser = yield* Effect.promise(() => import("./axe-browser"))
  return yield* browser.run(input)
})
