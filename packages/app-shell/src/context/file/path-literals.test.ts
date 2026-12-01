import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createPathHelpers, encodeFilePath, unquoteGitPath } from "./path"
import { listFileNodes, readFileContent } from "./read"
import { flattenLiveFileTreeV2 } from "../../components/file-tree-v2-model"

test("POSIX URI-reserved filenames and Windows separators retain their established meanings", () => {
  const posix = createPathHelpers(() => "/repo")
  for (const filename of ["notes#review.md", "notes?review.md", "a%20b.txt", "a%2520b.txt"])
    expect(posix.pathFromTab(posix.tab(filename))).toBe(filename)

  const windows = createPathHelpers(() => "C:\\repo")
  expect(windows.pathFromTab(windows.tab("C:\\repo\\a\\b.txt"))).toBe("a/b.txt")
  expect(windows.pathFromTab("file:///C:/repo/notes%23review%2520.md")).toBe("notes#review%20.md")
})

test.each([
  { name: "literal POSIX backslash", filename: "a\\b.txt", neighbor: "a/b.txt" },
  { name: "literal POSIX surrounding quotes", filename: '"notes.md"', neighbor: "notes.md" },
  { name: "literal leading backslash", filename: "\\notes.md", neighbor: "notes.md" },
  { name: "literal dot and backslash", filename: ".\\notes.md", neighbor: "notes.md" },
  { name: "literal drive-like name", filename: "C:\\notes.md", neighbor: "C:/notes.md" },
])("raw filesystem name survives tab roundtrip: $name", ({ filename, neighbor }) => {
  const path = createPathHelpers(() => "/repo")
  const selected = path.pathFromTab(path.tab(filename))
  expect(selected).toBe(filename)
  expect(selected).not.toBe(neighbor)
  expect(path.normalize(selected!)).toBe(filename)
  expect(path.normalize(`/repo/${filename}`)).toBe(filename)
})

test("raw names and Git's quoted transport have distinct decoding boundaries", () => {
  const raw = '"a\\303\\251.txt"'
  const path = createPathHelpers(() => "/repo")
  expect(path.normalize(raw)).toBe(raw)
  expect(path.pathFromTab(path.tab(raw))).toBe(raw)
  expect(unquoteGitPath(raw)).toBe("aé.txt")
})

test("POSIX root matching does not equate a backslash with a separator", () => {
  const path = createPathHelpers(() => "/repo\\literal")
  expect(path.normalize("/repo\\literal/file.txt")).toBe("file.txt")
  expect(path.normalize("/repo/literal/file.txt")).toBe("repo/literal/file.txt")
  expect(path.pathFromTab(path.tab("a\\b.txt"))).toBe("a\\b.txt")
})

test("relative encoding uses explicit Windows context without changing POSIX names", () => {
  expect(encodeFilePath("a\\b.txt")).toBe("a%5Cb.txt")
  expect(encodeFilePath("a\\b.txt", true)).toBe("a/b.txt")
  expect(encodeFilePath("/repo/a\\b.txt")).toBe("/repo/a%5Cb.txt")
  for (const root of ["C:\\repo", "C:/repo", "\\\\server\\share"]) {
    const path = createPathHelpers(() => root)
    expect(path.pathFromTab(path.tab("folder\\file.txt"))).toBe("folder/file.txt")
  }
})

for (const directory of ["workspace", "workspace\\"]) test.skipIf(process.platform === "win32")(`list, tree, tab and read preserve physical POSIX files in ${directory}`, async () => {
  const temporary = await mkdtemp(join(tmpdir(), "orchestra-path-literals-"))
  const root = join(temporary, directory)
  const reads: string[] = []
  try {
    await mkdir(join(root, "a"), { recursive: true })
    const files = new Map([
      ["a\\b.txt", "literal backslash"],
      ["a/b.txt", "nested neighbour"],
      ['"notes.md"', "literal quotes"],
      ["notes.md", "unquoted neighbour"],
    ])
    await Promise.all([...files].map(([name, value]) => writeFile(join(root, name), value)))
    // Only the SDK filesystem seam is adapted; the listing, tab and content helpers are production code.
    const sdk = {
      directory: root,
      api: {
        file: {
          list: async (input: { path: string }) => ({
            data: (await readdir(join(root, input.path), { withFileTypes: true })).map((entry) => ({
              path: input.path ? `${input.path}/${entry.name}` : entry.name,
              type: entry.isDirectory() ? "directory" : "file",
            })),
          }),
          read: async (input: { path: string }) => {
            reads.push(input.path)
            return new Uint8Array(await readFile(join(root, input.path)))
          },
        },
      },
    } as unknown as Parameters<typeof listFileNodes>[0]
    const path = createPathHelpers(() => root)
    const nodes = await listFileNodes(sdk, "")
    const nested = await listFileNodes(sdk, "a")
    const rows = flattenLiveFileTreeV2(
      (directory) => directory === "" ? nodes : directory === "a" ? nested : [],
      () => true,
      path.normalizeDir,
    )
    const keyed = new Map(rows.map((row) => [row.node.path, row.node]))
    expect(keyed.size).toBe(rows.length)
    expect(keyed.get("a\\b.txt")?.originalPath).toBe("a\\b.txt")
    expect(keyed.get("a/b.txt")?.originalPath).toBe("a/b.txt")
    for (const name of ["a\\b.txt", '"notes.md"']) {
      const node = nodes.find((entry) => entry.path === name)
      expect(node).toBeDefined()
      expect(node!.name).toBe(name)
      expect(node!.absolute).toBe(join(root, name))
      const selected = path.pathFromTab(path.tab(node!.path))!
      expect(await readFileContent(sdk, path.normalize(selected))).toEqual({
        type: "text",
        content: files.get(name)!,
      })
      expect(path.pathFromTab(path.tab(node!.absolute))).toBe(name)
      const drag = `file://${encodeFilePath(keyed.get(name)!.absolute)}`
      expect(decodeURIComponent(new URL(drag).pathname)).toBe(join(root, name))
    }
    expect(reads).toEqual(["a\\b.txt", '"notes.md"'])
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
})
