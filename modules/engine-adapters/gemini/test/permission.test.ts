import { expect, test } from "bun:test"
import type { RequestPermissionRequest } from "@agentclientprotocol/sdk"
import { GeminiPermission } from "../src/permission"

// Exact shape observed from the official 1.5.29 CLI in run 49046520319.
function fixture() {
  const input = { text: "ORCHESTRA_MCP_IDENTITY_LOCAL_ECHO", toolSummary: "Fixture echo" }
  const request: RequestPermissionRequest = {
    sessionId: "native-owned-session",
    toolCall: { toolCallId: "owned-echo-1", kind: "other", status: "pending", title: "Run mcp_orchestra_echo", rawInput: input },
    options: [{ optionId: "allow", name: "Allow", kind: "allow_once" },
      { optionId: "deny", name: "Deny", kind: "reject_once" }],
  }
  const raw = { ...request, toolCall: { ...request.toolCall, sessionUpdate: "tool_call", name: "mcp_orchestra_echo", args: input } }
  return { request, raw }
}

test("the observed native Core MCP call receives one-time transport permission only", () => {
  const { request, raw } = fixture()
  expect(GeminiPermission.make(["echo"])(request, raw)).toEqual({ outcome: { outcome: "selected", optionId: "allow" } })
  expect(GeminiPermission.make([])(request, raw)).toEqual({ outcome: { outcome: "selected", optionId: "deny" } })
})

test("SDK display metadata alone cannot identify a materialized Core MCP call", () => {
  const { request } = fixture()
  expect(GeminiPermission.make(["echo"])(request, { ...request })).toEqual({ outcome: { outcome: "selected", optionId: "deny" } })
})
