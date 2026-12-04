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
const expectedMessage = "symbol primitive diagnostic"

function check(id: "competing-throws" | "competing-returns") {
  let symbolCalls = 0
  const symbolHints: string[] = []
  let toStringCalls = 0
  let valueOfCalls = 0
  const input = Object.assign(Object.create(null), { code: "E_BAD" })
  Object.defineProperties(input, {
    [Symbol.toPrimitive]: {
      value(hint: string) { symbolCalls++; symbolHints.push(hint); return expectedMessage },
      enumerable: false,
    },
    toString: {
      value() {
        toStringCalls++
        if (id === "competing-throws") throw new Error("unexpected toString")
        return "competing toString diagnostic"
      },
      enumerable: false,
    },
    valueOf: {
      value() {
        valueOfCalls++
        if (id === "competing-throws") throw new Error("unexpected valueOf")
        return "competing valueOf diagnostic"
      },
      enumerable: false,
    },
  })
  const keys = Reflect.ownKeys(input)
  const descriptors = keys.map((key) => Object.getOwnPropertyDescriptor(input, key))
  let formatThrew = false
  let formatted: unknown
  try { formatted = subject.errorFormat(input) } catch { formatThrew = true }
  const formatSymbolCalls = symbolCalls
  const formatToStringCalls = toStringCalls
  const formatValueOfCalls = valueOfCalls
  let messageThrew = false
  let message: unknown
  try { message = subject.errorMessage(input) } catch { messageThrew = true }
  const unchanged = Reflect.ownKeys(input).length === keys.length && keys.every((key, index) => {
    const original = descriptors[index]
    const current = Object.getOwnPropertyDescriptor(input, key)
    return original !== undefined && current !== undefined &&
      original.value === current.value && original.get === current.get && original.set === current.set &&
      original.enumerable === current.enumerable && original.configurable === current.configurable &&
      original.writable === current.writable
  }) && Object.getPrototypeOf(input) === null
  const formatExact = !formatThrew && formatted === expectedJSON
  const messageExact = !messageThrew && message === expectedMessage
  const passed = formatExact && formatSymbolCalls === 0 && formatToStringCalls === 0 &&
    formatValueOfCalls === 0 && messageExact && symbolCalls === 1 && toStringCalls === 0 &&
    valueOfCalls === 0 && symbolHints.length === 1 && symbolHints[0] === "string" && unchanged
  return {
    id, outcome: passed ? "PASS" : "FAIL", formatExact, formatThrew,
    formatSymbolCalls, formatToStringCalls, formatValueOfCalls,
    messageExact, messageThrew, symbolCalls, symbolHints, toStringCalls, valueOfCalls, inputUnchanged: unchanged,
  }
}

const cases = [check("competing-throws"), check("competing-returns")]
const after = { error: digest(errorPath), record: digest(recordPath) }
const sourcesUnchanged = JSON.stringify(before) === JSON.stringify(after)
const passed = sourcesUnchanged && cases.every((item) => item.outcome === "PASS")
const result = {
  schema: "sol-c2-coercion-oracle-r15",
  scope: "successful-String-once-with-competing-named-methods",
  platform: process.platform, bunVersion: Bun.version, readonlyFilesystem: readonly, readonlyMounts,
  suppliedSources: before, suppliedSourcesUnchanged: sourcesUnchanged,
  caseCount: cases.length, cases, outcome: passed ? "PASS" : "FAIL",
  historicalBNExecuted: false, nativeCandidateCAttested: false, nativeAuthorityCreated: false,
}
process.stdout.write(JSON.stringify(result) + "\n")
process.exitCode = passed ? 0 : 1
