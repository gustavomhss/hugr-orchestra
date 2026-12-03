import path from "node:path"
import { prepareNpmDistribution } from "../../script/distribution-npm"
import { prepareDistribution, verifyDistribution } from "../../script/distribution-payload"
import { requireDistributionHost } from "./distribution-host"

// The app's end-to-end Lean proof invokes the CLI's packaging code through this test fixture.
if (!process.env.CI && !process.env.GITHUB_RUN_ID) throw new Error("Package builds require CI")
const [operation, directory, target, version] = process.argv.slice(2)
if (!directory || !target || !version) throw new Error("Lean distribution proof needs a directory, target and version")

switch (operation) {
  case "prepare": {
    requireDistributionHost()
    const payload = path.join(directory, "payload")
    await prepareDistribution({ dist: path.join(import.meta.dir, "../../dist"), out: payload, target, version })
    await prepareNpmDistribution({ payloads: [payload], out: path.join(directory, "npm") })
    break
  }
  case "verify":
    await verifyDistribution(directory, { version, target })
    break
  default:
    throw new Error("Unknown Lean distribution proof operation")
}
