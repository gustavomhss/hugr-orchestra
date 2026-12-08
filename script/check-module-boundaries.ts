#!/usr/bin/env bun

import path from "node:path"
import { run } from "../packages/script/src/check-module-boundaries.ts"

export * from "../packages/script/src/check-module-boundaries.ts"

if (import.meta.main) {
  const result = run({ root: path.resolve(import.meta.dir, ".."), args: process.argv.slice(2) })
  result.err.forEach((line) => console.error(line))
  result.out.forEach((line) => console.log(line))
  process.exit(result.code)
}
