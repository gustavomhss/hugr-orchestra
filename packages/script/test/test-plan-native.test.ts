import { describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { coreShards, packageLanes, packageShards, plannedBins, nativeSuiteFiles, serverWindowsAnchors, type Timings } from "../src/test-plan.ts"

describe("Native suite planner entrypoint and discovery", () => {
  test("Node CI plan entrypoint emits the complete matrix and exact budget policy", () => {
    const root = fileURLToPath(new URL("../../..", import.meta.url))
    const directory = mkdtempSync(path.join(tmpdir(), "test-plan-cli-"))
    const output = path.join(directory, "github-output")
    try {
      const result = Bun.spawnSync(["node", "packages/script/src/test-plan.ts", "plan"], {
        cwd: root,
        env: { ...process.env, GITHUB_OUTPUT: output },
      })
      expect(result.exitCode, result.stderr.toString()).toBe(0)
      const lines = readFileSync(output, "utf8").trimEnd().split("\n")
      expect(lines.map(line => line.slice(0, line.indexOf("=")))).toEqual(["unit", "e2e", "e2e_shards"])
      const timings = JSON.parse(readFileSync(new URL("../src/test-timings.json", import.meta.url), "utf8")) as Timings
      const unit = JSON.parse(lines[0]!.slice("unit=".length))
      const e2e = JSON.parse(lines[1]!.slice("e2e=".length))
      const count = Number(lines[2]!.slice("e2e_shards=".length))
      expect(unit).toEqual([
        ...coreShards("linux", "ubuntu-24.04", packageShards(timings, "packages/core", "linux")),
        ...coreShards("windows", "windows-latest", packageShards(timings, "packages/core", "windows")),
        ...packageLanes("linux", "ubuntu-24.04"),
        ...packageLanes("windows", "windows-latest"),
      ])
      expect(unit.filter((lane: { name: string; maestroShard?: string; budget?: number }) => lane.name === "windows" && lane.maestroShard && lane.budget === 15)).toHaveLength(7)
      expect(count).toBeGreaterThan(0)
      expect(e2e).toEqual(Array.from({ length: count }, (_, index) => index + 1))
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  test("native suite discovery matches actual pinned Bun and refuses ambiguous config or aliases", () => {
    const root = mkdtempSync(path.join(tmpdir(), "native-discovery-"))
    try {
      const files = [".test", "_test", ".spec", "_spec"].flatMap((suffix) =>
        ["js", "jsx", "ts", "tsx", "mjs", "cjs", "mts", "cts"].map((ext) => `test-browser/nested/probe${suffix}.${ext}`))
      files.push("root.test.ts", "src/colocated.test.ts", "dist/a.test.ts", "test-browser/.hidden.test.ts",
        "test-browser/.hidden/a.test.ts", "node_modules/a.test.ts", "test-browser/NODE_MODULES/a.test.ts", ".git/a.test.ts", "test-browser/__tests__/plain.ts",
        "test-browser/a.TEST.TS", "test-browser/__tests__/a.test.ts", "test-browser/a.test.d.ts")
      for (const [index, file] of files.entries()) {
        mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
        writeFileSync(path.join(root, file), `import {test} from "bun:test"; test("p${index}", () => console.log("PROBE " + ${JSON.stringify(file)}));`)
      }
      for (const mode of ["server", "browser"] as const) {
        writeFileSync(path.join(root, "bunfig.toml"), mode === "server" ? "[test]\n" : '[test]\nroot = "./src"\n')
        const actual = Bun.spawnSync([process.execPath, "test", ...(mode === "browser" ? ["--isolate", "--conditions=browser", "./test-browser"] : [])], { cwd: root })
        expect(actual.exitCode).toBe(0)
        const ran = actual.stdout.toString().split(/\r?\n/u).filter((line) => line.startsWith("PROBE ")).map((line) => line.slice(6)).toSorted()
        expect(nativeSuiteFiles(root, mode)).toEqual(ran)
      }
      writeFileSync(path.join(root, "bunfig.toml"), '[test]\npathIgnorePatterns = ["**/a.test.ts"]\n')
      expect(() => nativeSuiteFiles(root, "server")).toThrow("Unsupported native suite discovery config")
      writeFileSync(path.join(root, "bunfig.toml"), "[test]\n")
      if (process.platform === "linux") {
        const duplicate = path.join(root, "ROOT.TEST.TS")
        writeFileSync(duplicate, "")
        expect(() => nativeSuiteFiles(root, "server")).toThrow("duplicate")
        rmSync(duplicate)
        symlinkSync(path.join(root, "root.test.ts"), path.join(root, "alias.test.ts"))
        expect(() => nativeSuiteFiles(root, "server")).toThrow("symlink")
      }
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
  test("Windows Server partitions complete inventory with distinct native controls and exact dispatch", () => {
    const timings = JSON.parse(readFileSync(new URL("../src/test-timings.json", import.meta.url), "utf8")) as Timings
    const directory = "packages/server"
    const root = fileURLToPath(new URL("../../../packages/server/", import.meta.url))
    const files = nativeSuiteFiles(root, "server")
    const bins = plannedBins(timings, directory, "windows")
    expect(packageShards(timings, directory, "windows")).toBe(3)
    expect(packageShards(timings, directory, "linux")).toBe(1)
    expect(bins).toHaveLength(3)
    expect(bins.flatMap((bin) => bin.names).toSorted()).toEqual(files)
    expect(new Set(bins.flatMap((bin) => bin.names)).size).toBe(files.length)
    expect(serverWindowsAnchors).toEqual(["test/actions-http.test.ts", "test/node-server.test.ts", "test/session-archive-http.test.ts"])
    for (const [index, bin] of bins.entries()) {
      expect(bin.names.filter((name) => serverWindowsAnchors.includes(name))).toEqual([serverWindowsAnchors[index]!])
      expect(readFileSync(new URL(`../../../packages/server/${serverWindowsAnchors[index]}`, import.meta.url), "utf8")).toContain("expectSpawn(import.meta.path)")
    }
    const workflow = readFileSync(new URL("../../../.github/workflows/test.yml", import.meta.url), "utf8")
    const branch = workflow.split('if [ -n "$SERVER_SHARD" ]; then')[1]?.split("# Core is sharded")[0] ?? ""
    expect(branch).toContain('[ "$RUNNER_OS" = "Windows" ]')
    expect(branch).toContain('[ -n "$selected" ]')
    expect(branch).toContain('shard packages/server windows "${SERVER_SHARD%/*}" "${SERVER_SHARD#*/}"')
    expect(branch).toContain('GITHUB_ACTIONS=false bun turbo test --filter=@orchestra/server --concurrency=1 --continue=dependencies-successful --log-order=stream -- --preload ../core/test/file-start.ts "${files[@]/#/./}" "${report[@]}"')
    expect(branch).not.toContain("--only")
    expect(branch).not.toContain("--timeout")
    expect(workflow).toContain("SERVER_SHARD: ${{ matrix.serverShard }}")
    expect(workflow).toContain("matrix.serverShard) && '1' || '0'")
    expect(workflow).toContain("matrix.appBrowserShard || matrix.serverShard)")
    expect(workflow).toContain("timeout-minutes: ${{ matrix.budget || 10 }}")
    expect(workflow).toContain("timeout-minutes: ${{ matrix.budget && 12 || 8 }}")
    expect(workflow).toContain("if: matrix.turbo && !inputs.cold")
    expect(workflow).toContain("key: turbo-test-${{ runner.os }}-${{ matrix.part }}-${{ github.sha }}-${{ github.run_attempt }}")
    expect(workflow).toContain("if: always() && matrix.turbo")
    expect(timings.totals[directory]).toBeUndefined()
    expect(timings.files[`${directory}:windows`]).toBeUndefined()
    expect(timings.provenance?.[directory]).toMatchObject({ observedWindowsAggregateSeconds: 343 })

    const pkg = JSON.parse(readFileSync(new URL("../../../packages/server/package.json", import.meta.url), "utf8"))
    expect(pkg.scripts.test).toBe("bun test --timeout 30000 --only-failures")
  })
})
