import { realpath } from "node:fs/promises"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { sourceModule, workspaceConfig } from "../../packages/script/src/workspace-config.ts"

export * from "../../packages/script/src/workspace-config.ts"

if (import.meta.main) {
  const args = parseArgs({ options: { source: { type: "string" }, out: { type: "string" } },
    strict: true, allowPositionals: false }).values
  if (!args.source || !args.out) throw new Error("WORKSPACE_CONFIG_ARGUMENTS_REQUIRED")
  const source = await realpath(args.source)
  const config = workspaceConfig(source, await Bun.file(join(source, "script/module-registry.json")).json())
  await sourceModule(source, "script")
  await sourceModule(source, "core")
  await Bun.write(args.out, JSON.stringify(config, null, 2) + "\n")
}
