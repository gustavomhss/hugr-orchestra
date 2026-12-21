import { archiveInventory } from "../packages/script/src/archive-inventory.ts"

export * from "../packages/script/src/archive-inventory.ts"

if (import.meta.main) {
  const [directory, revision] = Bun.argv.slice(2)
  if (!directory) throw new Error("Usage: bun script/archive-inventory.ts <repository> [revision]")
  console.log(JSON.stringify(await archiveInventory(directory, revision)))
}
