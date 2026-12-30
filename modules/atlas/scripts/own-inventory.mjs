import { createHash } from "node:crypto"
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { parseArgs } from "node:util"
import { changes, coverage, inventory, parseTree, partition } from "./own-inventory-core.mjs"

const filename = "docs/atlas-ownership/inventory.json"
const snapshot = "OWN-SNAPSHOT.json"
const catalogue = ".orchestra/skills/own/OWN-COVERAGE.json"

function load(tree, path, source = path) {
  const entry = tree.get(path)
  if (!entry?.mode.startsWith("100") || realpathSync(source) !== resolve(source) || !lstatSync(source).isFile()) {
    throw Error("inventory source is not a regular Git file: " + path)
  }
  const bytes = readFileSync(source)
  const hash = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex")
  if (hash !== entry.hash) throw Error("unmatched inventory source: " + path)
  return new TextDecoder("utf8", { fatal: true }).decode(bytes)
}

function main() {
  const strings = ["head", "base", "tree", "before-tree", "before-inventory", "worklist"]
  const args = parseArgs({ options: {
    ...Object.fromEntries(strings.map(key => [key, { type: "string" }])),
    write: { type: "boolean" }, check: { type: "boolean" },
  } }).values
  if (!!args.check === !!args.write || !args.worklist || ![args.base, args.head].every(id => /^[a-f0-9]{40}$/.test(id))) {
    throw Error("use --check OR --write, --base SHA --head SHA --tree file --before-tree file --worklist file")
  }
  const tree = parseTree(readFileSync(args.tree))
  const current = partition(tree)
  const previous = partition(parseTree(readFileSync(args["before-tree"])))
  const persisted = inventory(current, path => load(tree, path))
  if (persisted.units.length === 0) throw Error("empty host inventory")
  const rendered = '{"version":1,"units":[\n' + persisted.units.map(row => JSON.stringify(row)).join(",\n") + "\n]}\n"
  const drift = !tree.has(filename) || load(tree, filename) !== rendered
  const prior = args["before-inventory"] ? JSON.parse(load(previous.tree, filename, args["before-inventory"])).units : []
  const read = path => tree.has(path) ? JSON.parse(load(tree, path)) : { units: [] }
  const host = read(snapshot)
  const diff = changes(previous, current, prior, persisted.units, host)
  const measured = coverage(current, host, read(catalogue))
  const report = {
    version: 1, base: args.base, head: args.head, drift, ...diff, ...measured,
    totals: {
      tracked: tree.size, eligibleUnits: current.byId.size, eligibleFiles: current.files.size,
      excludedFiles: current.excluded.size, anchoredFiles: current.files.size - measured.unanchored.length,
      usefulUnits: null, usefulFiles: null,
    },
    members: Object.fromEntries(current.byId),
    exclusions: Object.fromEntries(current.excluded),
  }
  if (args.write) {
    if (realpathSync("docs/atlas-ownership") !== resolve("docs/atlas-ownership")) throw Error("linked output directory")
    writeFileSync(filename, rendered, { flag: tree.has(filename) ? "w" : "wx" })
  }
  writeFileSync(args.worklist, JSON.stringify(report) + "\n", { flag: "wx" })
  console.log(JSON.stringify({ drift, ...report.totals }))
  if (args.check && drift) process.exitCode = 1
}

try {
  main()
} catch (error) {
  console.error("own-inventory:", error.message)
  process.exitCode = 2
}
