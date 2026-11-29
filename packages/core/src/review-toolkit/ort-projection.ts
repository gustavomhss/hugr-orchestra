export * as ReviewOrtProjection from "./ort-projection"

import { Option, Schema } from "effect"

const Input = Schema.fromJsonString(Schema.Struct({
  repository: Schema.Struct({ config: Schema.Record(Schema.String, Schema.Unknown) }),
  analyzer: Schema.Struct({ result: Schema.Struct({ packages: Schema.Array(Schema.Struct({
    id: Schema.String,
    declared_licenses: Schema.Array(Schema.String),
    concluded_license: Schema.optional(Schema.NullOr(Schema.String)),
  })) }) }),
}))

/** Project only dependency identity and asserted license data; repository configuration is never forwarded. */
export function project(document: Uint8Array) {
  if (!document.byteLength || document.byteLength > 4 * 1024 * 1024) return
  const decoded = Schema.decodeUnknownOption(Input)(new TextDecoder().decode(document))
  if (Option.isNone(decoded) || Object.keys(decoded.value.repository.config).length) return
  const packages = decoded.value.analyzer.result.packages
  if (!packages.length || packages.length > 5000 || new Set(packages.map((item) => item.id)).size !== packages.length) return
  if (packages.some((item) => !/^[a-zA-Z0-9_.+-]+:[a-zA-Z0-9_.@/-]*:[a-zA-Z0-9_.@/-]+:[a-zA-Z0-9_.+-]+$/.test(item.id) ||
    item.id.length > 512 || item.declared_licenses.length > 32 || item.declared_licenses.some((license) =>
      !license.trim() || license.length > 256 || /[\x00-\x1f\x7f]/.test(license)) ||
    (item.concluded_license != null && (!item.concluded_license.trim() || item.concluded_license.length > 256 ||
      /[\x00-\x1f\x7f]/.test(item.concluded_license))))) return
  const vcs = { type: "", url: "", revision: "", path: "" }
  const artifact = { url: "", hash: { value: "NONE", algorithm: "NONE" } }
  return Buffer.from(JSON.stringify({
    repository: { vcs, vcs_processed: vcs, config: {} },
    analyzer: {
      start_time: "1970-01-01T00:00:00Z", end_time: "1970-01-01T00:00:00Z",
      environment: {}, config: {}, result: { projects: [], packages: packages.map((item) => ({
        id: item.id, declared_licenses: item.declared_licenses,
        ...(item.concluded_license == null ? {} : { concluded_license: item.concluded_license }),
        description: "", homepage_url: "", binary_artifact: artifact, source_artifact: artifact, vcs, vcs_processed: vcs,
      })) },
    },
  }))
}

/** Count only the facts admitted by the projection, independent of the evaluator's stdout. */
export function missing(projection: Uint8Array) {
  const decoded = Schema.decodeUnknownOption(Input)(new TextDecoder().decode(projection))
  if (Option.isNone(decoded)) return
  return decoded.value.analyzer.result.packages.filter((item) =>
    item.concluded_license == null && item.declared_licenses.length === 0).length
}
