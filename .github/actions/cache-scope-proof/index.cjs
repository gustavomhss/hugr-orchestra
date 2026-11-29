const assert = require("node:assert/strict")
const { createHash } = require("node:crypto")

async function main() {
  assert.equal(process.env.ACTIONS_CACHE_MODE, "read", "Runner did not issue read-only cache mode")
  assert.ok(process.env.ACTIONS_RUNTIME_TOKEN, "Runtime token is missing")
  assert.ok(process.env.ACTIONS_RESULTS_URL, "Cache service v2 URL is missing")
  const key = `cache-scope-proof-${process.env.GITHUB_RUN_ID}-denied`
  const response = await fetch(new URL("twirp/github.actions.results.api.v1.CacheService/CreateCacheEntry", process.env.ACTIONS_RESULTS_URL), {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.ACTIONS_RUNTIME_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ key, version: createHash("sha256").update("orchestra-cache-scope-proof-v1").digest("hex") }),
  })
  const payload = await response.json()
  const denied = typeof payload.message === "string" && payload.message.startsWith("cache write denied:")
  assert.ok(denied, `Expected explicit cache policy denial; service status ${response.status}`)
  assert.notEqual(payload.ok, true, "Read-only token reserved a writable cache")
  console.log(`cache scope proof: read-only runtime token; direct API reservation denied; status ${response.status}`)
}
main().catch((error) => { console.error(error.message); process.exitCode = 1 })
