/** Supplemental C2 oracle. This file never grants native authority. */
import { closeSync, constants, openSync, readFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { dirname, isAbsolute, join } from "node:path"
import { pathToFileURL } from "node:url"

const [errorPath, recordPath] = process.argv.slice(2)
if (process.platform !== "linux" || Bun.version !== "1.3.14") {
  throw new Error("Actual Linux and exact Bun 1.3.14 are required")
}
if (!errorPath || !recordPath || !isAbsolute(errorPath) || recordPath !== join(dirname(errorPath), "record.ts")) {
  throw new Error("An absolute error.ts and its actual adjacent record.ts are required")
}
if (!errorPath.endsWith("/error.ts")) throw new Error("The supplied module must be error.ts")
const readonlyPaths = [import.meta.path, errorPath, recordPath].map((path) => {
  try {
    const descriptor = openSync(path, constants.O_WRONLY)
    closeSync(descriptor)
    return false
  } catch (error) {
    return (error as { code?: string }).code === "EROFS"
  }
})
const readonly = readonlyPaths.every(Boolean)
if (!readonly) throw new Error("Oracle and both input copies must be on the enforced readonly filesystem")
const digest = (path: string) => {
  const raw = readFileSync(path)
  return { bytes: raw.byteLength, sha256: createHash("sha256").update(raw).digest("hex") }
}
const before = { error: digest(errorPath), record: digest(recordPath) }
const subject = await import(pathToFileURL(errorPath).href)
if (typeof subject.errorMessage !== "function" || typeof subject.errorFormat !== "function") {
  throw new Error("The supplied module does not export the actual error functions")
}
const expectedJSON = '{\n  "code": "E_BAD"\n}'
function check(id: "top-message-getter" | "nested-message-getter") {
  const sentinel = Object.freeze({ kind: "C2-outside-String", id })
  let getterCalls = 0
  let coercionCalls = 0
  const input = Object.assign(Object.create(null), { code: "E_BAD" })
  const owner = id === "top-message-getter" ? input : Object.create(null)
  Object.defineProperty(owner, "message", {
    enumerable: false,
    get() { getterCalls++; throw sentinel },
  })
  if (owner !== input) Object.defineProperty(input, "data", { value: owner, enumerable: false })
  Object.defineProperty(input, Symbol.toPrimitive, {
    enumerable: false,
    value() { coercionCalls++; return "UNEXPECTED_STRING_COERCION" },
  })
  let formatThrew = false
  let formatted: unknown
  try { formatted = subject.errorFormat(input) } catch { formatThrew = true }
  const formatGetterCalls = getterCalls
  const formatCoercionCalls = coercionCalls
  let threw = false
  let sameSentinel = false
  let returned: unknown
  try { returned = subject.errorMessage(input) } catch (error) {
    threw = true
    sameSentinel = error === sentinel
  }
  const formatExact = !formatThrew && formatted === expectedJSON
  const passed = formatExact && formatGetterCalls === 0 && formatCoercionCalls === 0 &&
    threw && sameSentinel && getterCalls === 1 && coercionCalls === 0
  return {
    id, outcome: passed ? "PASS" : "FAIL", formatExact, formatThrew,
    formatGetterCalls, formatCoercionCalls, threw, sameSentinel, getterCalls, coercionCalls,
    returnedFormattedJSON: !threw && returned === expectedJSON,
  }
}
const cases = [check("top-message-getter"), check("nested-message-getter")]
const after = { error: digest(errorPath), record: digest(recordPath) }
const sourcesUnchanged = JSON.stringify(before) === JSON.stringify(after)
const passed = sourcesUnchanged && cases.every((item) => item.outcome === "PASS")
const result = {
  schema: "sol-c2-supplement-oracle-r14",
  scope: "outside-String-message-getter-propagation-only",
  platform: process.platform, bunVersion: Bun.version, readonlyFilesystem: readonly,
  suppliedSources: before, suppliedSourcesUnchanged: sourcesUnchanged,
  caseCount: cases.length, cases, outcome: passed ? "PASS" : "FAIL",
  historicalBNExecuted: false, nativeCandidateCAttested: false, nativeAuthorityCreated: false,
}
process.stdout.write(JSON.stringify(result) + "\n")
process.exitCode = passed ? 0 : 1
