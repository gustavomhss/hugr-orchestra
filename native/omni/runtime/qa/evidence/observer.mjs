// The lab retains the signing key outside the fault domain. Never send it to the candidate.
import { closeSync, fsyncSync, openSync, writeFileSync } from "node:fs";
import { sign, verify } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

export const cuts = Object.freeze({
  D01: "prepared", D02: "activating", D03: "committing", D04: "before-dispatch",
  D05: "after-effect", D06: "after-result", D07: "wal-reuse", D08: "second-recovery",
});

export function identity(event) {
  return JSON.stringify([event.source, event.instance, event.sequence]);
}

export function observe(path, plan, signingKey) {
  const fd = openSync(path, "wx", 0o600);
  const seen = new Map();
  const deliveries = [];
  let closed = false;

  function append(record) {
    if (closed) throw new Error("closed observation");
    try {
      writeFileSync(fd, JSON.stringify(record) + "\n");
      fsyncSync(fd);
    } catch (error) {
      closed = true;
      closeSync(fd);
      throw error;
    }
  }
  plan = structuredClone(plan);
  append({ plan });
  return {
    record(fact) {
      const event = structuredClone(fact);
      const id = identity(event);
      const first = seen.get(id);
      const position = first?.position ?? deliveries.length + 1;
      const receipt = { position, event };
      append(receipt);
      deliveries.push(receipt);
      if (first && !isDeepStrictEqual(first.event, event)) throw new Error("conflicting retransmission");
      seen.set(id, receipt);
      return position;
    },
    seal(coverage) {
      try {
        const bundle = { version: 1, plan, deliveries, coverage: structuredClone(coverage) };
        const payload = Buffer.from(JSON.stringify(bundle));
        const signature = sign(null, payload, signingKey).toString("base64");
        append({ version: 1, coverage, signature });
        return { bundle, signature };
      } finally {
        if (!closed) closeSync(fd);
        closed = true;
      }
    },
  };
}

export function authentic(expected, record, publicKey) {
  try {
    const { bundle, signature } = record;
    return bundle.version === 1 && isDeepStrictEqual(expected, bundle.plan) &&
      verify(null, Buffer.from(JSON.stringify(bundle)), publicKey, Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
}
