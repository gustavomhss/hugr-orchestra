import { expect, test } from "bun:test"
import { generateKeyPairSync, sign } from "node:crypto"
import { mkdir, realpath, writeFile } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { ReviewPackRepo } from "../../src/review-toolkit/packs/repo"
import { ReviewRepoCI } from "../../src/review-toolkit/repo-ci"
import { tmpdir } from "../fixture/tmpdir"

test("only a signed Actions result bound to the host's reviewed project and artifact is admitted", async () => {
  await using dir = await tmpdir()
  const worktree = path.join(await realpath(dir.path), "repo")
  const directory = path.join(await realpath(dir.path), "receipts")
  await mkdir(worktree)
  await mkdir(directory)
  const key = generateKeyPairSync("ed25519")
  const config = { worktree, directory, publicKey: key.publicKey.export({ format: "der", type: "spki" }).toString("base64") }
  const base = "a".repeat(40)
  const head = "b".repeat(40)
  const input = { worktree, base, head }
  const check = {
    id: "repo:bun run lint", invocation: "bun run lint", workflow: "lint.yml", status: "fail",
    snapshot: head, run: 42, job: 43, attempt: 1,
  }
  const receipt = { version: 1, platform: "linux", repository: "owner/repo", worktree, base, head, tree: "c".repeat(40), checks: [check] }
  const file = path.join(directory, `${head}.json`)
  const put = async (value: typeof receipt, payload = value) => {
    const signed = Buffer.from(JSON.stringify(value))
    await writeFile(file, JSON.stringify({
      receipt: Buffer.from(JSON.stringify(payload)).toString("base64"),
      signature: sign(null, signed, key.privateKey).toString("base64"),
    }))
  }

  await put(receipt)
  expect(await ReviewRepoCI.capture(input, config)).toMatchObject({ receipt })
  const hosted = {
    ...receipt,
    holdChallenge: "1".repeat(32),
    checks: [{
      ...check,
      id: "repo:bun run test:ci",
      status: "pass",
      testCases: [{ file: "packages/tui/test/util/error.test.ts", name: "formats the exact approved case" }],
    }],
  }
  await put(hosted)
  expect(await ReviewRepoCI.capture(input, config)).toMatchObject({ receipt: hosted })
  expect(await ReviewRepoCI.capture({ ...input, base: "d".repeat(40) }, config)).toHaveProperty("reason")
  expect(await ReviewRepoCI.capture({ ...input, worktree: directory }, config)).toBeUndefined()
  expect(await ReviewRepoCI.capture({ ...input, worktree: directory }, { ...config, required: true })).toHaveProperty("reason")
  expect(await ReviewRepoCI.capture(input, { required: true })).toHaveProperty("reason")
  await put(receipt, { ...receipt, checks: [{ ...check, status: "pass" }] })
  expect(await ReviewRepoCI.capture(input, config)).toHaveProperty("reason")
  await put({ ...receipt, checks: [check, check] })
  expect(await ReviewRepoCI.capture(input, config)).toHaveProperty("reason")
  await writeFile(file, "x".repeat(128 * 1024 + 1))
  expect(await ReviewRepoCI.capture(input, config)).toHaveProperty("reason")
})

test("the explicit root test guard is not a repository test while the Actions entry stays required", async () => {
  await using dir = await tmpdir()
  const manifest = path.join(dir.path, "package.json")
  await writeFile(path.join(dir.path, "bun.lock"), "")
  await writeFile(manifest, JSON.stringify({ scripts: { test: "echo 'do not run tests from root' && exit 1", "test:ci": "bun run script/test-ci.ts" } }))
  expect((await Effect.runPromise(ReviewPackRepo.gates(dir.path))).map((gate) => gate.id)).toEqual(["repo:bun run test:ci"])
  await writeFile(manifest, JSON.stringify({ scripts: { test: "bun test" } }))
  expect(await Effect.runPromise(ReviewPackRepo.gates(dir.path))).toMatchObject([{ id: "repo:bun run test", skip: ReviewPackRepo.TESTS }])
})
