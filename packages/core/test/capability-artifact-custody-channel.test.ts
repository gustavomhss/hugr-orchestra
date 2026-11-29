import { expect, test } from "bun:test"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { ArtifactBlobs } from "../src/capability/artifact/blob"
import { ArtifactCustodyChannel } from "../src/capability/artifact/custody-channel"
import { ArtifactProtectedWorktree } from "../src/capability/artifact/protected-worktree"

test("authenticated custody client publishes and reads through protected provider, rejecting tampering and replay", async () => {
  const key = crypto.getRandomValues(new Uint8Array(32))
  const data = new TextEncoder().encode("name,value\ncoffee,42\n")
  const hash = ArtifactBlobs.hash(data)
  let saved = new Uint8Array()
  let calls = 0
  const provider = await ArtifactProtectedWorktree.open({
    async identity() { return "1:42" },
    async publish(input) { calls++; saved = Uint8Array.from(input.data); return "stored" },
    async read() { calls++; return saved },
  }, [{ registrationID: "registered", worktreeComponent: "worktree", expectedIdentity: "1:42", projectID: "project", directory: "/safe/worktree", repository: "/safe/repository" }])
  const handler = ArtifactCustodyChannel.handler(key, provider)
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: async (request) => (await handler(request)) ?? new Response(null, { status: 404 }) })
  const send = (request: Request) => fetch(new Request(`http://127.0.0.1:${server.port}/_orchestra-artifact-custody/v1`, request))
  let captured: Request | undefined
  const client = ArtifactCustodyChannel.client(key, async (request) => {
    captured = request.clone()
    return send(request)
  })
  expect(await client.registrations!()).toEqual([{ registrationID: "registered", projectID: "project", directory: "/safe/worktree", repository: "/safe/repository" }])
  expect(await client.authorize!({ registrationID: "registered", projectID: "project", directory: "/safe/worktree" })).toBe(true)
  expect(await client.authorize!({ registrationID: "registered", projectID: "project", directory: "/other" })).toBe(false)
  expect(await client.authorize!({ registrationID: "foreign", projectID: "project", directory: "/safe/worktree" })).toBe(false)
  expect(await client.publish({ registrationID: "registered", hash, data })).toBe("published")
  expect(await client.read({ registrationID: "registered", hash, bytes: data.length })).toEqual(data)
  expect((await send(captured!.clone())).status).toBe(403)
  const fresh = ArtifactCustodyChannel.handler(key, provider)
  const admitted = fresh.admit(captured!.clone())
  expect(admitted).toBeDefined()
  expect(fresh.admit(captured!.clone())).toBeUndefined()
  expect((await admitted!(new Request(captured!.url, { method: "POST", body: "tampered" }))).status).toBe(403)
  const wrong = ArtifactCustodyChannel.client(crypto.getRandomValues(new Uint8Array(32)), send)
  await expect(wrong.read({ registrationID: "registered", hash, bytes: data.length })).rejects.toThrow()
  await expect(client.read({ registrationID: "foreign", hash, bytes: data.length })).rejects.toThrow()
  expect(calls).toBe(2)
  server.stop(true)
})

test("derived artifact capability cannot sign Activity requests", async () => {
  const root = crypto.getRandomValues(new Uint8Array(32))
  const artifact = ArtifactCustodyChannel.deriveKey(root)
  expect(artifact).not.toEqual(root)
  expect(artifact).toEqual(ArtifactCustodyChannel.deriveKey(root))
  const owner = await ActivityPrivateChannel.signer(root)
  const derived = await ActivityPrivateChannel.signer(artifact)
  const nonce = ActivityPrivateChannel.nonce()
  const signature = await derived.signArm("arm-request", ActivityPrivateChannel.confirmPath, nonce, "{}")
  expect(await owner.verifyArm("arm-request", ActivityPrivateChannel.confirmPath, nonce, signature, "{}")).toBe(false)
})
