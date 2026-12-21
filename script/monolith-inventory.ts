import path from "node:path"
import { monolithInventory } from "../packages/script/src/monolith-inventory.ts"

export * from "../packages/script/src/monolith-inventory.ts"

if (import.meta.main) {
  const directory = path.resolve(process.argv[2] ?? path.join(import.meta.dir, ".."))
  const inventory = await monolithInventory(directory, process.argv[3] ?? "HEAD")
  console.log(JSON.stringify({ runtime: { bun: process.versions.bun, platform: process.platform, arch: process.arch }, inventory }, null, 2))
}
