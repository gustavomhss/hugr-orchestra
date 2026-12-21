import type { WorkspacePaths } from "../../src/workspace-paths.ts"

export function registerWorkspacePathContracts(
  register: (name: string, body: () => void) => unknown,
  workspace: typeof WorkspacePaths,
): void
