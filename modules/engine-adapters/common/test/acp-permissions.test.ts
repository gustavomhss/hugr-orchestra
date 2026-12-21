import { expect, test } from "bun:test"
import type { RequestPermissionRequest } from "@agentclientprotocol/sdk"
import { AcpPermissions } from "../src/acp-permissions"

function fixture(sessionId: string) {
  const request: RequestPermissionRequest = {
    sessionId,
    toolCall: { toolCallId: "owned-echo-1", kind: "other", status: "pending", rawInput: { text: "fixture" } },
    options: [{ optionId: "allow", name: "Allow", kind: "allow_once" },
      { optionId: "deny", name: "Deny", kind: "reject_once" }],
  }
  const raw = { ...request, toolCall: { ...request.toolCall, name: "mcp_orchestra_echo", args: { text: "fixture" } } }
  return { request, raw, envelope: { jsonrpc: "2.0", id: sessionId, method: "session/request_permission", params: raw } }
}

test("raw permission fields survive SDK normalization without changing the delivered envelope", async () => {
  const sample = fixture("native-one")
  const tracker = AcpPermissions.make()
  const source = new ReadableStream({ start(controller) { controller.enqueue(sample.envelope); controller.close() } })
  const reader = tracker.observe(source).getReader()
  expect((await reader.read()).value).toEqual(sample.envelope)
  expect(await reader.read()).toEqual({ done: true, value: undefined })
  expect(tracker.take(sample.request)).toEqual(sample.raw)
  expect(() => tracker.take(sample.request)).toThrow("differs from the normalized request")
})

test("permission correlation remains scoped to the native session and closes with its owner", async () => {
  const first = fixture("native-one")
  const second = fixture("native-two")
  const tracker = AcpPermissions.make()
  const source = new ReadableStream({ start(controller) {
    controller.enqueue(first.envelope); controller.enqueue(second.envelope); controller.close()
  } })
  const reader = tracker.observe(source).getReader()
  await reader.read(); await reader.read(); await reader.read()
  expect(tracker.take(first.request)).toEqual(first.raw)
  tracker.clear()
  expect(() => tracker.take(second.request)).toThrow("differs from the normalized request")
})
