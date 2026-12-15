"use strict";
const { lstat } = require("node:fs/promises");
const { createConnection } = require("node:net");
const { join } = require("node:path");

const MAX_REPLY = 4 * 1024 * 1024;

async function query(stateDir, request, timeoutMs = 3000) {
  const path = join(stateDir, "service.sock");
  await privatePath(stateDir, false);
  await privatePath(path, true);
  const payload = `${JSON.stringify({ v: 2, ...request })}\n`;
  if (Buffer.byteLength(payload) > 8192) throw failure("INVALID_ARGUMENT", "Fabric service request exceeds 8 KiB.");
  return new Promise((resolve, reject) => {
    const socket = createConnection(path);
    let done = false;
    let bytes = 0;
    const chunks = [];
    const finish = (error, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve(value);
    };
    const timer = setTimeout(() => finish(failure("TIMEOUT", "Fabric service did not answer before its deadline. Run hugr-fabric doctor.")), timeoutMs);
    socket.once("connect", () => socket.write(payload));
    socket.once("error", (error) => finish(failure(error.code ?? "IO", `Cannot contact Fabric service: ${error.message}. Run hugr-fabric install or hugr-fabric doctor.`)));
    socket.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_REPLY) return finish(failure("PROTOCOL", "Fabric service reply exceeded 4 MiB."));
      chunks.push(chunk);
    });
    socket.once("end", () => {
      const frame = Buffer.concat(chunks);
      const newline = frame.indexOf(10);
      if (newline < 0) return finish(failure("PROTOCOL", "Fabric service closed the connection without a complete reply. Run hugr-fabric doctor."));
      if (newline !== frame.length - 1) return finish(failure("PROTOCOL", "Fabric service returned more than one frame."));
      let reply;
      try {
        reply = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(frame.subarray(0, newline)));
      } catch {
        return finish(failure("PROTOCOL", "Fabric service returned invalid JSON."));
      }
      if (!reply || reply.v !== 2 || typeof reply.ok !== "boolean") return finish(failure("PROTOCOL", "Fabric service version is incompatible. Reinstall its matching package."));
      if (!reply.ok) {
        if (typeof reply.error?.code !== "string" || typeof reply.error?.message !== "string") return finish(failure("PROTOCOL", "Fabric service returned an invalid error."));
        const error = failure(reply.error.code, reply.error.message);
        if (reply.error.status && typeof reply.error.status === "object") error.status = reply.error.status;
        return finish(error);
      }
      if (reply.result === null || typeof reply.result !== "object") return finish(failure("PROTOCOL", "Fabric service returned an invalid result."));
      finish(undefined, reply.result);
    });
    socket.once("close", () => finish(failure("PROTOCOL", "Fabric service closed before completing the reply.")));
  });
}

async function privatePath(path, socket) {
  let info;
  try {
    info = await lstat(path);
  } catch (error) {
    throw failure(error.code ?? "IO", `Fabric service is unavailable at ${path}. Run hugr-fabric install, or use the same --state-dir as the daemon.`);
  }
  if ((socket ? !info.isSocket() : !info.isDirectory()) || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0) {
    throw failure("INSECURE_PATH", `Fabric requires a private ${socket ? "socket" : "directory"} owned by this user: ${path}. Choose a private --state-dir.`);
  }
}

function failure(code, message) {
  return Object.assign(new Error(message), { code });
}

module.exports = { query, privatePath };
