// The host provisions a private channel before this script starts. Public
// identifiers bind the conversation to its request and grant no authority.
import { Buffer } from "node:buffer";

const version = Buffer.from("HuGR-Fabric/2");
const outcomes = ["unknown", "success", "failure", "cancelled", "timeout", "output_limit"];

function hello({ origin, key, connection }, fail) {
  const fields = [version];
  for (const name of [origin, key]) {
    if (typeof name !== "string" || !name.isWellFormed()) fail("Invalid association");
    const bytes = Buffer.from(name);
    if (bytes.length === 0 || bytes.length > 65535) fail("Invalid association");
    const size = Buffer.alloc(2);
    size.writeUInt16BE(bytes.length);
    fields.push(size, bytes);
  }
  if (typeof connection !== "bigint" || connection <= 0n || connection > 0xffffffffffffffffn) {
    fail("Invalid connection");
  }
  const tail = Buffer.alloc(9);
  tail.writeBigUInt64BE(connection);
  const payload = Buffer.concat([...fields, tail]);
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(payload.length);
  return Buffer.concat([prefix, payload]);
}

export async function associate(target, input, output, FabricError) {
  const fail = message => { throw new FabricError("INCOMPATIBLE", message); };
  const request = hello(target, fail);
  if (input.isTTY || output.isTTY || input.readableEncoding || input.readableFlowing === true) {
    throw new FabricError("BINDING_REQUIRED", "Expected dedicated private byte streams");
  }
  let busy = false;
  let closed = false;
  const chunks = input[Symbol.asyncIterator]();
  let pending = Buffer.alloc(0);
  const abort = () => {
    if (!closed) {
      closed = true;
      input.destroy();
    }
  };
  output.once("error", abort);
  const write = bytes => new Promise((resolve, reject) => {
    output.write(bytes, error => error ? reject(error) : resolve());
  });

  async function read(count) {
    const result = Buffer.alloc(count);
    for (let offset = 0; offset < count;) {
      if (pending.length === 0) {
        const { value, done } = await chunks.next();
        if (done || !Buffer.isBuffer(value)) fail("Incomplete Fabric response");
        pending = value;
      }
      const copied = pending.copy(result, offset);
      offset += copied;
      pending = pending.subarray(copied);
    }
    return result;
  }

  async function exchange(operation) {
    if (closed) throw new FabricError("CLOSED", "The Fabric connection ended");
    if (busy) throw new FabricError("BUSY", "A Fabric request is still pending");
    busy = true;
    try {
      if (operation === undefined) {
        await write(request);
        if (!(await read(request.length)).equals(request)) fail("Mismatched Fabric association");
        return;
      }
      await write(Buffer.from([operation]));
      if (operation === 0) {
        closed = true;
        output.off("error", abort);
        await chunks.return();
        return;
      }
      const status = (await read(1))[0];
      if (operation === 2) {
        if (status > 1) fail("Invalid stop receipt");
        return status === 1;
      }
      if (status === 0) return null;
      if (status > 3) fail("Unknown receipt status");
      const data = await read(22);
      const flags = data[16];
      if (flags >= 32 || (flags & 3) === 1) fail("Invalid start evidence");
      const result = data[21];
      const outcome = outcomes[result & 7];
      const live = Boolean(result & 8);
      const started = flags & 2 ? Boolean(flags & 1) : null;
      const cancelled = Boolean(flags & 4);
      const timedOut = Boolean(flags & 8);
      if (result >= 16 || outcome === undefined || (live && (!started || status !== 1))
        || cancelled !== (outcome === "cancelled") || timedOut !== (outcome === "timeout")) {
        fail("Invalid Fabric outcome");
      }
      return {
        outcome, live, started, cancelled, timedOut,
        status: ["", "outstanding", "prevented", "cleaned"][status],
        obligation: data.readBigUInt64BE(0), owner: data.readBigUInt64BE(8),
        exitCode: flags & 16 ? data.readUInt32BE(17) : null,
      };
    } catch (cause) {
      abort();
      if (cause instanceof FabricError) throw cause;
      throw new FabricError("UNAVAILABLE", "The Fabric channel ended before confirmation", undefined, cause);
    } finally {
      busy = false;
    }
  }

  const timeout = setTimeout(abort, 10_000);
  try {
    await exchange();
  } finally {
    clearTimeout(timeout);
  }
  return Object.freeze({
    status: () => exchange(1),
    stop: () => exchange(2),
    close: () => closed ? Promise.resolve() : exchange(0),
  });
}
