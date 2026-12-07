import assert from "node:assert/strict"
import base from "../../electron-builder.config"

assert.equal(process.env.ORCHESTRA_CHANNEL, "beta")
assert.equal(base.appId, "ai.hugr.orchestra.beta")
assert.equal(base.publish, null)

// electron-builder 26.15.2 supplies --no-sandbox as the legacy AppImage desktop default.
// Keep all production hooks and fuses; request no injected executable arguments for this candidate.
export default { ...base, publish: null, appImage: { ...base.appImage, executableArgs: [] } }
