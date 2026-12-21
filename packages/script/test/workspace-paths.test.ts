import { describe, test } from "bun:test"
import { WorkspacePaths } from "../src/workspace-paths.ts"
import { checkWorkspaceBootstrap } from "../src/workspace-bootstrap.ts"
import { registerWorkspacePathContracts } from "./fixture/workspace-paths-contract.mjs"

const bootstrap = await import("@orchestra/script/workspace-paths/bootstrap")

describe("canonical TypeScript workspace paths", () => {
  registerWorkspacePathContracts(test, WorkspacePaths)
})

describe("public JavaScript workspace bootstrap", () => {
  registerWorkspacePathContracts(test, bootstrap.WorkspacePaths)
})

test("the committed workspace bootstrap matches the canonical source and compiler", () => {
  checkWorkspaceBootstrap()
})
