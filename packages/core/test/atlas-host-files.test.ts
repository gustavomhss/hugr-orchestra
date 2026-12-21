import { expect, test } from "bun:test"
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { captureFiles, materialize } from "../src/atlas-host-files"
import { tmpdir } from "./fixture/tmpdir"

test("materialization checks every expected file before replacing any user edits", async () => {
  await using directory = await tmpdir()
  await writeFile(path.join(directory.path, "OWN-SNAPSHOT.json"), "snapshot before")
  await writeFile(path.join(directory.path, "coverage.md"), "coverage before")
  const files = await captureFiles(directory.path, [
    { path: "coverage.md", content: "coverage after" }, { path: "OWN-SNAPSHOT.json", content: "snapshot after" },
  ])
  await writeFile(path.join(directory.path, "OWN-SNAPSHOT.json"), "concurrent user edit")
  await expect(materialize(directory.path, files)).rejects.toThrow("Ownership target changed")
  expect(await readFile(path.join(directory.path, "coverage.md"), "utf8")).toBe("coverage before")
  expect(await readFile(path.join(directory.path, "OWN-SNAPSHOT.json"), "utf8")).toBe("concurrent user edit")
})

test("a partially written exact bundle reconciles without overwriting a different destination", async () => {
  await using directory = await tmpdir()
  const files = await captureFiles(directory.path, [
    { path: "skills/own/SKILL.md", content: "verified skill" }, { path: "OWN-SNAPSHOT.json", content: "verified snapshot" },
  ])
  await mkdir(path.join(directory.path, "skills/own"), { recursive: true })
  // Simulates interruption after the first atomic file publication, before the snapshot and operation receipt.
  await writeFile(path.join(directory.path, "skills/own/SKILL.md"), files[0].content)
  expect(await materialize(directory.path, files)).toEqual(files.map((file) => file.path))
  expect(await materialize(directory.path, files)).toEqual(files.map((file) => file.path))
  expect(await readFile(path.join(directory.path, "OWN-SNAPSHOT.json"), "utf8")).toBe("verified snapshot")
})

test.skipIf(process.platform === "win32")("prepared output cannot cross a symlinked parent or escape the project", async () => {
  await using directory = await tmpdir()
  await using external = await tmpdir()
  const files = await captureFiles(directory.path, [{ path: "skills/own/SKILL.md", content: "verified skill" }])
  await symlink(external.path, path.join(directory.path, "skills"))
  await expect(materialize(directory.path, files)).rejects.toThrow("unsafe")
  await expect(captureFiles(directory.path, [{ path: "../external", content: "escape" }])).rejects.toThrow("invalid")
  await expect(captureFiles(directory.path, [{ path: ".git/config", content: "escape" }])).rejects.toThrow("invalid")
})

test("a write precondition cannot identify invalid UTF-8 through replacement characters", async () => {
  await using directory = await tmpdir()
  await writeFile(path.join(directory.path, "OWN-SNAPSHOT.json"), Buffer.from([0xff]))
  await expect(captureFiles(directory.path, [{ path: "OWN-SNAPSHOT.json", content: "verified snapshot" }]))
    .rejects.toThrow("not valid UTF-8")
  expect(await readFile(path.join(directory.path, "OWN-SNAPSHOT.json"))).toEqual(Buffer.from([0xff]))
})
