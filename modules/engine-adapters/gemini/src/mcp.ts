export * as GeminiMcp from "./mcp"

import { HostedMcp } from "@orchestra/engine-common/hosted-mcp"

// Keep the private adapter entry point while both protocols share the scoped Core tool bridge.
export const open = HostedMcp.open

