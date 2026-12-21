#!/usr/bin/env bun

import { resolve } from "node:path"
import { formatGodfileReport, runGodfileGate } from "../packages/script/src/godfile.ts"

export * from "../packages/script/src/godfile.ts"

function parseArgs(args: string[]) {
  const base = args.indexOf("--base")
  if (base === -1) return { baseRef: process.env.GODFILE_BASE_REF ?? "origin/dev" }
  if (!args[base + 1] || args.length !== 2) throw new Error("Usage: bun run script/godfile.ts [--base <git-ref>]")
  return { baseRef: args[base + 1] }
}

if (import.meta.main) {
  const { baseRef } = parseArgs(Bun.argv.slice(2))
  const report = runGodfileGate({ cwd: resolve(import.meta.dir, ".."), baseRef })
  console.log(formatGodfileReport(report))
  if (report.errors.length > 0) process.exitCode = 1
}
