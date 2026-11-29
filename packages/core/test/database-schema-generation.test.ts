import { expect, test } from "bun:test"
import { $ } from "bun"
import path from "node:path"
import { rm } from "node:fs/promises"
import { SchemaLayout } from "../script/schema-layout"

test("schema layout preserves SQL order and classifies Board indexes by their target table", () => {
  const statements = [
    "CREATE TABLE `project` (`id` text PRIMARY KEY);",
    "CREATE TABLE `board_issue` (`id` text PRIMARY KEY);",
    "CREATE TABLE `board_project` (`id` text PRIMARY KEY);",
    "CREATE TABLE `session` (`id` text PRIMARY KEY);",
    "CREATE INDEX `board_named_session` ON `session` (`id`);",
    "CREATE INDEX `unprefixed_issue` ON `board_issue` (`id`);",
    "CREATE UNIQUE INDEX `board_project_key` ON `board_project` (`id`);",
    "CREATE INDEX `session_id` ON `session` (`id`);",
  ]
  const parts = SchemaLayout.plan(statements.join("\n--> statement-breakpoint\n"))
  expect(parts.flatMap((part) => part.statements)).toEqual(statements)
  expect(parts.filter((part) => part.phase)).toEqual([
    { phase: "tables", statements: statements.slice(1, 3) },
    { phase: "indexes", statements: statements.slice(5, 7) },
  ])
})

test("schema layout refuses to batch noncontiguous Board phases", () => {
  const project = "CREATE TABLE `board_project` (`id` text PRIMARY KEY);"
  const issue = "CREATE TABLE `board_issue` (`id` text PRIMARY KEY);"
  const session = "CREATE TABLE `session` (`id` text PRIMARY KEY);"
  const projectIndex = "CREATE INDEX `project_id` ON `board_project` (`id`);"
  const issueIndex = "CREATE INDEX `issue_id` ON `board_issue` (`id`);"
  const sessionIndex = "CREATE INDEX `session_id` ON `session` (`id`);"
  const sql = (statements: string[]) => statements.join("--> statement-breakpoint")
  expect(() => SchemaLayout.plan(sql([project, session, issue, projectIndex]))).toThrow("Board tables statements are not contiguous")
  expect(() => SchemaLayout.plan(sql([project, issue, projectIndex, sessionIndex, issueIndex]))).toThrow("Board indexes statements are not contiguous")
})

// Pin committed bytes before exercising the real generator in CI and both helper drift controls.
test("schema generation reproduces both modules and rejects a changed or missing board helper", async () => {
  const script = path.resolve(import.meta.dir, "../script/migration.ts")
  const schema = path.resolve(import.meta.dir, "../src/database/schema.gen.ts")
  const helper = path.resolve(import.meta.dir, "../src/database/schema-board.gen.ts")
  const original = await Bun.file(schema).text()
  if (!(await Bun.file(helper).exists())) throw new Error("Committed Board database schema helper is missing")
  const previous = await Bun.file(helper).text()
  const run = (check: boolean) => $`bun ${script} ${check ? ["--check"] : []}`.quiet().nothrow()
  try {
    const committed = await run(true)
    if (committed.exitCode !== 0) {
      console.error("Committed database schema byte diagnostics:", JSON.stringify({
        main: { first120: original.slice(0, 120), crlf: original.includes("\r\n") },
        helper: { first120: previous.slice(0, 120), crlf: previous.includes("\r\n") },
      }))
    }
    expect(committed.exitCode, `Committed database schema drift check failed: ${committed.stderr.toString()}`).toBe(0)
    const generated = await run(false)
    expect(generated.exitCode, generated.stderr.toString()).toBe(0)
    const main = await Bun.file(schema).text()
    const board = await Bun.file(helper).text()
    expect(main, "Regeneration changed committed main database schema bytes").toBe(original)
    expect(board, "Regeneration changed committed Board database schema bytes").toBe(previous)
    expect(main).toContain("yield* board.tables(tx)")
    expect(main).toContain("yield* board.indexes(tx)")
    expect(board).toContain("review_tier")
    expect(board).toContain("review_accepted_unavailable")
    expect((await run(true)).exitCode).toBe(0)

    await Bun.write(helper, board.replace("review_tier", "unrelated_tier"))
    const corrupt = await run(true)
    expect(corrupt.exitCode).not.toBe(0)
    expect(corrupt.stderr.toString()).toContain("Board database schema is missing or stale")

    await rm(helper)
    const missing = await run(true)
    expect(missing.exitCode).not.toBe(0)
    expect(missing.stderr.toString()).toContain("Board database schema is missing or stale")
    await Bun.write(helper, board)
  } finally {
    await Bun.write(schema, original)
    await Bun.write(helper, previous)
  }
}, 120_000)
