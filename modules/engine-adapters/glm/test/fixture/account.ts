import { appendFileSync } from "node:fs"

const args = process.argv.slice(2).join(" ")
appendFileSync(process.env.FIXTURE_LOG!, args + "\n")
if (args !== "doctor --json") process.exit(97)
console.log(process.env.FIXTURE_OUTPUT)
process.exitCode = Number(process.env.FIXTURE_EXIT)
