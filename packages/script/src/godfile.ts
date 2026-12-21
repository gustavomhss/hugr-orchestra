#!/usr/bin/env bun

import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path"
import ts from "typescript"

export const TARGET_LOC = 500
export const HARD_LIMIT_LOC = 750

const SOURCE_EXTENSIONS = new Set(["ts", "tsx", "js", "jsx", "mjs", "cjs"])
const IGNORED_SEGMENTS = new Set([".git", "node_modules", "dist", "build", "coverage", ".next", ".sst", ".turbo"])
const ATLAS_PREFIX = "modules/atlas/"
const ATLAS_BOUNDARY_PREFIX = "modules/atlas/boundary/"
const ATLAS_MANIFEST = "modules/atlas/package.json"
const ATLAS_GUARD_SCRIPT = "godfile-guard"
const CODEGEN_MANIFEST = ".httpapi-codegen.json"
const LOCALE_ORACLE = "packages/app-shell/src/i18n/desktop-native.ts"

export type Finding = {
  file: string
  lines: number
  baseLines?: number
  kind: "target" | "legacy" | "waiver"
  reason?: string
}

export type Report = {
  checked: number
  warnings: Finding[]
  errors: string[]
}

function git(cwd: string, args: string[]) {
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 })
}

function sourceFile(file: string) {
  if (file.split("/").some((segment) => IGNORED_SEGMENTS.has(segment))) return false
  return SOURCE_EXTENSIONS.has(file.split(".").at(-1) ?? "")
}

// Atlas keeps its own LOC gate, covering packages/**/*.ts (not .d.ts) and harness/**/*.mjs.
// This host gate governs the rest of modules/atlas/ plus boundary. When a delegated file is skipped,
// the Atlas guard is executed, so a missing, malformed or failing delegate fails this gate closed.
function atlasDelegated(file: string) {
  if (!file.startsWith(ATLAS_PREFIX) || file.startsWith(ATLAS_BOUNDARY_PREFIX)) return false
  if (file.startsWith("modules/atlas/packages/")) return file.endsWith(".ts") && !file.endsWith(".d.ts")
  return file.startsWith("modules/atlas/harness/") && file.endsWith(".mjs")
}

function delegationError(error: unknown) {
  const failure = typeof error === "object" && error !== null ? (error as Record<string, unknown>) : {}
  const output = [failure.stderr, failure.stdout]
    .map((value) => (value === undefined || value === null ? "" : String(value).trim()))
    .find((value) => value.length > 0)
  if (output) return output.split(/\r?\n/)[0]!
  if (typeof failure.status === "number") return `exit ${failure.status}`
  return "unknown failure"
}

function checkAtlasDelegation(cwd: string): { ok: true } | { error: string } {
  const manifest = resolve(cwd, ATLAS_MANIFEST)
  if (!existsSync(manifest)) {
    return { error: `${ATLAS_MANIFEST}: missing Atlas package manifest; cannot delegate modules/atlas LOC gate.` }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(manifest, "utf8"))
  } catch {
    return { error: `${ATLAS_MANIFEST}: invalid JSON; cannot delegate modules/atlas LOC gate.` }
  }
  const scripts =
    typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as { scripts?: unknown }).scripts
      : undefined
  const command =
    typeof scripts === "object" && scripts !== null && !Array.isArray(scripts)
      ? (scripts as Record<string, unknown>)[ATLAS_GUARD_SCRIPT]
      : undefined
  if (typeof command !== "string" || command.trim() === "") {
    return {
      error: `${ATLAS_MANIFEST}: missing "${ATLAS_GUARD_SCRIPT}" script; cannot delegate modules/atlas LOC gate.`,
    }
  }
  const tokens = command.trim().split(/\s+/)
  if (tokens.length !== 2 || (tokens[0] !== "node" && tokens[0] !== "bun")) {
    return {
      error: `${ATLAS_MANIFEST}: "${ATLAS_GUARD_SCRIPT}" must run one script path with node or bun; cannot delegate modules/atlas LOC gate.`,
    }
  }
  const atlasRoot = resolve(cwd, "modules/atlas")
  const script = resolve(atlasRoot, tokens[1]!)
  const scriptPath = relative(atlasRoot, script)
  if (
    scriptPath === "" ||
    scriptPath === ".." ||
    scriptPath.startsWith(`..${sep}`) ||
    isAbsolute(scriptPath)
  ) {
    return { error: `${ATLAS_MANIFEST}: "${ATLAS_GUARD_SCRIPT}" script escapes modules/atlas; cannot delegate modules/atlas LOC gate.` }
  }
  if (!existsSync(script)) {
    return { error: `${ATLAS_MANIFEST}: delegated godfile-guard script ${tokens[1]} is missing.` }
  }
  try {
    execFileSync(process.execPath, [script], {
      cwd,
      env: { ...process.env, GODFILE_GUARD_ROOT: atlasRoot },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    })
    return { ok: true }
  } catch (error) {
    return { error: `${ATLAS_MANIFEST}: delegated Atlas godfile-guard failed: ${delegationError(error)}` }
  }
}

type ManifestLedger = {
  path: string
  files: Set<string> | null
}

type LocaleOracle = {
  locales: Set<string>
} | {
  error: string
}

function codegenManifests(cwd: string, listing: string[]) {
  const ledgers = new Map<string, ManifestLedger>()
  const errors: string[] = []

  for (const path of listing) {
    if (basename(path) !== CODEGEN_MANIFEST) continue
    const directory = dirname(path)
    const full = resolve(cwd, path)
    if (!existsSync(full)) {
      errors.push(`${path}: generated-file manifest is missing; restore it or remove the generated directory.`)
      ledgers.set(directory, { path, files: null })
      continue
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(readFileSync(full, "utf8"))
    } catch {
      errors.push(`${path}: invalid JSON in generated-file manifest.`)
      ledgers.set(directory, { path, files: null })
      continue
    }
    if (!Array.isArray(parsed) || parsed.length === 0) {
      errors.push(`${path}: expected a non-empty JSON array of generated file names.`)
      ledgers.set(directory, { path, files: null })
      continue
    }
    const entries: unknown[] = parsed
    if (
      entries.some(
        (entry) =>
          typeof entry !== "string" ||
          entry.length === 0 ||
          entry === "." ||
          entry === ".." ||
          entry === CODEGEN_MANIFEST ||
          entry.includes("/") ||
          entry.includes("\\"),
      ) ||
      new Set(entries).size !== entries.length
    ) {
      errors.push(`${path}: generated file entries must be unique safe file names in the manifest directory.`)
      ledgers.set(directory, { path, files: null })
      continue
    }
    ledgers.set(directory, {
      path,
      files: new Set(entries.filter((entry): entry is string => typeof entry === "string")),
    })
  }

  return { ledgers, errors }
}

function manifestFor(file: string, ledgers: Map<string, ManifestLedger>) {
  let directory = dirname(file)
  while (true) {
    const ledger = ledgers.get(directory)
    if (ledger) return { directory, ledger }
    const parent = dirname(directory)
    if (parent === directory) return undefined
    directory = parent
  }
}

function localeDictionary(file: string) {
  const segments = file.split("/")
  if (segments.at(-2) !== "i18n") return undefined
  const name = segments.at(-1) ?? ""
  if (!/^[a-z]{2,3}\.ts$/.test(name)) return undefined
  return name.slice(0, -3)
}

function generatedPath(file: string, ledgers: Map<string, ManifestLedger>) {
  return manifestFor(file, ledgers) !== undefined || localeDictionary(file) !== undefined || file.endsWith(".gen.ts")
}

function readLocaleOracle(cwd: string): LocaleOracle {
  const full = resolve(cwd, LOCALE_ORACLE)
  if (!existsSync(full)) {
    return { error: `${LOCALE_ORACLE}: locale oracle is missing; cannot classify i18n dictionaries.` }
  }
  const source = ts.createSourceFile(full, readFileSync(full, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const declarations = source.statements.flatMap((statement) =>
    ts.isVariableStatement(statement)
      ? statement.declarationList.declarations.filter(
          (declaration) =>
            ts.isIdentifier(declaration.name) && declaration.name.text === "DESKTOP_NATIVE_LOCALES",
        )
      : [],
  )
  const declaration = declarations[0]
  if (declarations.length !== 1 || !declaration?.initializer) {
    return { error: `${LOCALE_ORACLE}: expected one DESKTOP_NATIVE_LOCALES declaration with an array literal.` }
  }
  let initializer = declaration.initializer
  while (
    ts.isAsExpression(initializer) ||
    ts.isSatisfiesExpression(initializer) ||
    ts.isParenthesizedExpression(initializer)
  )
    initializer = initializer.expression
  if (!ts.isArrayLiteralExpression(initializer)) {
    return { error: `${LOCALE_ORACLE}: DESKTOP_NATIVE_LOCALES must be initialized by an array literal.` }
  }
  const locales = new Set<string>()
  for (const element of initializer.elements) {
    if (!ts.isStringLiteral(element) && !ts.isNoSubstitutionTemplateLiteral(element)) {
      return { error: `${LOCALE_ORACLE}: DESKTOP_NATIVE_LOCALES must contain only string literal entries.` }
    }
    if (!/^[a-z]{2,3}$/.test(element.text)) {
      return { error: `${LOCALE_ORACLE}: invalid locale entry "${element.text}" in DESKTOP_NATIVE_LOCALES.` }
    }
    if (locales.has(element.text)) {
      return { error: `${LOCALE_ORACLE}: duplicate locale "${element.text}" in DESKTOP_NATIVE_LOCALES.` }
    }
    locales.add(element.text)
  }
  if (locales.size === 0) {
    return { error: `${LOCALE_ORACLE}: DESKTOP_NATIVE_LOCALES extracted EMPTY; refusing to classify i18n dictionaries.` }
  }
  return { locales }
}

export function countLoc(text: string) {
  return text.split(/\r\n|\r|\n/).filter((line) => line.trim().length > 0).length
}

function baseFileLoc(cwd: string, base: string, file: string) {
  try {
    git(cwd, ["cat-file", "-e", `${base}:${file}`])
    return countLoc(git(cwd, ["show", `${base}:${file}`]))
  } catch {
    return undefined
  }
}

// Only moves within the governed source set retain the old path's baseline and waiver standing.
// -l0 lifts the rename limit, so a whole-package move still pairs every file.
function renamedFrom(cwd: string, base: string, governed: (file: string) => boolean) {
  const fields = git(cwd, ["diff", "--name-status", "-z", "-M", "-l0", "--diff-filter=R", base]).split("\0")
  const map = new Map<string, string>()
  for (let index = 0; index + 2 < fields.length; index += 3) {
    if (governed(fields[index + 1]!) && governed(fields[index + 2]!)) map.set(fields[index + 2]!, fields[index + 1]!)
  }
  return map
}

function mergeBase(cwd: string, baseRef: string) {
  try {
    return git(cwd, ["merge-base", baseRef, "HEAD"]).trim()
  } catch {
    return undefined
  }
}

// The baseline must be the merge-base. Falling back to the target tip turns a later reduction on the target into
// apparent growth on a topic branch that never touched the file, so an unresolved ancestor fails closed instead.
function resolveBase(cwd: string, baseRef: string) {
  return mergeBase(cwd, baseRef)
}

type Waiver = {
  maximumLines: number
  reason: string
  authorizedBy: string
  authorizedAt: string
}

function waivers(cwd: string): { entries: Record<string, Waiver>; errors: string[] } {
  const file = resolve(cwd, "godfile-waivers.json")
  if (!existsSync(file)) return { entries: {}, errors: [] }
  try {
    const value = JSON.parse(readFileSync(file, "utf8")) as { waivers?: unknown }
    if (
      !value.waivers ||
      typeof value.waivers !== "object" ||
      Array.isArray(value.waivers) ||
      Object.keys(value.waivers).length === 0
    ) {
      return { entries: {}, errors: ["godfile-waivers.json: expected non-empty waivers object"] }
    }
    const entries = value.waivers as Record<string, Waiver>
    const errors = Object.entries(entries).flatMap(([path, entry]) => {
      if (
        !entry ||
        !Number.isSafeInteger(entry.maximumLines) ||
        entry.maximumLines <= HARD_LIMIT_LOC ||
        !entry.reason?.trim() ||
        !entry.authorizedBy?.trim() ||
        !entry.authorizedAt?.trim()
      ) {
        return [`godfile-waivers.json: invalid waiver for ${path}`]
      }
      return []
    })
    return { entries, errors }
  } catch {
    return { entries: {}, errors: ["godfile-waivers.json: invalid JSON"] }
  }
}

export function runGodfileGate(input: { cwd: string; baseRef: string }): Report {
  const base = resolveBase(input.cwd, input.baseRef)
  if (!base) {
    return {
      checked: 0,
      warnings: [],
      errors: [
        `Cannot resolve merge-base for ${input.baseRef}; fetch the target branch with full history (not a shallow tip) and set GODFILE_BASE_REF to it.`,
      ],
    }
  }

  const listing = git(input.cwd, ["ls-files", "-co", "--exclude-standard", "-z"]).split("\0").filter(Boolean)
  const manifests = codegenManifests(input.cwd, listing)
  const errors = [...manifests.errors]
  let loadedOracle: LocaleOracle | undefined
  const localeOracle = () => {
    const oracle = loadedOracle ?? (loadedOracle = readLocaleOracle(input.cwd))
    if ("error" in oracle && !errors.includes(oracle.error)) errors.push(oracle.error)
    return oracle
  }
  const files: string[] = []
  let delegation: { ok: true } | { error: string } | undefined

  for (const file of listing) {
    if (!existsSync(resolve(input.cwd, file)) || !sourceFile(file)) continue
    const delegated = atlasDelegated(file)
    if (delegated) {
      if (delegation === undefined) delegation = checkAtlasDelegation(input.cwd)
      if ("error" in delegation && !errors.includes(delegation.error)) errors.push(delegation.error)
    }
    const manifest = manifestFor(file, manifests.ledgers)
    if (manifest) {
      if (manifest.ledger.files === null) continue
      if (manifest.directory === dirname(file) && manifest.ledger.files.has(basename(file))) continue
      errors.push(
        `${file}: source file in generated directory is not listed in ${manifest.ledger.path}; regenerate it or move it out of the generated directory.`,
      )
      continue
    }
    const locale = localeDictionary(file)
    if (locale !== undefined) {
      const oracle = localeOracle()
      if ("error" in oracle) continue
      if (!oracle.locales.has(locale)) {
        errors.push(`${file}: locale dictionary "${locale}" is not declared in ${LOCALE_ORACLE} DESKTOP_NATIVE_LOCALES.`)
        continue
      }
      continue
    }
    if (file.endsWith(".gen.ts")) continue
    if (delegated) continue
    files.push(file)
  }

  if (files.length === 0) {
    return {
      checked: 0,
      warnings: [],
      errors: [...errors, "Godfile gate discovered zero source files; refusing vacuous pass."],
    }
  }

  const warnings: Finding[] = []
  const moved = renamedFrom(
    input.cwd,
    base,
    (file) => sourceFile(file) && !atlasDelegated(file) && !generatedPath(file, manifests.ledgers),
  )
  const waiverLedger = waivers(input.cwd)
  errors.push(...waiverLedger.errors)
  const seenWaivers = new Set<string>()

  for (const file of files) {
    const lines = countLoc(readFileSync(resolve(input.cwd, file), "utf8"))
    if (lines <= TARGET_LOC) continue

    if (lines <= HARD_LIMIT_LOC) {
      warnings.push({ file, lines, kind: "target" })
      continue
    }

    const basePath = moved.get(file) ?? file
    const baseLines = baseFileLoc(input.cwd, base, basePath)
    // Prefer an explicit destination waiver; an old duplicate remains unseen and fails as stale.
    const waiverPath = waiverLedger.entries[file] ? file : basePath
    const waiver = waiverLedger.entries[waiverPath]
    if (waiver && baseLines !== undefined) seenWaivers.add(waiverPath)
    if (baseLines !== undefined && lines <= baseLines) {
      warnings.push({ file, lines, baseLines, kind: "legacy" })
      continue
    }

    if (waiver && baseLines !== undefined) {
      if (lines <= waiver.maximumLines) {
        warnings.push({ file, lines, baseLines, kind: "waiver", reason: waiver.reason })
        continue
      }
      errors.push(`${file}: ${lines} LOC exceeds approved waiver maximum ${waiver.maximumLines}.`)
      continue
    }

    const baseline = baseLines === undefined ? "new file" : `base ${baseLines} LOC`
    errors.push(`${file}: ${lines} LOC exceeds ${HARD_LIMIT_LOC} (${baseline}). Split file or reduce it.`)
  }

  for (const file of Object.keys(waiverLedger.entries)) {
    if (seenWaivers.has(file)) continue
    errors.push(`godfile-waivers.json: stale waiver for ${file}; reduce/remove it or restore the named legacy file.`)
  }

  return { checked: files.length, warnings, errors }
}

export function formatGodfileReport(report: Report) {
  const lines = [
    `Godfile: ${report.checked} source files, ${report.warnings.length} warnings, ${report.errors.length} errors.`,
  ]

  for (const finding of report.warnings) {
    if (finding.kind === "target")
      lines.push(`WARN ${finding.file}: ${finding.lines} LOC exceeds target ${TARGET_LOC}.`)
    if (finding.kind === "legacy") {
      lines.push(
        `WARN ${finding.file}: ${finding.lines} LOC exceeds hard limit ${HARD_LIMIT_LOC}; legacy base ${finding.baseLines} LOC did not grow.`,
      )
    }
    if (finding.kind === "waiver") {
      lines.push(
        `WARN ${finding.file}: ${finding.lines} LOC under approved waiver maximum; ${finding.reason ?? "no reason"}.`,
      )
    }
  }
  for (const error of report.errors) lines.push(`ERROR ${error}`)
  return lines.join("\n")
}
