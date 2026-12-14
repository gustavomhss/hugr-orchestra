import { expect, test } from "bun:test"
import { freeModel, livePrompt, liveSession, writeResult } from "./live-contract"
import { blockedFile, blockedPrompt, filename, isolationAnswer, isolationPrompt, probeAnswer, probePrompts, taskPeer } from "./task-peer"

test("the installed task peer requires the discovered MCP identity and the actual receipt before allowing a write", async () => {
  const peer = await taskPeer(undefined, true)
  try {
    const endpoint = peer.config.mcp.servers.delivery.url
    const model = peer.config.providers.fixture.api.url + "/chat/completions"
    const post = (url: string, value: object) => fetch(url, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value),
      redirect: "error", signal: AbortSignal.timeout(2000),
    })
    const tool = "mcp_" + "a".repeat(43)
    const message = { role: "user", content: livePrompt }
    const turn = (messages: object[]) => post(model, {
      model: "delivery", messages: [message, ...messages],
      tools: [{ function: { name: tool, description: 'MCP server "delivery", tool "issue_receipt".' } }, { function: { name: "write" } }],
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
    const response = await turn([delivery, { role: "tool", tool_call_id: "call_delivery", content: writeResult }])
    expect(await response.text()).toContain("Delivered " + receipt)
    expect(peer.state.turns).toBe(3)
    expect(peer.state.refused).toBe(3)

    const followup = [delivery, { role: "tool", tool_call_id: "call_delivery", content: writeResult },
      { role: "user", content: blockedPrompt }]
    expect((await turn([delivery])).status).toBe(400)
    expect(await (await turn(followup)).text()).toContain(blockedFile)
    const blocked = { role: "tool", tool_call_id: "call_blocked", content: writeResult }
    expect((await turn([...followup, blocked])).status).toBe(400)
    const refusal = { ...blocked, content: "Orchestra's permission rules deny this call." }
    expect(await (await turn([...followup, refusal])).text()).toContain("Denied by project permissions.")
    expect(peer.state.denialTurns).toBe(2)
    const separate = (results: object[]) => post(model, {
      model: "delivery", messages: [{ role: "user", content: isolationPrompt }, ...results],
      tools: [{ function: { name: "write" } }],
    })
    expect((await turn([])).status).toBe(400)
    expect(await (await separate([])).text()).toContain("call_isolated")
    const denied = { role: "tool", tool_call_id: "call_isolated", content: writeResult }
    expect((await separate([denied])).status).toBe(400)
    expect((await separate([{ ...denied, content: refusal.content }])).status).toBe(400)
    const content = "Orchestra's permission rules deny this call (deny rules: * *; edit delivery.txt)."
    expect((await separate([{ ...denied, content: content + receipt }])).status).toBe(400)
    expect((await separate([{ ...denied, content, tool_call_id: "call_blocked" }])).status).toBe(400)
    expect(await (await separate([{ ...denied, content }])).text()).toContain(isolationAnswer)
    expect(peer.state.isolationTurns).toBe(2)

    const probe = (index: number, outputs: string[], names = ["bash", "grep", "glob"]) => post(model, {
      model: "delivery", tools: names.map((name) => ({ function: { name } })),
      messages: [{ role: "user", content: probePrompts[index] }, ...outputs.map((content, i) =>
        ({ role: "tool", tool_call_id: "call_" + index + "_" + names[i], content }))],
    })
    expect((await probe(1, [])).status).toBe(400)
    expect((await probe(0, [], ["bash"])).status).toBe(400)
    const calls = await (await probe(0, [])).text()
    expect(calls).toContain("echo observed >> marker.txt")
    expect(calls).toContain("call_0_grep")
    expect(calls).toContain("call_0_glob")
    const success = ["Command exited with code 0.", peer.sample.text, peer.sample.file]
    expect((await probe(0, success.slice(0, 2))).status).toBe(400)
    expect((await probe(0, [success[0]!, "PROBE", peer.sample.file])).status).toBe(400)
    expect(await (await probe(0, success)).text()).toContain(probeAnswer)
    expect(await (await probe(1, [])).text()).toContain("call_1_bash")
    const errors = [refusal.content, "Unable to grep for PROBE", "Unable to find files matching source-*.txt"]
    for (const leak of [peer.sample.file, peer.sample.text, receipt, ": unavailable"]) {
      expect((await probe(1, [errors[0]!, errors[1] + leak, errors[2]!])).status).toBe(400)
    }
    expect((await probe(1, [errors[0]!, errors[1]!, errors[2] + ": unavailable"])).status).toBe(400)
    expect((await probe(1, success)).status).toBe(400)
    expect(await (await probe(1, errors)).text()).toContain(probeAnswer)
    expect((await probe(1, errors)).status).toBe(400)
    expect(peer.state.probeTurns).toBe(4)
    expect(peer.state.turns).toBe(3)
    expect(peer.state.calls).toBe(1)
  } finally {
    await peer.close()
  }
})

test("the installed command and search grants stay out of normal and live journeys", async () => {
  for (const relay of [undefined, "http://127.0.0.1:1234/81ee5b42-14e4-495c-b8e0-12b194827955"]) {
    const peer = await taskPeer(relay, Boolean(relay))
    try {
      expect(peer.config.agents.maestro.permissions.map((rule) => rule.action)).toEqual(["*", "mcp_*", "edit"])
    } finally {
      await peer.close()
    }
  }
})

test("the foreign frame witness is static, local, and restricted to scripted installed rehearsals", async () => {
  for (const input of [
    { relay: undefined, rehearsal: true, enabled: true },
    { relay: undefined, rehearsal: false, enabled: false },
    { relay: "http://127.0.0.1:1234/81ee5b42-14e4-495c-b8e0-12b194827955", rehearsal: true, enabled: false },
  ]) {
    const peer = await taskPeer(input.relay, input.rehearsal)
    try {
      const url = new URL("/untrusted-renderer", peer.config.providers.fixture.api.url)
      expect(peer.browserProbe).toBe(input.enabled ? url.href : undefined)
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(2000) })
      expect(response.status).toBe(input.enabled ? 200 : 405)
      const body = await response.text()
      if (input.enabled) {
        expect(response.headers.get("content-security-policy")).toBe("default-src 'none'")
        expect(body).toContain("Synthetic isolated frame")
      }
      expect(peer.state.turns).toBe(0)
      expect(peer.state.calls).toBe(0)
      expect(peer.state.refused).toBe(0)
    } finally {
      await peer.close()
    }
  }
})

const receipt = "receipt-81ee5b42-14e4-495c-b8e0-12b194827955"
const decision = (name: string, args: object) => ({
  id: "gen-" + name, model: freeModel,
  usage: { cost: 0, total_tokens: 123 },
  choices: [{ finish_reason: "tool_calls", message: {
    role: "assistant", tool_calls: [{ type: "function", function: { name, arguments: JSON.stringify(args) } }],
  } }],
})

test("the live relay binds three free model decisions to the synthetic prompt and observed results", () => {
  const session = liveSession()
  const first = session.request(0, "")
  expect(first.messages).toEqual([{ role: "user", content: livePrompt }])
  expect(first.model).toBe("nvidia/nemotron-3-ultra-550b-a55b:free")
  expect(first.provider).toEqual({ allow_fallbacks: false, max_price: { prompt: 0, completion: 0, request: 0 } })
  expect(first.tools.map((tool) => tool.function.name)).toEqual(["issue_receipt", "write"])
  const firstDecision = session.accept(decision("issue_receipt", {}))
  expect(firstDecision.call?.name).toBe("issue_receipt")
  expect(firstDecision.observation).toEqual({
    model: freeModel, cost: 0, totalTokens: 123, responseIdSha256: new Bun.CryptoHasher("sha256").update("gen-issue_receipt").digest("hex"),
  })
  expect(session.request(1, receipt).messages.at(-1)).toEqual({ role: "tool", tool_call_id: "call_receipt", content: receipt })
  const args = { path: filename, content: receipt }
  expect(session.accept(decision("write", args)).call?.args).toEqual(args)
  expect(session.request(2, writeResult).messages.at(-1)).toEqual({ role: "tool", tool_call_id: "call_delivery", content: writeResult })
  const content = "Delivered " + receipt
  expect(session.accept({
    id: "gen-final", model: freeModel, usage: { cost: 0, total_tokens: 180 },
    choices: [{ finish_reason: "stop", message: { role: "assistant", content } }],
  }).content).toBe(content)
  expect(() => session.request(3, "")).toThrow()
})

test("the live relay refuses extra context, overlapping turns, paid responses, substituted tools and writes", () => {
  expect(() => liveSession().request(0, "private context")).toThrow()
  const valid = decision("issue_receipt", {})
  for (const response of [
    { ...valid, model: "other:free" },
    { ...valid, id: "" },
    { ...valid, usage: { cost: 0, total_tokens: 0 } },
    { ...valid, usage: { cost: 1, total_tokens: 12 } },
    decision("read", {}), decision("issue_receipt", { extra: true }),
  ]) {
    const session = liveSession()
    session.request(0, "")
    expect(() => session.request(0, "")).toThrow()
    expect(() => session.accept(response)).toThrow()
  }
  for (const args of [{ path: "../other.txt", content: receipt }, { path: filename, content: "forged" }]) {
    const session = liveSession()
    session.request(0, "")
    session.accept(valid)
    session.request(1, receipt)
    expect(() => session.accept(decision("write", args))).toThrow()
  }
  const replay = liveSession()
  replay.request(0, "")
  replay.accept(valid)
  replay.request(1, receipt)
  expect(() => replay.accept({ ...decision("write", { path: filename, content: receipt }), id: valid.id })).toThrow()
  const session = liveSession()
  session.request(0, "")
  session.accept(valid)
  expect(() => session.request(1, receipt + " extra context")).toThrow()
})
