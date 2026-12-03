import { createServer } from "node:http"
import { chmod, mkdir, rm } from "node:fs/promises"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { ActivityStopBootstrap } from "@orchestra/core/activity-stop-bootstrap"
import { ArtifactBootstrap } from "@orchestra/core/capability/artifact/bootstrap"

const key = new Uint8Array(32).fill(19)
const token = "a".repeat(64)
const mode = process.argv[2]

if (mode === "custody") {
  const directory = process.argv[3]
  if (process.getuid?.() !== 0 || !/^\/run\/orchestra-owned-[a-f0-9-]{36}$/.test(directory ?? ""))
    throw new Error("The protected polling fixture requires its own root-owned custody directory")
  const socket = `${directory}/custody.sock`
  const signer = await ActivityPrivateChannel.signer(key)
  const server = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== ActivityPrivateChannel.stopCredentialIssuePath) {
      response.writeHead(404).end()
      return
    }
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of request) {
      size += chunk.length
      if (size > ActivityPrivateChannel.maxBodyBytes) { response.writeHead(413).end(); return }
      chunks.push(Buffer.from(chunk))
    }
    const body = Buffer.concat(chunks).toString("utf8")
    const nonce = request.headers[ActivityPrivateChannel.nonceHeader]
    const mac = request.headers[ActivityPrivateChannel.macHeader]
    if (typeof nonce !== "string" || typeof mac !== "string" ||
      !await signer.verifyArm("arm-request", ActivityPrivateChannel.stopCredentialIssuePath, nonce, mac, body)) {
      response.writeHead(403).end()
      return
    }
    const value = JSON.parse(body) as { pid: number; startTicks: string; sidecarSessionID: string; previewDigest: string; expiresAt: number }
    if (!(value.pid > 0) || !value.startTicks || !value.sidecarSessionID || !value.previewDigest || value.expiresAt <= Date.now()) {
      response.writeHead(400).end()
      return
    }
    const reply = JSON.stringify({ token })
    response.writeHead(200, { [ActivityPrivateChannel.macHeader]: await signer.signArm("arm-response", ActivityPrivateChannel.stopCredentialIssuePath, nonce, reply) })
    response.end(reply)
    console.log("CREDENTIAL_ISSUED")
  })
  let closing: Promise<void> | undefined
  const close = () => closing ??= (async () => {
    clearTimeout(containment)
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await rm(directory, { recursive: true, force: true })
    key.fill(0)
    console.log("CUSTODY_CLOSED")
    process.exit(0)
  })()
  const containment = setTimeout(() => { void close() }, 20_000)
  process.stdin.resume()
  process.stdin.once("end", () => { void close() })
  process.once("SIGTERM", () => { void close() })
  await mkdir(directory, { mode: 0o755 })
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(socket, resolve) })
  await chmod(socket, 0o666)
  console.log("CUSTODY_READY")
}

if (mode === "owned") {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk))
  const input = Buffer.concat(chunks)
  const artifact = ArtifactBootstrap.decode(input)
  const bootstrap = artifact && ActivityStopBootstrap.decode(artifact.activity)
  if (!artifact || !bootstrap || bootstrap.token !== token || bootstrap.socketPath !== process.env.OWNED_TEST_SOCKET ||
    bootstrap.humanID !== "fixture-human" || !artifact.key.every((value) => value === 19))
    throw new Error("The protected polling fixture did not receive a valid protected bootstrap")
  const privateKey = ActivityPrivateChannel.keyFromFrame(bootstrap.frame)
  if (!privateKey) throw new Error("Missing private approval key")
  const signer = await ActivityPrivateChannel.signer(privateKey)
  input.fill(0); artifact.activity.fill(0); artifact.key.fill(0); bootstrap.frame.fill(0); privateKey.fill(0)
  const index = process.argv.indexOf("--port")
  Bun.serve({
    hostname: "127.0.0.1", port: Number(process.argv[index + 1]),
    async fetch(request) {
      if (new URL(request.url).pathname === ActivityPrivateChannel.path) {
        const nonce = request.headers.get(ActivityPrivateChannel.nonceHeader)
        const mac = request.headers.get(ActivityPrivateChannel.macHeader)
        if (!nonce || !await signer.verify("probe-request", nonce, mac)) return new Response(null, { status: 403 })
        console.log("PRIVATE_PROBE")
        return new Response(null, { status: 204, headers: { [ActivityPrivateChannel.macHeader]: await signer.sign("probe-response", nonce) } })
      }
      console.log("HEALTH")
      return new Response("ok", { status: process.env.OWNED_TEST_STATUS === "200" ? 200 : 503 })
    },
  })
  console.log("PROTECTED_BOOTSTRAP")
}
