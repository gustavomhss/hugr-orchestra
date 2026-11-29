export * as ReviewAxeRuntime from "./axe-runtime"

import { createHash } from "node:crypto"
import { gunzipSync } from "node:zlib"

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
