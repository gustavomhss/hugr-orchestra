import { expect, test } from "bun:test"
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { readGenesisKnowledge } from "../src/generated/genesis-knowledge.js"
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
