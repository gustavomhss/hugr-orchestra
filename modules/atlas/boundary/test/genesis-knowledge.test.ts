import { expect, test } from "bun:test"
import { mkdtemp, mkdir, rm, truncate, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { readGenesisJSON, readGenesisKnowledge } from "../src/generated/genesis-knowledge.js"
import fixture from "./fixtures/genesis-knowledge.json"
import batches from "./fixtures/genesis-batches.json"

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

    // Reusing the identity check must not reuse mutable results or trust same-size replacements.
    documents[0]!.reviews[0]!.provenance = "modified by caller"
    const reread = await readGenesisKnowledge([fixture.scope], mounts)
    expect(reread[0]?.reviews[0]?.provenance).toBe("Native binding to fixture approval reviewer-a")
    const original = fixture.objects[fixture.body as keyof typeof fixture.objects]
    if (!("bytes" in original)) throw new Error("Expected a body fixture")
    await writeObject(fixture.body, { ...original, bytes: [66, ...original.bytes.slice(1)] })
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

test("preserves manifest order across batches and rejects an invalid artifact binding", async () => {
  const root = await mkdtemp(join(tmpdir(), "atlas-genesis-batches-"))
  const writeObject = async (hash: string, value: unknown) => {
    const file = join(root, ".atlas", "cas", hash.slice(0, 2), hash)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, JSON.stringify(value))
  }
  try {
    await Promise.all(Object.entries(fixture.objects).map(([hash, value]) => writeObject(hash, value)))
    // Pinned by the canonical Atlas encoder. Exercise the shipped boundary with no source-package imports.
    const original = fixture.objects["8bc28e94804395ae663759417ee19148f5c87b19fef3761c635241756389134a"]
    const entries = batches.entries
    await Promise.all(entries.slice(1).map((entry) => writeObject(entry.artifact, { ...original, key: entry.key })))
    const manifest = batches.manifest
    await writeObject(manifest, { kind: "ownership-manifest", scope: fixture.scope.scope, entries })
    const scope = { ...fixture.scope, manifest, artifacts: entries.length }
    const mounts = [{ root, scope: scope.scope, manifest }]
    const documents = await readGenesisKnowledge([scope], mounts)
    expect(documents.map((document) => document.key)).toEqual(entries.map((entry) => entry.key))

    const invalidEntries = entries.map((entry, index) => index === 5 ? { ...entry, artifact: entries[0]!.artifact } : entry)
    const invalidManifest = batches.invalid
    await writeObject(invalidManifest, { kind: "ownership-manifest", scope: scope.scope, entries: invalidEntries })
    await expect(readGenesisKnowledge([{ ...scope, manifest: invalidManifest }], [{ ...mounts[0]!, manifest: invalidManifest }]))
      .rejects.toThrow("Invalid Genesis artifact")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
