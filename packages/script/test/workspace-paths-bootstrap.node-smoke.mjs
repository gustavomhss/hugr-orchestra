import { test } from "node:test"
import { WorkspacePaths } from "@orchestra/script/workspace-paths/bootstrap"
import { registerWorkspacePathContracts } from "./fixture/workspace-paths-contract.mjs"

registerWorkspacePathContracts(test, WorkspacePaths)
