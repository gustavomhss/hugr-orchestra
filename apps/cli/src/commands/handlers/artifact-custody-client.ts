import { request } from "node:http"
import { ArtifactCustodyChannel } from "@orchestra/core/capability/artifact/custody-channel"

/** This private client is constructed only from the protected inherited desktop bootstrap. */
export function artifactCustodyClient(key: Uint8Array, socketPath: string) {
  return ArtifactCustodyChannel.client(key, async (incoming) => {
    const data = new Uint8Array(await incoming.arrayBuffer())
    return await new Promise<Response>((resolve, reject) => {
      const outgoing = request({ socketPath, path: new URL(incoming.url).pathname, method: "POST", agent: false,
        headers: Object.fromEntries(incoming.headers), signal: AbortSignal.timeout(15_000) }, (response) => {
        const chunks: Buffer[] = []
        let size = 0
        response.on("data", (chunk: Buffer) => {
          size += chunk.length
          if (size > 16 * 1024 * 1024) return response.destroy(new Error("Artifact response too large"))
          chunks.push(chunk)
        })
        response.once("error", reject)
        response.once("end", () => {
          const headers = new Headers()
          for (const [name, value] of Object.entries(response.headers)) {
            if (typeof value === "string") headers.set(name, value)
          }
          resolve(new Response(Buffer.concat(chunks), { status: response.statusCode ?? 500, headers }))
        })
      })
      outgoing.once("error", reject)
      outgoing.end(data)
    })
  })
}
