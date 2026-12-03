/** Supplemental C2 oracle. This file never grants native authority. */
import { closeSync, constants, openSync, readFileSync, realpathSync } from "node:fs"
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
const decodeMountPath = (value: string) =>
  value.replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(Number.parseInt(octal, 8)))
const mountRows = readFileSync("/proc/self/mountinfo", "utf8").trimEnd().split("\n").map((line) => {
  const halves = line.split(" - ")
  if (halves.length !== 2) throw new Error("Malformed kernel mountinfo separator")
  const fields = halves[0].split(" ")
  if (fields.length < 6 || !/^\d+$/.test(fields[0])) throw new Error("Malformed kernel mountinfo fields")
  return {
    mountID: Number(fields[0]),
    mountPoint: decodeMountPath(fields[4]),
    mountOptions: fields[5].split(","),
  }
})
const readonlyMounts = [import.meta.path, errorPath, recordPath].map((inputPath) => {
  const path = realpathSync(inputPath)
  const matches = mountRows.filter((entry) => entry.mountPoint === path)
  if (matches.length !== 1 || !matches[0].mountOptions.includes("ro") ||
      matches[0].mountOptions.includes("rw")) {
    throw new Error("An exact readonly kernel mount is required for each oracle/input path: " + path)
  }
  let errno: string | null = null
  try {
    const descriptor = openSync(path, constants.O_WRONLY)
    closeSync(descriptor)
  } catch (error) {
    errno = String((error as { code?: string }).code ?? "UNKNOWN")
  }
  return {
    path, mountID: matches[0].mountID, mountOptions: matches[0].mountOptions, errno,
    readonly: errno === "EROFS" || errno === "EACCES",
  }
})
const readonly = readonlyMounts.every((entry) => entry.readonly)
if (!readonly) throw new Error("Oracle/input readonly mount denied-write check failed: " + JSON.stringify(readonlyMounts))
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
  const sentinel = Object.freeze(new TypeError("C2-outside-String:" + id))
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
  platform: process.platform, bunVersion: Bun.version, readonlyFilesystem: readonly, readonlyMounts,
  suppliedSources: before, suppliedSourcesUnchanged: sourcesUnchanged,
  caseCount: cases.length, cases, outcome: passed ? "PASS" : "FAIL",
  historicalBNExecuted: false, nativeCandidateCAttested: false, nativeAuthorityCreated: false,
}
process.stdout.write(JSON.stringify(result) + "\n")
process.exitCode = passed ? 0 : 1
