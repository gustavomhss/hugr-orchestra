import { expect, test } from "bun:test"
import { filename, prompt, taskPeer } from "./task-peer"

test("the installed task peer requires the discovered MCP identity and the actual receipt before allowing a write", async () => {
  const peer = await taskPeer()
  try {
    const endpoint = peer.config.mcp.servers.delivery.url
    const model = peer.config.providers.fixture.api.url + "/chat/completions"
    const post = (url: string, value: object) => fetch(url, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value),
      redirect: "error", signal: AbortSignal.timeout(2000),
    })
    const tool = "mcp_" + "a".repeat(43)
    const message = { role: "user", content: prompt }
    const turn = (messages: object[]) => post(model, {
      model: "delivery", messages: [message, ...messages],
      tools: [{ function: { name: tool, description: "issue_receipt" } }, { function: { name: "write" } }],
    })
    const call = () => post(endpoint, { id: 3, method: "tools/call", params: { name: "issue_receipt", arguments: {} } })
    expect((await call()).status).toBe(400)
    expect((await post(endpoint, { id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } })).status).toBe(200)
    expect(await (await post(endpoint, { id: 2, method: "tools/list" })).text()).toContain("issue_receipt")
    expect(await (await turn([])).text()).toContain(tool)
    const result = await (await call()).json() as { result: { content: { text: string }[] } }
    const receipt = result.result.content[0]!.text
    expect(receipt).toMatch(/^receipt-[\da-f-]{36}$/)
    expect((await call()).status).toBe(400)
    const delivery = { role: "tool", tool_call_id: "call_receipt", content: receipt }
    expect((await turn([{ ...delivery, content: "different result" }])).status).toBe(400)
    const write = await (await turn([delivery])).text()
    expect(write).toContain(filename)
    expect(write).toContain(receipt)
    const response = await turn([delivery, { role: "tool", tool_call_id: "call_delivery", content: "Created " + filename }])
    expect(await response.text()).toContain("Delivered " + receipt)
    expect(peer.state.turns).toBe(3)
    expect(peer.state.refused).toBe(3)
  } finally {
    await peer.close()
  }
})
