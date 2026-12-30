// @atlas/cli — src/own-export-cli.ts  (R7 / D21: `atlas own-export <unit...> --out <file>`)
//
// Writes the reviewed-snapshot input of `scripts/materialize-own-snapshot.mjs` from the live store (adapter-io
// `buildOwnExport` over the composed `own` leg). It never writes OWN-SNAPSHOT.json itself: a person reviews the file,
// then the materializer checks it against git and writes the snapshot and the static Own skills.

import { existsSync, realpathSync, writeFileSync } from "node:fs"
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path"
import { buildOwnExport, buildOwnReviewPreparation } from "@atlas/adapter-io"
import type { OwnExport, OwnReviewPreparation } from "@atlas/adapter-io"
import { flagName, parse } from "./parse.js"
import type { CliDeps } from "./cli.js"
import type { CliVerdict } from "./render.js"
import { flagValue, NOT_COMPOSED, opsOutcome, opsRefusal, opsUsage } from "./ops-common.js"

export const OWN_EXPORT_INVARIANT =
  "OWN-EXPORT (D21): a reviewed Own snapshot is built from the live store's own briefings and HEAD's blobs and is refused while any fact in it is not FRESH; the materializer, never this command, writes OWN-SNAPSHOT.json"

/** What the runner reads through — injected so a test needs no composed runtime. */
export interface OwnExportPorts {
  readonly repoPath: string
  readonly prepareUnits?: ((units: readonly string[], project: string) => OwnReviewPreparation) | undefined
  /** Absent when the runtime is not composed (no `own` leg). */
  readonly exportUnits: ((units: readonly string[], project?: string) => OwnExport) | undefined
}

/** The production ports: the repository at cwd and the composed `own` leg. */
export function ownExportPorts(deps: CliDeps): OwnExportPorts {
  const repoPath = process.cwd()
  const own = deps.own
  return {
    repoPath,
    exportUnits: own === undefined ? undefined : (units, project) =>
      buildOwnExport(repoPath, own, units, project === undefined ? {} : { hostProjectId: project }),
    prepareUnits: own === undefined ? undefined : (units, project) =>
      buildOwnReviewPreparation(repoPath, own, units, project),
  }
}

export function runOwnExport(
  ports: OwnExportPorts,
  positionals: readonly string[],
  flags: Readonly<Record<string, string>>,
): CliVerdict {
  if (positionals.length === 0) return opsUsage("own-export requires at least one <unit>: a repository path such as packages/cli")
  const out = flagValue(flags, "out")
  if (out === undefined) return opsUsage("own-export requires --out <file>: where the reviewed snapshot is written")
  const target = resolve(ports.repoPath, out)
  if (target.split(sep).includes(".atlas")) {
    return opsUsage("own-export: --out may not be inside .atlas — the materializer refuses input from there")
  }
  if (ports.exportUnits === undefined) return opsUsage(NOT_COMPOSED)
  const project = flagValue(flags, "project")
  if (!project && (flags["project"] !== undefined || existsSync(resolve(ports.repoPath, "docs/atlas-ownership/inventory.json"))))
    return opsUsage("own-export: host export requires --project <id>")
  const prepare = flags["prepare-review"]
  if (prepare !== undefined) {
    const validated = preparationArguments(ports.repoPath, positionals, flags)
    if (typeof validated === "string") return opsUsage(validated)
    if (ports.prepareUnits === undefined) return opsUsage(NOT_COMPOSED)
    const external = validated.target
    const prepared = ports.prepareUnits(positionals, validated.project)
    if (!prepared.ok) return opsRefusal(`own-export: ${prepared.reason}`)
    if (preparationTarget(ports.repoPath, target) !== external)
      return opsRefusal("own-export: preparation output location changed")
    const refusal = writeOutput(external, prepared.preparation)
    if (refusal !== undefined) return refusal
    return opsOutcome("OWN-PREPARE: publication remains HOLD; preparation is not a snapshot",
      "review evidence and commit independently approved decisions before final export", [
        `publication: ${prepared.preparation.publication}`,
        `prepared SHA: ${prepared.preparation.sourceRevision}`,
        `minimum reciprocal review units: ${prepared.preparation.minimumReciprocalReviewUnits.length}`,
      ])
  }
  const exported = ports.exportUnits(positionals, project)
  if (!exported.ok) return opsRefusal(`own-export: ${exported.reason}`)
  const refusal = writeOutput(target, exported.snapshot)
  if (refusal !== undefined) return refusal
  return opsOutcome(
    OWN_EXPORT_INVARIANT,
    project ? "review all facts, territory decisions and relations before materializing the host snapshot" :
    `review ${out}, then \`npm run own-snapshot-materialize -- ${out}\` writes OWN-SNAPSHOT.json and the static Own skills`,
    [
      `snapshot: ${exported.snapshot.snapshot} (${exported.snapshot.units.length} unit(s))`,
      ...exported.rebuilt.map((unit) => `rebuilt ${unit}`),
      ...exported.carried.map((unit) => `carried ${unit} — unchanged from the committed OWN-SNAPSHOT.json`),
    ],
  )
}

// Intercept even malformed attempts before the default runtime can recover/replay.
export async function runOwnPreparationInvocation(
  argv: readonly string[],
  repo: string,
  prepare: () => Promise<OwnExportPorts | CliVerdict>,
): Promise<CliVerdict | undefined> {
  if (argv[0] !== "own-export") return undefined
  const parsed = parse(argv)
  if (!parsed.ok) return argv.slice(1).some((arg) => flagName(arg) === "prepare-review")
    ? opsUsage(parsed.error) : undefined
  if (!Object.hasOwn(parsed.flags, "prepare-review")) return undefined
  const validated = preparationArguments(repo, parsed.positionals, parsed.flags)
  if (typeof validated === "string") return opsUsage(validated)
  try {
    const ports = await prepare()
    if ("exitCode" in ports) return ports
    return runOwnExport(ports, parsed.positionals, parsed.flags)
  } catch {
    return opsRefusal("own-export: could not prepare current evidence; no publication is authorized")
  }
}

function preparationArguments(repo: string, units: readonly string[], flags: Readonly<Record<string, string>>) {
  const project = flagValue(flags, "project")
  if (flags["prepare-review"] !== "true" || project === undefined || !units.length)
    return "own-export: --prepare-review is a boolean flag and requires --project <id> and at least one unit"
  const out = flagValue(flags, "out")
  if (out === undefined) return "own-export: preparation requires --out <new-external-file>"
  const target = preparationTarget(repo, resolve(repo, out))
  if (target === undefined)
    return "own-export: preparation output must be a new file outside the checkout and control directories"
  return { project, target }
}

function preparationTarget(repo: string, target: string): string | undefined {
  const fold = (value: string) => process.platform === "linux" ? value : value.toLowerCase()
  const outside = (root: string, path: string) => {
    const step = relative(fold(root), fold(path))
    return isAbsolute(step) || step === ".." || step.startsWith(`..${sep}`)
  }
  const safe = (path: string) => !path.split(sep).some((part) => [".atlas", ".git", ".orchestra"].includes(part.toLowerCase()))
  if (!outside(resolve(repo), target) || !safe(target)) return undefined
  try {
    const canonical = resolve(realpathSync(dirname(target)), basename(target))
    return outside(realpathSync(repo), canonical) && safe(canonical) && !existsSync(canonical) ? canonical : undefined
  } catch {
    return undefined
  }
}

function writeOutput(target: string, value: unknown): CliVerdict | undefined {
  try {
    if (realpathSync(dirname(target)).split(sep).includes(".atlas")) return opsRefusal("own-export: output inside .atlas")
    writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx", mode: 0o600 })
    return undefined
  } catch {
    return opsRefusal("own-export: --out must be a new file in a writable directory")
  }
}
