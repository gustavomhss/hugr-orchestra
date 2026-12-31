// Plans the shards of test.yml from measured times, so a new test file rebalances the lanes instead of lengthening one.
// Runs on Node 24 (type stripping) as well as Bun: the plan job installs nothing.
//
// Plan:    node packages/script/src/test-plan.ts plan               writes `unit`, `e2e` and `e2e_shards` to $GITHUB_OUTPUT
// Shard:   node packages/script/src/test-plan.ts shard <package directory> <linux|windows> <shard> <shards>
//                                                      prints the test files of one shard, one per line
// Refresh: node packages/script/src/test-plan.ts refresh <junit directory>   (see .orchestra/skills/ci-lanes-maintenance)
//
// packages/script/src/test-timings.json holds seconds of test time on the CI runner. A job's test time is `target`, the shard count of
// a package is ceil(total * margin / target), and files go to the lightest shard first (longest first). A file with no
// timing weighs its size at the seconds-per-byte of the files that have one.
import { appendFileSync, existsSync, lstatSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"

const root = path.join(import.meta.dirname, "../../..")
const timingsFile = path.join(import.meta.dirname, "test-timings.json")

export type Platform = "linux" | "windows"

export type Timings = {
  // Seconds of test time per job, after `overhead`. `e2e` sizes the Playwright shards.
  target: Record<Platform | "e2e", number>
  // How much slower a file runs in a sharded job than in the measuring run (Bun startup per file, omni, antivirus on
  // Windows). Round 1 of the epic ran Windows shards at 1.0 to 1.6 times their measured time with one at 1.57 or worse.
  overhead: Record<Platform, number>
  // Headroom for the imbalance longest-first packing leaves.
  margin: number
  // Concurrent hosted jobs the account allows, and the jobs of test.yml outside this plan.
  budget: { limit: number; fixed: number }
  // Seconds per test file of a sharded package, keyed `<package directory>:<platform>`, measured by a cold run.
  files: Record<string, Record<string, number>>
  // Declared scheduling floors, separate from cold-run measurements. Same keys as `files`.
  reserves?: Record<string, Record<string, number>>
  // Scheduling evidence, including estimates that must not be mistaken for platform measurements.
  provenance?: Record<string, unknown>
  // Seconds per sharded package in total, keyed `<package directory>`.
  totals: Record<string, Record<Platform, number>>
}

export function shardCount(seconds: number, target: number, margin: number) {
  return Math.max(1, Math.ceil((seconds * margin) / target))
}

// Size from the larger of the measured total and current file weights, scaled by platform overhead.
export function packageShards(timings: Timings, directory: string, platform: Platform) {
  if (directory === "apps/desktop") return desktopAnchors.length
  if (directory === "packages/app-shell") return browserControls(platform).length
  if (directory === "packages/server" && platform === "windows") return serverWindowsAnchors.length
  if (directory === "modules/atlas/boundary") return platform === "windows" ? 2 : 1
  if (directory === "modules/maestro/coordination" && platform === "windows") return maestroWindowsBins(timings).length
  const total = timings.totals[directory]?.[platform]
  if (total === undefined) return 1
  const weights = weigh(directory, timings.files[`${directory}:${platform}`] ?? {}, total, UNTIMED_FLOOR, timings.reserves?.[`${directory}:${platform}`])
  const seconds = Math.round(weights.reduce((sum, entry) => sum + entry.weight, 0) * 1000) / 1000
  return shardCount(Math.max(total, seconds) * timings.overhead[platform], timings.target[platform], timings.margin)
}

// Longest-processing-time first: each item goes to the currently lightest bin. Deterministic for equal weights.
export function balance(items: { name: string; weight: number }[], bins: number, anchors: string[] = []) {
  if (anchors.length > bins || new Set(anchors).size !== anchors.length) throw new Error("Invalid shard control anchors")
  const result = Array.from({ length: bins }, (_, index) => {
    const name = anchors[index]
    if (name === undefined) return { seconds: 0, names: [] as string[] }
    const anchor = items.find((item) => item.name === name)
    if (!anchor) throw new Error(`Missing real process control: ${name}`)
    return { seconds: anchor.weight, names: [name] }
  })
  for (const item of items.filter((item) => !anchors.includes(item.name)).toSorted((a, b) => b.weight - a.weight || a.name.localeCompare(b.name))) {
    const lightest = result.reduce((best, candidate) => (candidate.seconds < best.seconds ? candidate : best))
    lightest.seconds += item.weight
    lightest.names.push(item.name)
  }
  return result
}

// Test files of a package with their weights in seconds.
// A measured 0 is a skip or a file the timer missed. Left at 0, every such file falls into the lightest shard.
// Windows core 4/6 then held 206 files and the 8-minute step died before a test printed (run 42923208918).
// Linux core 2/4 held 151 files, estimated 319s, and the tests alone took 476s (run 42930009745).
const UNTIMED_FLOOR = 1

/** The bins `shard` prints. The floor lives here, so a test of this function is a test of the split CI runs. */
export function plannedBins(timings: Timings, directory: string, platform: Platform) {
  if (directory === "apps/desktop") return desktopBins(timings, platform)
  // Linux keeps its historical estimator until a Linux cold report supplies real measurements.
  if (directory === "packages/app-shell") {
    const controls = browserControls(platform)
    const measured = timings.files[`${directory}:${platform}`]
    const fallback = platform === "linux" ? timings.files[`${directory}:linux-estimate`] : undefined
    const weights = weigh(directory, measured ?? fallback ?? {}, 0, UNTIMED_FLOOR,
      platform === "windows" ? timings.reserves?.["packages/app-shell:windows"] : undefined)
    if (platform === "linux") return balance(weights, controls.length, controls)
    const singleton = weights.find((entry) => entry.name === controls[1])
    if (!singleton) throw new Error("Missing Lean browser singleton")
    const remainder = balance(weights.filter((entry) => entry.name !== singleton.name), controls.length - 1,
      controls.filter((name) => name !== singleton.name))
    return [remainder[0]!, { seconds: singleton.weight, names: [singleton.name] }, ...remainder.slice(1)]
  }
  if (directory === "packages/server" && platform === "windows") {
    const evidence = timings.provenance?.[directory] as { observedWindowsAggregateSeconds?: number } | undefined
    const seconds = evidence?.observedWindowsAggregateSeconds
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) throw new Error("Missing Windows Server occupancy evidence")
    return balance(weigh(directory, {}, seconds, UNTIMED_FLOOR), serverWindowsAnchors.length, serverWindowsAnchors)
  }
  if (directory === "modules/maestro/coordination" && platform === "windows") return maestroWindowsBins(timings)
  const weights = weigh(
    directory,
    timings.files[`${directory}:${platform}`] ?? {},
    timings.totals[directory]?.[platform] ?? 0,
    UNTIMED_FLOOR,
    timings.reserves?.[`${directory}:${platform}`],
  )
  // The measured Boundary build producer has its own Windows bin. New
  // unmeasured files must not migrate ordinary work onto that clock.
  if (directory === "modules/atlas/boundary" && platform === "windows") {
    const producer = weights.find((entry) => entry.name === "test/build.test.ts")
    const remaining = weights.filter((entry) => entry.name !== "test/build.test.ts")
    if (!producer || remaining.length !== weights.length - 1 || !remaining.length)
      throw new Error("Windows Boundary requires one build producer and a nonempty complement")
    return [{ seconds: producer.weight, names: [producer.name] }, ...balance(remaining, 1)]
  }
  const count = packageShards(timings, directory, platform)
  if (directory !== "modules/maestro/coordination") return balance(weights, count)
  // Windows is handled above. Seed each Linux bin with a test that declares a real Omni spawn.
  const anchors = weights.toSorted((a, b) => b.weight - a.weight || a.name.localeCompare(b.name)).filter((entry) => {
    const source = readFileSync(path.join(root, directory, entry.name), "utf8")
    return source.includes('from "@orchestra/core/test/fixture/omni-expect"') &&
      /^[ \t]+expectSpawn\(import\.meta\.path\)[ \t]*\r?$/m.test(source)
  }).slice(0, count).map((entry) => entry.name)
  if (anchors.length !== count) throw new Error("Every Linux Maestro shard needs a real Omni spawn control")
  return balance(weights, count, anchors)
}

// Currency and formal Board proofs stay alone, independent of timing refreshes.
// The remaining complement is packed by weight under the existing Windows target. Run 52131815894
// proved the prior plan/reservation bins exceeded actual test deadlines and job budget.
function maestroWindowsBins(timings: Timings) {
  const directory = "modules/maestro/coordination"
  const weights = weigh(
    directory,
    timings.files[`${directory}:windows`] ?? {},
    timings.totals[directory]?.windows ?? 0,
    UNTIMED_FLOOR,
    timings.reserves?.[`${directory}:windows`],
  )
  const isolatedNames = [
    "test/v2-reservation-currency.test.ts",
    "test/v2-board-formal-plan.test.ts",
    "test/v2-board-formal-reservation.test.ts",
    "test/v2-board-formal-adversarial.test.ts",
    "test/v2-board-formal-root-evidence.test.ts",
    "test/v2-board-formal-journey.test.ts",
    "test/v2-board-formal-policy.test.ts",
    "test/v2-board-formal-task-repair.test.ts",
  ]
  const fixed = isolatedNames.map((name) => {
    const entry = weights.find((weight) => weight.name === name)
    if (!entry) throw new Error("Missing isolated Windows Maestro proof: " + name)
    return { seconds: entry.weight, names: [name] }
  })
  const remaining = weights.filter((entry) => !isolatedNames.includes(entry.name))
  if (remaining.length === 0) throw new Error("Windows Maestro requires a nonempty complement")
  return [...fixed, ...packComplement(remaining, timings)]
}

// The raw shard count can still leave one bin over the Windows target after longest-first packing.
// Add bins until every multi-file bin fits. A single file heavier than the target stays alone.
function packComplement(remaining: { name: string; weight: number }[], timings: Timings) {
  const seconds = remaining.reduce((sum, entry) => sum + entry.weight, 0)
  const start = Math.min(remaining.length, shardCount(seconds * timings.overhead.windows, timings.target.windows, timings.margin))
  const counts = Array.from({ length: remaining.length - start + 1 }, (_, extra) => start + extra)
  for (const count of counts) {
    const bins = balance(remaining, count)
    if (bins.every((bin) => bin.names.length <= 1 || bin.seconds * timings.overhead.windows * timings.margin <= timings.target.windows)) return bins
  }
  return balance(remaining, remaining.length)
}

export function weigh(
  directory: string,
  measured: Record<string, number>,
  total: number,
  floorOrReserves: number | Record<string, number> = 0,
  reserves: Record<string, number> = {},
) {
  const files = (directory === "apps/desktop" ? desktopFiles().bun : directory === "packages/server" || directory === "packages/app-shell" ? nativeSuiteFiles(path.join(root, directory), directory === "packages/app-shell" ? "browser" : "server") : testFiles(path.join(root, directory))).map((file) => ({ file, bytes: statSync(path.join(root, directory, file)).size }))
  const known = files.filter((entry) => measured[entry.file] !== undefined)
  const unknown = files.filter((entry) => measured[entry.file] === undefined)
  const knownSeconds = known.reduce((sum, entry) => sum + (measured[entry.file] ?? 0), 0)
  const knownBytes = known.reduce((sum, entry) => sum + entry.bytes, 0)
  const unknownBytes = unknown.reduce((sum, entry) => sum + entry.bytes, 0)
  // With no measurement the package total is spread over the files by size.
  const rate =
    knownBytes > 0 ? knownSeconds / knownBytes : unknownBytes > 0 ? Math.max(total - knownSeconds, 0) / unknownBytes : 0
  const floor = typeof floorOrReserves === "number" ? floorOrReserves : 0
  const held = typeof floorOrReserves === "number" ? reserves : floorOrReserves
  return files.map((entry) => {
    const recorded = measured[entry.file]
    const estimated = Math.max(recorded === undefined ? Math.max(entry.bytes * rate, 0.05) : recorded, held[entry.file] ?? 0)
    return { name: entry.file, weight: floor > 0 && estimated < floor ? floor : estimated }
  })
}

// Per-file seconds from a Bun JUnit report: only the top-level suites, which are named after the test file. Describe
// blocks are nested suites with other names and are skipped.
export function suiteTimes(xml: string) {
  return [...xml.matchAll(/<testsuite\s[^>]*?name="([^"]+(?:\.test|_test|\.spec|_spec)\.[jt]sx?)"[^>]*?time="([\d.]+)"/g)].map((match) => {
    const name = (match[1] ?? "").replaceAll("\\", "/")
    return [name.match(/(?:^|\/)((?:test-browser|test|src|scripts)\/.+)$/)?.[1] ?? name, Number(match[2])] as [string, number]
  })
}

// Report names carry their package identity; an unknown lane must never be folded into Core timings.
export function timingReport(report: string) {
  const name = report.replaceAll("\\", "/").split("/").at(-1) ?? ""
  const match = name.match(/^(linux|windows)-(core-\d+(?:-watcher)?|(?:packages|windows)-desktop-bun-\d+|windows-atlas-\d+|(?:packages|windows)-app-browser-\d+|(?:packages|windows)-maestro-\d+)\.xml$/) ??
    name.match(/^(linux)-(core-\d+-(?:codemode-deadline|omni-default-mode))\.xml$/)
  if (!match) return
  const platform: Platform = match[1] === "linux" ? "linux" : "windows"
  const part = match[2]!
  const directory = part.includes("desktop-bun-") ? "apps/desktop"
    : part.startsWith("windows-atlas-") ? "modules/atlas/boundary"
    : part.includes("app-browser-") ? "packages/app-shell"
    : part.includes("maestro-") ? "modules/maestro/coordination" : "packages/core"
  return { platform, directory }
}

// The plan job has Node but no dependencies. Accept the current literal exclusions, never guess at new glob syntax.
export function desktopIgnores(config: string) {
  if (Buffer.byteLength(config) > 32_768) throw new Error("Desktop bunfig exceeds the bounded exclusion parser")
  const section = config.split(/^\[test\]\s*$/m)[1]?.split(/^\[/m)[0]
  const source = section?.replace(/#[^\n]*/g, "") ?? ""
  const matches = [...source.matchAll(/(?:^|\n)\s*pathIgnorePatterns\s*=\s*\[([^\]]*)\][ \t]*(?=\r?\n|$)/g)]
  if (matches.length !== 1 || [...source.matchAll(/\bpathIgnorePatterns\b/g)].length !== 1) throw new Error("Expected one literal Desktop pathIgnorePatterns array")
  const body = matches[0]![1]!
  const paths = [...body.matchAll(/"([^"\\]*)"/g)].map((match) => match[1]!)
  if (!/^\s*"[^"\\]*"(?:\s*,\s*"[^"\\]*")*\s*,?\s*$/.test(body) || paths.length === 0 || new Set(paths).size !== paths.length)
    throw new Error("Unsupported Desktop exclusion syntax")
  if (paths.some((file) => file !== "src/**/*.node.test.ts" && !/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.test\.[jt]sx?$/.test(file)))
    throw new Error("Unsupported Desktop exclusion pattern")
  if (!paths.includes("src/**/*.node.test.ts")) throw new Error("Desktop Node exclusion is missing")
  return paths
}

export function desktopFiles() {
  const directory = path.join(root, "apps/desktop")
  const ignores = desktopIgnores(readFileSync(path.join(directory, "bunfig.toml"), "utf8"))
  const files = desktopTree(directory).filter((file) => /(?:\.test|_test|\.spec|_spec)\.[jt]sx?$/.test(file)).toSorted()
  const node = files.filter((file) => file.startsWith("src/") && file.endsWith(".node.test.ts"))
  const excluded = files.filter((file) => ignores.includes(file))
  const bun = files.filter((file) => !node.includes(file) && !excluded.includes(file))
  if (!bun.length || !node.length) throw new Error("Desktop discovery selected an empty runner")
  return { bun, node, excluded }
}

function desktopTree(directory: string, prefix = ""): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name === ".git") return []
    const file = `${prefix}${entry.name}`
    if (entry.isDirectory()) return desktopTree(path.join(directory, entry.name), `${file}/`)
    return entry.isFile() ? [file] : []
  })
}

export const desktopAnchors = ["src/main/omni-process.test.ts", "src/main/owned-serve.test.ts", "src/main/owned-serve-omni.test.ts"]

export function desktopBins(timings: Timings, platform: Platform) {
  const weights = weigh("apps/desktop", timings.files[`apps/desktop:${platform}`] ?? {}, timings.totals["apps/desktop"]?.[platform] ?? 0, UNTIMED_FLOOR)
  const bins = desktopAnchors.map((name) => {
    const anchor = weights.find((entry) => entry.name === name)
    if (!anchor) throw new Error(`Missing Desktop real process control: ${name}`)
    return { seconds: anchor.weight, names: [name] }
  })
  for (const entry of weights.filter((entry) => !desktopAnchors.includes(entry.name)).toSorted((a, b) => b.weight - a.weight || a.name.localeCompare(b.name))) {
    const bin = bins.reduce((best, candidate) => candidate.seconds < best.seconds ? candidate : best)
    bin.seconds += entry.weight
    bin.names.push(entry.name)
  }
  return bins
}

export const serverWindowsAnchors = ["test/actions-http.test.ts", "test/node-server.test.ts", "test/session-archive-http.test.ts"]

export const appBrowserAnchors = [
  "test-browser/lean-chapter-route.test.ts", "test-browser/lean-native-product.test.ts", "test-browser/prompt-retry.test.ts",
]

// Windows browser 2/3 exhausted its ten-minute job in 49879022687. The fourth
// bin has its own native positive control; Linux keeps its original partition.
export function browserControls(platform: Platform) {
  return platform === "windows" ? [...appBrowserAnchors, "test-browser/model-execution-consumer.test.tsx"] : appBrowserAnchors
}

// Bun 1.3.14 unfiltered discovery and the browser wrapper's explicit folder
// understand the same test suffixes. Refuse unsupported discovery config or
// traversal aliases instead of silently shrinking or duplicating the suite.
export function nativeSuiteFiles(directory: string, mode: "server" | "browser") {
  if (!lstatSync(directory).isDirectory()) throw new Error("Unsupported native suite discovery root")
  const config = path.join(directory, "bunfig.toml")
  if (existsSync(config)) {
    if (!lstatSync(config).isFile()) throw new Error("Unsupported native suite discovery config")
    const lines = readFileSync(config, "utf8").split(/\r?\n/u).map((line) => line.trim()).filter((line) => line && !line.startsWith("#"))
    const allowed = [/^\[test\]$/u, /^preload\s*=\s*\["[^"\n]+"(?:,\s*"[^"\n]+")*\]$/u]
    if (mode === "browser") allowed.push(/^root\s*=\s*"\.\/src"$/u)
    if (lines[0] !== "[test]" || lines.some((line) => !allowed.some((pattern) => pattern.test(line))) ||
      new Set(lines.map((line) => line.split("=")[0]!.trim())).size !== lines.length)
      throw new Error("Unsupported native suite discovery config")
  }
  const scan = (folder: string, prefix: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
      if (entry.name.toLowerCase() === "node_modules" || entry.isDirectory() && entry.name.startsWith(".")) return []
      const name = prefix + entry.name
      if (entry.isSymbolicLink()) throw new Error("Unsupported native suite discovery symlink: " + name)
      if (entry.isDirectory()) return scan(path.join(folder, entry.name), name + "/")
      return entry.isFile() && /(?:[._](?:test|spec))\.(?:[cm]?[jt]s|[jt]sx)$/iu.test(entry.name) ? [name] : []
    })
  const browserRoot = path.join(directory, "test-browser")
  if (mode === "browser" && !lstatSync(browserRoot).isDirectory()) throw new Error("Unsupported native suite discovery root")
  const files = mode === "browser" ? scan(browserRoot, "test-browser/") : scan(directory, "")
  if (!files.length || new Set(files.map((file) => file.toLowerCase())).size !== files.length)
    throw new Error("Empty or duplicate native suite discovery")
  return files.toSorted()
}

function testFiles(directory: string, folder = "test") {
  return (readdirSync(path.join(directory, folder), { recursive: true }) as string[])
    .map((file) => `${folder}/${file.replaceAll("\\", "/")}`)
    .filter((file) => folder === "test-browser" ? /(?:\.test|_test|\.spec|_spec)\.[jt]sx?$/.test(file) : file.endsWith(".test.ts"))
    .toSorted()
}

function readTimings() {
  return JSON.parse(readFileSync(timingsFile, "utf8")) as Timings
}

function shard(timings: Timings, args: string[]) {
  const [directory, platform, index, count] = args
  const shards = Number(count)
  const selected = Number(index)
  if (!directory || !(selected >= 1 && selected <= shards) || (platform !== "linux" && platform !== "windows")) {
    console.error("usage: test-plan.ts shard <package directory> <linux|windows> <shard> <shards>")
    process.exit(2)
  }
  const bins = plannedBins(timings, directory, platform)
  if (bins.length !== shards) {
    console.error(`shard count ${shards} does not match the plan (${bins.length})`)
    process.exit(1)
  }
  const mine = bins[selected - 1]
  if (!mine || mine.names.length === 0) {
    console.error(`shard ${selected}/${shards} has no test files`)
    process.exit(1)
  }
  console.error(`shard ${selected}/${shards}: ${mine.names.length} files, ~${Math.round(mine.seconds)}s`)
  console.log(mine.names.toSorted().join("\n"))
}

function plan(timings: Timings) {
  // Validate the current Desktop discovery and all three real controls before emitting matrix entries.
  desktopBins(timings, "linux")
  desktopBins(timings, "windows")
  plannedBins(timings, "packages/app-shell", "linux")
  plannedBins(timings, "packages/app-shell", "windows")
  plannedBins(timings, "packages/server", "windows")
  if (plannedBins(timings, "modules/atlas/boundary", "windows").some((bin) => bin.names.length === 0))
    throw new Error("Windows Boundary selected an empty shard")
  plannedBins(timings, "modules/maestro/coordination", "linux")
  plannedBins(timings, "modules/maestro/coordination", "windows")
  const linuxCore = packageShards(timings, "packages/core", "linux")
  const windowsCore = packageShards(timings, "packages/core", "windows")
  const unit = [
    ...coreShards("linux", "ubuntu-24.04", linuxCore),
    ...coreShards("windows", "windows-latest", windowsCore),
    ...packageLanes("linux", "ubuntu-24.04"),
    ...packageLanes("windows", "windows-latest"),
  ]
  const e2e = Array.from({ length: e2eShards(timings) }, (_, index) => index + 1)
  const jobs = unit.length + e2e.length + timings.budget.fixed
  const lines = [`unit=${JSON.stringify(unit)}`, `e2e=${JSON.stringify(e2e)}`, `e2e_shards=${e2e.length}`].map((line) => `${line}\n`).join("")
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines)
  else process.stdout.write(lines)
  console.error(`plan: ${unit.length} unit jobs (core ${linuxCore} linux, ${windowsCore} windows), ${e2e.length} e2e shards, ${jobs} jobs with the fixed ones`)
  // test.yml caps its matrices with max-parallel, so an over-budget plan queues instead of losing jobs to the account cap.
  if (jobs > timings.budget.limit)
    console.log(`::warning title=test plan::${jobs} jobs exceed the ${timings.budget.limit}-job account cap; max-parallel queues the surplus`)
}

export function coreShards(name: Platform, host: string, count: number) {
  return Array.from({ length: count }, (_, index) => ({
    name,
    host,
    part: `core-${index + 1}`,
    label: `core ${index + 1}/${count}`,
    shard: `${index + 1}/${count}`,
    turbo: true,
    filters: "--filter=@orchestra/core",
  }))
}

// Core is sharded by measured time above. Keep CLI, Server and clients on separate clocks on both
// platforms. The combined job timed out on Windows (43453802489) and Linux (49420227632). Boundary's
// dominant producer file gets one of two bins; Maestro's currency file has its own Windows bin, and the
// other Maestro files are packed into as many bins as their measured time needs. Process-query and rollback have an independent lane. Package scopes
// stay disjoint except those explicit file partitions. The libs complement still owns future packages. Relay and
// repo gates keep their existing lanes; neither shares a bulk package's clock.
const windowsBoardIntegrationBudgetFiles = new Set([
  "test/v2-board-formal-plan.test.ts",
  "test/v2-board-formal-reservation.test.ts",
  "test/v2-board-formal-root-evidence.test.ts",
  "test/v2-board-formal-journey.test.ts",
  "test/v2-board-formal-policy.test.ts",
  "test/v2-board-legacy-complete.test.ts",
  "test/v2-board-legacy-revoke.test.ts",
])

// These Linux-only HTTP fixtures own independent process/clock envelopes. The CLI wrapper
// consumes this same list to exclude just these files from its default aggregate task.
export function cliBoardDriverFiles(): string[] {
  const files: unknown = JSON.parse(readFileSync(path.join(root, "apps/cli/script/board-driver-tests.json"), "utf8"))
  if (!Array.isArray(files) || !files.length || files.some((file) => typeof file !== "string" || !/^test\/board-native-[a-z-]+\.test\.ts$/.test(file) || !existsSync(path.join(root, "apps/cli", file))) || new Set(files).size !== files.length)
    throw new Error("Invalid CLI Board driver file partition")
  return files
}

export function packageLanes(name: Platform, host: string) {
  const linux = name === "linux"
  const timings = readTimings()
  const windowsMaestro = linux ? undefined : maestroWindowsBins(timings)
  const maestroShards = windowsMaestro?.length ?? packageShards(timings, "modules/maestro/coordination", name)
  const claimed = ["core", "cli", "app", "server", "sdk-next", "client", "tui", "session-ui", "atlas-boundary", "relay", "desktop", ...(linux ? ["maestro"] : ["script", "maestro"])].map((entry) => `@orchestra/${entry}`)
  // This matrix keeps the build-time generator on Linux; native Windows regressions were
  // separately qualified in #1653 (docs/audits/evidence/g3-qualification-recovery-20261201.json).
  const excluded = name === "windows" ? [...claimed, "@orchestra/httpapi-codegen"] : claimed
  const filters = (packages: string[]) => packages.map((entry) => `--filter=@orchestra/${entry}`).join(" ")
  const lane = (part: string, label: string, selected: string, extra: object = {}) => ({
    name,
    host,
    part: linux ? `packages-${part}` : `windows-${part}`,
    label,
    turbo: true,
    filters: selected,
    ...extra,
  })
  return [
    lane("app-unit", "app unit", filters(["app"]), { appMode: "unit", ...(linux ? { electron: true } : {}) }),
    ...browserControls(name).map((_, index, controls) => {
      const shard = `${index + 1}/${controls.length}`
      return lane(`app-browser-${index + 1}`, `app browser ${shard}`, filters(["app"]), { appMode: "browser", appBrowserShard: shard, ...(linux ? { electron: true } : {}) })
    }),
    lane("cli", "cli", filters(["cli"]), linux ? { electron: true } : {}),
    ...(linux ? cliBoardDriverFiles().map((file, index) => lane("cli-board-" + (index + 1), "cli Board driver " + (index + 1), filters(["cli"]), { cliBoardDriverFile: file, electron: true })) : []),
    ...(linux ? [lane("server", "server", filters(["server"]), { electron: true })] :
      serverWindowsAnchors.map((_, index) => {
        const serverShard = `${index + 1}/${serverWindowsAnchors.length}`
        return lane(`server-${index + 1}`, `server ${serverShard}`, filters(["server"]), { serverShard })
      })),
    lane("clients", "clients, SDK, TUI", filters(["client", "sdk-next", "tui", "session-ui"]), linux ? { electron: true } : {}),
    ...(linux
      ? [lane("atlas", "atlas boundary", filters(["atlas-boundary"]), { electron: linux, hosted: false, rollback: false })]
      : [
          ...[1, 2].map((index) => lane(`atlas-${index}`, `atlas boundary ${index}/2`, filters(["atlas-boundary"]), { boundaryShard: `${index}/2` })),
          { name, host, part: "windows-process", label: "process query, rollback", hosted: true, rollback: true },
        ]),
    lane("relay", "relay", "--filter=@orchestra/relay"),
    ...[1, 2, 3].map((index) => lane(`desktop-bun-${index}`, `desktop Bun ${index}/3`, filters(["desktop"]), { desktop: "bun", desktopShard: `${index}/3`, electron: linux })),
    lane("desktop-node", "desktop Node", filters(["desktop"]), { desktop: "node", electron: linux }),
    ...Array.from({ length: maestroShards }, (_, index) => lane(`maestro-${index + 1}`, `maestro ${index + 1}/${maestroShards}`, filters(["maestro"]), {
      maestroShard: `${index + 1}/${maestroShards}`,
      ...(linux ? { electron: true } : windowsMaestro![index]!.names.some((file) => windowsBoardIntegrationBudgetFiles.has(file)) ? { budget: 15 } : {}),
    })),
    // Windows script remains separate from the libs lane.
    ...(linux ? [] : [
      lane("script", "script", filters(["script"]), { budget: 15 }),
    ]),
    lane("libs", "other packages", excluded.map((entry) => `--filter=!${entry}`).join(" "), {
      electron: linux,
      // The Windows lane left past the step's 8 minutes without assertions; the workflow gives that one a 12/15 budget.
      ...(linux ? {} : { budget: 15 }),
    }),
    ...(linux
      ? [
          { name, host, part: "gates", label: "gates, relay", repo_gates: true, relay: true },
          ...[1, 2].map((index) => ({
            name,
            host,
            part: `httpapi-${index}`,
            label: `httpapi ${index}/2`,
            httpapi: true,
            httpapiShard: `${index}/2`,
          })),
          { name, host, part: "sandbox", label: "sandbox proofs", hosted: true },
        ]
      : []),
  ]
}

// Specs from packages/app-shell/script/e2e-timings.json; a spec without a timing weighs the median, as e2e-shard.ts does.
function e2eShards(timings: Timings) {
  const measured = JSON.parse(readFileSync(path.join(root, "packages/app-shell/script/e2e-timings.json"), "utf8")) as Record<string, number>
  const specs = (readdirSync(path.join(root, "packages/app-shell/e2e"), { recursive: true }) as string[])
    .map((file) => `e2e/${file.replaceAll("\\", "/")}`)
    .filter((file) => /\.(spec|test)\.(ts|tsx|js|mjs)$/.test(file) && !file.startsWith("e2e/performance/"))
  const known = specs.map((file) => measured[file]).filter((seconds) => seconds !== undefined).toSorted((a, b) => a - b)
  const median = known[Math.floor(known.length / 2)] ?? 1
  const seconds = specs.reduce((sum, file) => sum + (measured[file] ?? median), 0)
  return shardCount(seconds, timings.target.e2e, timings.margin)
}

// Folds shard reports `<os>-<part>.xml` and isolated reports `<os>-<part>-<file>.xml`
// into the per-file times and per-platform totals of test-timings.json.
function refresh(timings: Timings, directory: string | undefined) {
  if (!directory) {
    console.error("usage: test-plan.ts refresh <junit directory>")
    process.exit(2)
  }
  const reports = (readdirSync(directory, { recursive: true }) as string[]).flatMap((file) => {
    const source = timingReport(file)
    return source ? [{ file, ...source }] : []
  })
  if (reports.length === 0) {
    console.error(`no Core, Desktop, Boundary, App browser or Maestro JUnit report under ${directory}`)
    process.exit(1)
  }
  const measured = new Map<string, Record<string, number>>()
  for (const report of reports) {
    const key = `${report.directory}:${report.platform}`
    const files = measured.get(key) ?? {}
    for (const [file, seconds] of suiteTimes(readFileSync(path.join(directory, report.file), "utf8"))) files[file] = Number(seconds.toFixed(2))
    measured.set(key, files)
  }
  for (const [key, files] of measured) {
    const platform = key.endsWith("linux") ? "linux" : "windows"
    timings.files[key] = Object.fromEntries(Object.entries(files).toSorted(([a], [b]) => a.localeCompare(b)))
    const packageDirectory = key.slice(0, key.lastIndexOf(":"))
    const total = timings.totals[packageDirectory] ?? { linux: 0, windows: 0 }
    total[platform] = Math.round(Object.values(files).reduce((sum, seconds) => sum + seconds, 0))
    timings.totals[packageDirectory] = total
  }
  writeFileSync(timingsFile, JSON.stringify(timings, null, 2) + "\n")
  console.error(`refreshed ${[...measured.keys()].join(", ")} from ${reports.length} reports`)
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2)
  if (command === "plan") plan(readTimings())
  else if (command === "shard") shard(readTimings(), args)
  else if (command === "refresh") refresh(readTimings(), args[0])
  else {
    console.error("usage: test-plan.ts plan | shard <directory> <linux|windows> <shard> <shards> | refresh <junit directory>")
    process.exit(2)
  }
}
