const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const native = require("../index.js");
native.configure({ addon: process.argv[2] });

(async () => {
  assert.equal(typeof native.quarantineProtectedDisposeBatch, "function");
  assert.equal(native.quarantineProtectedDisposeBatchAvailable(), true);
  const root = fs.mkdtempSync("/var/lib/fabric-node-dispose-");
  try {
    for (const dir of ["worktrees", "worktrees/one", "worktrees/one/.turbo", "quarantine"]) {
      fs.mkdirSync(path.join(root, dir), { mode: 0o700 });
    }
    fs.mkdirSync(path.join(root, "worktrees/one/.orchestra-artifacts"), { mode: 0o700 });
    assert.equal(native.protectedBlobAvailable(), true);
    const pin = await native.protectedBlobIdentity(root, "one");
    const data = Buffer.from("hello");
    const hash = crypto.createHash("sha256").update(data).digest("hex");
    assert.equal(await native.protectedBlobPublish(root, "one", pin, hash, data), "stored");
    assert.equal(await native.protectedBlobPublish(root, "one", pin, hash, data), "existing");
    assert.deepEqual(await native.protectedBlobRead(root, "one", pin, hash, 5), data);
    await assert.rejects(native.protectedBlobPublish(root, "one", pin, hash, Buffer.from("other")));
    await assert.rejects(native.protectedBlobRead(root, "one", pin, hash, 4));
    await assert.rejects(native.protectedBlobRead(root, "one", "0:0", hash, 5));
    await assert.rejects(native.protectedBlobRead(root, "one", pin, hash, 16 * 1024 * 1024 + 1));
    const backing = Buffer.from("xworldy");
    const view = backing.subarray(1, 6);
    const worldHash = crypto.createHash("sha256").update(view).digest("hex");
    const pending = native.protectedBlobPublish(root, "one", pin, worldHash, view);
    view.fill(0);
    assert.equal(await pending, "stored");
    assert.equal((await native.protectedBlobRead(root, "one", pin, worldHash, 5)).toString(), "world");
    const fakeHash = "a".repeat(64);
    fs.writeFileSync(path.join(root, "worktrees/one/.orchestra-artifacts", fakeHash), "wrong", { mode: 0o400 });
    await assert.rejects(native.protectedBlobRead(root, "one", pin, fakeHash, 5));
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
