// Real stdio boundary for navigation capability, source synchronization and cancellation tests.
let buffer = Buffer.alloc(0)
const files = new Map()
const pending = []

function send(message) {
  const json = JSON.stringify(message)
  process.stdout.write("Content-Length: " + Buffer.byteLength(json, "utf8") + "\r\n\r\n" + json)
}

function result(message, value) {
  send({ jsonrpc: "2.0", id: message.id, result: value })
}

function answer(message) {
  const uri = message.params.textDocument?.uri ?? message.params.item?.uri
  const text = files.get(uri) ?? ""
  const range = { start: { line: 0, character: 0 }, end: { line: 0, character: text.length } }
  const item = { name: "sample", kind: 12, uri, range, selectionRange: range }
  if (process.argv.includes("--request-error")) {
    return send({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: "private diagnostic text must not escape" } })
  }
  if (text.startsWith("empty")) return result(message, [])
  if (message.method === "textDocument/prepareCallHierarchy")
    return result(message, [{ ...item, uri: process.argv.includes("--wrong-target") ? "file:///private.ts" : uri }])
  if (message.method === "callHierarchy/incomingCalls") return result(message, [{ from: item, fromRanges: [range] }])
  if (message.method === "callHierarchy/outgoingCalls") return result(message, [{ to: item, fromRanges: [range] }])
  if (message.method === "textDocument/definition")
    return result(message, [{ targetUri: uri, targetRange: range, targetSelectionRange: range }])
  return result(message, [{ uri, range }])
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
  if (message.method === "initialize") return result(message, { capabilities: {
    textDocumentSync: process.argv.includes("--no-sync") ? 0 : 2,
    positionEncoding: process.argv.includes("--utf8") ? "utf-8" : "utf-16",
    ...(!process.argv.includes("--unsupported") ? {
      definitionProvider: true, referencesProvider: true, implementationProvider: true, callHierarchyProvider: true,
    } : {}),
  } })
  if (message.method === "orchestra/current") return result(message, files.get(message.params.uri) ?? null)
  if (message.method === "orchestra/release") {
    for (const request of pending.splice(0)) answer(request)
    return result(message, null)
  }
  if (["textDocument/definition", "textDocument/references", "textDocument/implementation",
    "textDocument/prepareCallHierarchy", "callHierarchy/incomingCalls", "callHierarchy/outgoingCalls"].includes(message.method)) {
    const uri = message.params.textDocument?.uri ?? message.params.item?.uri
    const hold = (files.get(uri) ?? "").startsWith("hold:")
    if (hold && !(process.argv.includes("--hold-hierarchy-answer") && message.method === "textDocument/prepareCallHierarchy")) {
      pending.push(message)
      send({ jsonrpc: "2.0", method: "orchestra/navigationRequested", params: {} })
      return
    }
    return answer(message)
  }
  result(message, null)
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
