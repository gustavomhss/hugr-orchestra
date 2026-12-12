import { appendFileSync } from "node:fs"

const args = process.argv.slice(2).join(" ")
appendFileSync(process.env.FIXTURE_LOG!, args + "\n")
if (args === "--version") console.log(process.env.FIXTURE_VERSION)
else if (args === "usage --json") {
  console.log(process.env.FIXTURE_USAGE)
  process.exitCode = Number(process.env.FIXTURE_EXIT)
} else process.exitCode = 97
