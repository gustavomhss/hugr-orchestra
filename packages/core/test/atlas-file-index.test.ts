import { expect, test } from "bun:test"
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fromBinary } from "@bufbuild/protobuf"
import { IndexSchema } from "@c4312/scip/scip_pb"
import { fileIndex, moduleLinks } from "../src/atlas-file-index"

test("module links distinguish ambient declarations, strings and literal imports", () => {
  const text = [
    'declare module "*.png" {}',
    'const s = "require(123)"',
    '// import "comment"',
    'import type { A } from "./types"',
    'export { b } from "./b"',
    'const x = import("./asset.wasm" as string)',
    "const y = import(variable)",
    'type C = import("./c").C',
  ].join("\n")
  const links = moduleLinks("a.ts", text)
  expect(links.map((link) => link.specifier)).toEqual(["./types", "./b", "./asset.wasm", "./c"])
  for (const link of links) expect(text.slice(link.offset, link.offset + link.length)).toBe(link.specifier)
})

test("a file index preserves unresolved imports and binds runtime imports to external evidence", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "atlas-files-")))
  try {
    const prefix = '/* í */ import "'
    await writeFile(join(root, "a.ts"), prefix + './b.fixture"\nimport "node:fs"\nimport "./missing"')
    await writeFile(join(root, "b.fixture.ts"), "export const value = 1")
    await writeFile(join(root, "raw.bin"), Buffer.from([0, 1]))
    const inventory = "a.ts\0b.fixture.ts\0raw.bin\0"
    const result = await fileIndex(root, inventory)
    const index = fromBinary(IndexSchema, result.bytes)
    expect(index.documents.map((doc) => doc.relativePath)).toEqual(["a.ts", "b.fixture.ts", "raw.bin"])
    const source = index.documents[0]
    expect(source.occurrences[1].range[1]).toBe(Buffer.byteLength(prefix))
    expect(source.occurrences[1].symbol).toBe(index.documents[1].occurrences[0].symbol)
    expect(source.symbols[0].relationships[0].symbol).toBe(index.externalSymbols[0].symbol)
    expect(index.externalSymbols[0].documentation).toEqual(["node:module.isBuiltin"])
    expect(source.occurrences[3].symbol).toContain("missing")
    expect(result.report.files[0].links.map((link) => link.kind)).toEqual(["file", "external", "missing"])
    expect(result.report.files[2].kind).toBe("binary")
    await expect(fileIndex(root, "../outside\0")).rejects.toThrow("Ambiguous")
    await expect(
      fileIndex(root, inventory, [
        {
          source: "a.ts",
          sha256: "0".repeat(64),
          specifier: "./missing",
          target: "b.fixture.ts",
          evidence: "stale source",
        },
      ]),
    ).rejects.toThrow("Stale")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
