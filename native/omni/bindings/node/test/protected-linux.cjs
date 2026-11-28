const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const native = require("../index.js");
native.configure({ addon: process.argv[2] });

(async () => {
  assert.equal(typeof native.quarantineProtectedDisposeBatch, "function");
  assert.equal(native.quarantineProtectedDisposeBatchAvailable(), true);
  const root = fs.mkdtempSync("/var/lib/omni-node-dispose-");
  try {
    for (const dir of ["worktrees", "worktrees/one", "worktrees/one/.turbo", "quarantine"]) {
      fs.mkdirSync(path.join(root, dir), { mode: 0o700 });
    }
    const source = path.join(root, "worktrees/one/.turbo");
    const destination = path.join(root, "quarantine", "q-" + "d".repeat(64));
    fs.writeFileSync(path.join(source, "retained"), "content");
    const identity = await native.quarantineProtectedInspect(root, source);
    assert.equal(await native.quarantineProtectedRename(root, source, destination, identity), "accepted");
    assert.equal(await native.quarantineProtectedDisposeBatch(root, [{ path: destination, identity: "0:0" }]), "refused");
    assert.equal(fs.readFileSync(path.join(destination, "retained"), "utf8"), "content");
    assert.equal(await native.quarantineProtectedDisposeBatch(root, [{ path: destination, identity }]), "accepted");
    assert.equal(await native.quarantineProtectedInspect(root, destination), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
