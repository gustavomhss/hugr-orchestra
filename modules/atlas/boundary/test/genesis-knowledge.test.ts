import { expect, test } from "bun:test"
import { mkdtemp, mkdir, rm, truncate, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { readGenesisJSON, readGenesisKnowledge } from "../src/generated/genesis-knowledge.js"
import fixture from "./fixtures/genesis-knowledge.json"

test("reads native reviewer bindings and refuses a replaced body at the approved address", async () => {
  const root = await mkdtemp(join(tmpdir(), "atlas-genesis-knowledge-"))
  const writeObject = async (hash: string, value: unknown) => {
    const file = join(root, ".atlas", "cas", hash.slice(0, 2), hash)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, JSON.stringify(value))
  }
  try {
    await Promise.all(Object.entries(fixture.objects).map(([hash, value]) => writeObject(hash, value)))
    const mounts = [{ root, scope: fixture.scope.scope, manifest: fixture.scope.manifest }]
    const documents = await readGenesisKnowledge([fixture.scope], mounts)
    expect(documents.map((document) => ({
      key: document.key,
      body: document.body,
      text: document.text,
      reviewers: document.reviews.map((review) => review.reviewer),
      provenance: document.reviews[0]?.provenance,
    }))).toEqual([{
      key: fixture.scope.entry,
      body: fixture.body,
      text: fixture.text,
      reviewers: ["reviewer-a", "reviewer-b"],
      provenance: "Native binding to fixture approval reviewer-a",
    }])

    await writeObject(fixture.body, { kind: "ownership-body", bytes: [65] })
    await expect(readGenesisKnowledge([fixture.scope], mounts)).rejects.toThrow("Genesis CAS identity mismatch")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("reads regular Genesis requests and rejects a request above its byte limit", async () => {
  const root = await mkdtemp(join(tmpdir(), "atlas-genesis-request-"))
  const file = join(root, "request.json")
  try {
    await writeFile(file, JSON.stringify({ mounts: [] }))
    await expect(readGenesisJSON(file, 8 * 1024 * 1024)).resolves.toEqual({ mounts: [] })
    await truncate(file, 8 * 1024 * 1024 + 1)
    await expect(readGenesisJSON(file, 8 * 1024 * 1024)).rejects.toThrow("Invalid Genesis file")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
