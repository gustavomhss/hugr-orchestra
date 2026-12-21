import { appendFileSync } from "node:fs"

const args = process.argv.slice(2).join(" ")
appendFileSync(process.env.FIXTURE_LOG!, args + "\n")
if (args === "--version") console.log(process.env.FIXTURE_VERSION)
else process.exitCode = 97

