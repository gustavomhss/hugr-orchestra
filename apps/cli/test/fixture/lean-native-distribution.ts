import { join } from "node:path"
import { prepareNpmDistribution } from "../../script/distribution-npm"
import { prepareDistribution, verifyDistribution } from "../../script/distribution-payload"
import { requireDistributionHost } from "./distribution-host"

await main(Bun.argv.slice(2))

async function main([command, location, target, version, scratch, ...extra]: string[]) {
  if (!location || !target || !version || extra.length) throw new Error("Missing or unexpected distribution proof arguments")
  requireDistributionHost()

  if (command === "prepare" && scratch) {
    const payload = join(scratch, "payload")
    await prepareDistribution({ dist: location, out: payload, target, version })
    await prepareNpmDistribution({ payloads: [payload], out: join(scratch, "npm") })
    return
  }

  if (command === "verify" && scratch === undefined) {
    await verifyDistribution(location, { target, version })
    return
  }

  throw new Error("Expected prepare <dist> <target> <version> <scratch> or verify <installed> <target> <version>")
}
