import { expect, test } from "bun:test"
import { STDIO_DEFAULT_MAX_BUFFER_SIZE } from "@modelcontextprotocol/sdk/shared/stdio.js"
import { McpStdio } from "@orchestra/core/mcp/stdio"
import { expectSpawn } from "../fixture/omni-expect"
import { readFile } from "node:fs/promises"

test("fatal MCP stdout buffer overflow closes the transport and stops its owned process", async () => {
  expectSpawn(import.meta.path)
  const nonce = crypto.randomUUID()
  const error = Promise.withResolvers<Error>()
  const closed = Promise.withResolvers<void>()
  const messages: unknown[] = []
  // The child stays alive even when stdin closes; only the transport's cleanup can terminate it.
  const transport = new McpStdio.OmniStdioTransport({
    command: process.execPath,
    args: ["-e", `setInterval(() => {}, 60000); process.stdout.write(Buffer.alloc(${STDIO_DEFAULT_MAX_BUFFER_SIZE + 1}, 120))`, nonce],
  })
  transport.onerror = error.resolve
  transport.onclose = () => closed.resolve()
  transport.onmessage = (message) => messages.push(message)
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Fatal stdio overflow did not close its transport")), 12000)
  })
  try {
    await transport.start()
    const pid = transport.pid
    expect(pid).not.toBeNull()
    expect((await Promise.race([error.promise, deadline])).message).toContain("maximum size")
    await Promise.race([closed.promise, deadline])
    expect(messages).toEqual([])
    await expect(transport.send({ jsonrpc: "2.0", method: "ping", id: 1 })).rejects.toThrow("Not connected")
    if (process.platform === "linux") {
      const argv = await readFile(`/proc/${pid}/cmdline`, "utf8").catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error
        return ""
      })
      expect(argv).not.toContain(nonce)
    }
  } finally {
    clearTimeout(timer)
    await transport.close()
  }
}, 25000)
