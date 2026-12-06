import path from "node:path"
import { catalogPath, checkSkillCatalog, renderSkillCatalog, skillInventory } from "../packages/script/src/skill-inventory"

export { checkSkillCatalog, renderSkillCatalog, skillInventory }

if (import.meta.main) {
  const [command, ...extra] = Bun.argv.slice(2)
  if (extra.length || command !== "--write" && command !== "--check") throw new Error("Usage: bun script/skill-inventory.ts --write|--check")
  const root = path.resolve(import.meta.dirname, "..")
  const inventory = command === "--check" ? await checkSkillCatalog(root) : await skillInventory(root)
  if (command === "--write") await Bun.write(path.join(root, catalogPath), renderSkillCatalog(inventory))
  console.log(`Skill catalog ${command === "--write" ? "written" : "current"}: ${inventory.total} tracked files, ${inventory.sources.length} source groups`)
}
