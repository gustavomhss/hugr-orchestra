// Controllable stdio fixture for the real client's document synchronization and request ordering.
let buffer = Buffer.alloc(0)
const files = new Map()
const pending = []
let hierarchical = false

function send(message) {
  const json = JSON.stringify(message)
  process.stdout.write("Content-Length: " + Buffer.byteLength(json, "utf8") + "\r\n\r\n" + json)
}

function answer(message) {
  const text = files.get(message.params.textDocument.uri) ?? ""
  const name = text.split(/\r\n|\r|\n/)[0]
  const range = { start: { line: 0, character: 0 }, end: { line: 0, character: name.length } }
  send({ jsonrpc: "2.0", id: message.id, result: [{ name, kind: 12, range, selectionRange: range }] })
}

function handle(message) {
  if (message.method === "exit") process.exit(0)
  if (message.method === "textDocument/didOpen") {
    files.set(message.params.textDocument.uri, message.params.textDocument.text)
    return
  }
  if (message.method === "textDocument/didChange") {
    files.set(message.params.textDocument.uri, message.params.contentChanges[0].text)
    return
  }
  if (message.id === undefined || message.method === undefined) return
  if (message.method === "initialize") {
    hierarchical = message.params.capabilities?.textDocument?.documentSymbol?.hierarchicalDocumentSymbolSupport === true
    return send({
      jsonrpc: "2.0", id: message.id,
      result: { capabilities: {
        documentSymbolProvider: true,
        ...(!process.argv.includes("--missing-sync") ? {
          textDocumentSync: process.argv.includes("--no-sync") ? 0
            : process.argv.includes("--no-open-close") ? { openClose: false, change: 2 } : 2,
        } : {}),
        positionEncoding: process.argv.includes("--utf8") ? "utf-8" : "utf-16",
      } },
    })
  }
  if (message.method === "orchestra/hierarchical") return send({
    jsonrpc: "2.0", id: message.id, result: hierarchical,
  })
  if (message.method === "textDocument/documentSymbol") {
    if ((files.get(message.params.textDocument.uri) ?? "").startsWith("hold:")) {
      pending.push(message)
      send({ jsonrpc: "2.0", method: "orchestra/symbolRequested", params: {} })
      return
    }
    return answer(message)
  }
  if (message.method === "orchestra/current") return send({
    jsonrpc: "2.0", id: message.id, result: files.get(message.params.uri) ?? null,
  })
  if (message.method === "orchestra/release") {
    for (const request of pending.splice(0)) answer(request)
  }
  send({ jsonrpc: "2.0", id: message.id, result: null })
}

process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk])
  for (;;) {
    const end = buffer.indexOf("\r\n\r\n")
    if (end === -1) return
    const length = Number(/Content-Length:\s*(\d+)/i.exec(buffer.subarray(0, end).toString("utf8"))?.[1] ?? 0)
    if (buffer.length < end + 4 + length) return
    handle(JSON.parse(buffer.subarray(end + 4, end + 4 + length).toString("utf8")))
    buffer = buffer.subarray(end + 4 + length)
  }
})
