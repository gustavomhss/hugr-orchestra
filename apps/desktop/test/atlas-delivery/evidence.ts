import assert from "node:assert/strict"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { digest } from "./corpus"
import type { Page, Response } from "./playwright"

export function createEvidence(directory: string) {
  mkdirSync(directory, { recursive: true })
  const artifacts: { file: string; bytes: number; sha256: string; kind: string }[] = []
  const requests: { generation: number; method: string; path: string; directory: string | null; bodySha256: string | null }[] = []
  const pageErrors: { generation: number; message: string }[] = []
  const actions: { name: string; generation: number; observation: unknown }[] = []
  const secrets = new Set<string>()
  const redact = (value: string) => [...secrets].reduce((text, secret) => text.replaceAll(secret, "[REDACTED]"), value)
  const write = (file: string, bytes: Uint8Array | string, kind: string) => {
    const content = typeof bytes === "string" ? Buffer.from(bytes) : Buffer.from(bytes)
    writeFileSync(join(directory, file), content, { flag: "wx" })
    const receipt = { file, bytes: content.length, sha256: digest(content), kind }
    artifacts.push(receipt)
    return receipt
  }
  const json = (file: string, value: unknown) => write(file, JSON.stringify(value, null, 2) + "\n", "structured-observation")
  const observe = (page: Page, generation: number, origin: string) => {
    page.on("pageerror", (error) => pageErrors.push({ generation, message: redact(error.message) }))
    page.on("request", (request) => {
      const url = new URL(request.url())
      if (url.origin !== origin || !url.pathname.startsWith("/api/atlas/")) return
      const body = request.postDataBuffer()
      requests.push({ generation, method: request.method(), path: url.pathname,
        directory: url.searchParams.get("location[directory]"), bodySha256: body ? digest(body) : null })
    })
  }
  const response = async (value: Response, name: string, generation: number) => {
    const bytes = await value.body()
    const artifact = write(`${generation}-${name}.response`, bytes, "original-http-response-body")
    actions.push({ generation, name, observation: { method: value.request().method(), path: new URL(value.url()).pathname,
      status: value.status(), location: new URL(value.url()).searchParams.get("location[directory]"), ...artifact } })
    assert.equal(value.status(), 200, `${name} returned HTTP ${value.status()}`)
    return bytes
  }
  const capture = async (page: Page, name: string, generation: number) => {
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    return write(`${generation}-${name}.png`, await page.screenshot({ fullPage: false, animations: "disabled" }), "original-renderer-screenshot")
  }
  return { directory, artifacts, requests, pageErrors, actions, secrets, redact, write, json, observe, response, capture }
}

export type Evidence = ReturnType<typeof createEvidence>
