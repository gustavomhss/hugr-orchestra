import { admitDistributionDeno, installDistributionDeno, requireDistributionDenoVersion } from "../packages/script/src/distribution-deno.ts"

export * from "../packages/script/src/distribution-deno.ts"

if (import.meta.main) await (process.argv[2] === "--admit" ? admitDistributionDeno()
  : process.argv[2] === "--verify-version" ? Bun.file(process.argv[3]).text().then(requireDistributionDenoVersion)
  : installDistributionDeno())
