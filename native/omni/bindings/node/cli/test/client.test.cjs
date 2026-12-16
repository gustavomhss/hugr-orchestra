"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { mkdtemp, chmod, rm } = require("node:fs/promises");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { query } = require("../client.cjs");

async function endpoint(t, respond) {
  const directory = await mkdtemp(join(tmpdir(), "fabric-client-"));
  await chmod(directory, 0o700);
  const clients = new Set();
  const server = createServer((socket) => {
    clients.add(socket);
    socket.once("close", () => clients.delete(socket));
    socket.on("error", () => {}); // A bounded client intentionally resets oversized test peers.
    socket.once("data", (data) => respond(socket, data));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(join(directory, "service.sock"), resolve);
  });
  await chmod(join(directory, "service.sock"), 0o600);
  t.after(async () => {
    for (const client of clients) client.destroy();
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  return directory;
}

test("IPC client uses v2 and accepts a reply split across writes", async (t) => {
  const directory = await endpoint(t, (socket, data) => {
    assert.deepEqual(JSON.parse(data), { v: 2, op: "status" });
    socket.write('{"v":2,"ok":true,');
    socket.end('"result":{"healthy":true}}\n');
  });
  assert.deepEqual(await query(directory, { op: "status" }), { healthy: true });
});

test("IPC client surfaces refusal without converting it to an empty successful inventory", async (t) => {
  const directory = await endpoint(t, (socket) => socket.end(`${JSON.stringify({ v: 2, ok: false, error: { code: "SCAN_FAILED", message: "Inventory unavailable" } })}\n`));
  await assert.rejects(query(directory, { op: "list" }), { code: "SCAN_FAILED", message: "Inventory unavailable" });
});

test("IPC client rejects incompatible versions, malformed JSON, multiple replies, and truncated replies", async (t) => {
  for (const frame of ['{"v":1,"ok":true,"result":{}}\n', "not-json\n", '{"v":2,"ok":true,"result":{}}\n{}\n', '{"v":2']) {
    const directory = await endpoint(t, (socket) => socket.end(frame));
    await assert.rejects(query(directory, { op: "status" }), { code: "PROTOCOL" });
  }
});

test("IPC client bounds a silent connected peer with a total deadline", async (t) => {
  const directory = await endpoint(t, () => {});
  await assert.rejects(query(directory, { op: "status" }, 100), { code: "TIMEOUT" });
});

test("IPC client waits for EOF and rejects an additional reply written later", async (t) => {
  const directory = await endpoint(t, (socket) => {
    socket.write('{"v":2,"ok":true,"result":{}}\n');
    setImmediate(() => socket.end('{"v":2,"ok":true,"result":{}}\n'));
  });
  await assert.rejects(query(directory, { op: "status" }), { code: "PROTOCOL" });
});

test("IPC client rejects oversized replies and public socket permissions", async (t) => {
  const directory = await endpoint(t, (socket) => socket.end(Buffer.alloc(4 * 1024 * 1024 + 1, 65)));
  await assert.rejects(query(directory, { op: "list" }), { code: "PROTOCOL" });
  await chmod(join(directory, "service.sock"), 0o666);
  await assert.rejects(query(directory, { op: "list" }), { code: "INSECURE_PATH" });
});
