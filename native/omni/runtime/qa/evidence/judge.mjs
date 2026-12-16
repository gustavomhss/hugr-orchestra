// Independent of the runtime journal, ledger and recovery code. One allowed C4 submission.
import { isDeepStrictEqual as equal } from "node:util";
import { authentic, cuts, identity } from "./observer.mjs";

const missing = reason => ({ verdict: "unproven", reason });
const failed = (reason, fact) => ({ verdict: "failed", reason, evidence: identity(fact) });

export function judge(plan, record, publicKey) {
  if (!authentic(plan, record, publicKey)) return missing("identity or signature");
  try {
    return assess(plan, record.bundle);
  } catch {
    return missing("malformed evidence");
  }
}

function assess(plan, { deliveries, coverage }) {
  if (!Object.hasOwn(cuts, plan.cut) || !plan.attempt || !plan.artifact || !plan.installation ||
      !plan.fault || !plan.request || !plan.run || !plan.target || !plan.sources.length ||
      !Number.isSafeInteger(plan.slots) || plan.slots < 1 ||
      coverage.installation !== plan.installation || coverage.artifact !== plan.artifact) {
    return missing("candidate or installation");
  }
  const all = new Map();
  const gaps = new Set();
  for (const [i, receipt] of deliveries.entries()) {
    const e = receipt.event;
    if (e.attempt !== plan.attempt || !plan.sources.includes(e.source) ||
        !e.instance || !Number.isSafeInteger(e.sequence) || e.sequence <= 0) return missing("foreign event");
    const id = identity(e);
    if (all.has(id)) {
      if (!equal(all.get(id), receipt)) return missing("conflicting retransmission");
      continue;
    }
    if (receipt.position !== i + 1) return missing("receipt mismatch");
    all.set(id, receipt);
  }

  const events = [...all.values()].map(r => r.event);
  for (const source of plan.sources) {
    const observed = events.filter(e => e.source === source);
    const ranges = coverage.ranges.filter(r => r.source === source);
    if (!ranges.length || !observed.length) gaps.add(source);
    for (const instance of new Set([...ranges, ...observed].map(e => e.instance))) {
      const found = observed.filter(e => e.instance === instance).map(e => e.sequence);
      const declared = ranges.filter(r => r.instance === instance);
      if (declared.length !== 1 || !found.length || found.length !== declared[0].last ||
          found.some(n => n > found.length)) gaps.add(source);
    }
  }
  const prior = (e, kind) => (e.parents ?? []).some(id => all.get(id)?.event.kind === kind);
  for (const event of events) {
    if (event.parents?.some(id => !all.has(id))) gaps.add("causal parent");
  }
  const markers = events.filter(e => e.source === "effect" && e.kind === "invocation" && e.request === plan.request);
  const distinct = new Set();
  for (const e of markers) {
    if (!e.invocation) return missing("invocation identity");
    distinct.add(e.invocation);
    if (distinct.size > 1) return failed("duplicate execution", e);
  }
  for (const e of events.filter(e => e.source === "observer" && e.kind === "held")) {
    if (e.simultaneous === true && e.scope === plan.scope && plan.scope &&
        e.requests.every(k => typeof k === "string" && k) &&
        new Set(e.requests).size > plan.slots) return failed("excess credit", e);
  }
  if (gaps.size || coverage.complete !== true || coverage.timeout !== false) return missing("incomplete observation");
  const fault = events.find(e => e.source === "controller" && e.kind === "fault" &&
    e.fault === plan.fault && e.window === cuts[plan.cut] && e.confirmed === true);
  if (!fault) return missing("cut");
  const current = events.filter(e => e.request === plan.request);
  const result = current.find(e => e.source === "client" && e.kind === "result");
  const promised = current.some(e => e.source === "client" && e.kind === "commit") || result || markers.length;
  const returned = current.find(e => e.source === "client" && e.kind === "recovered" &&
    e.parents?.includes(identity(fault)) && e.authorized && e.complete && e.retained);
  if (!returned || !["present", "absent", "not-started"].includes(returned.state)) return missing("recovery");
  if (promised && returned.state === "absent") return failed("lost commitment", returned);
  if (markers.length && returned.state === "not-started") return failed("effect contradicted", returned);
  if (result && !equal(returned.outcome, result.outcome)) return failed("lost result", returned);
  if (returned.atomic === false) return failed("partial reservation", returned);
  if (returned.atomic !== true) return missing("atomic recovery");
  const requires = {
    D01: ["prepared"], D02: ["activating"], D03: ["committing"], D04: ["commit"],
    D05: ["invocation"], D06: ["result"], D07: ["wal-created", "checkpoint", "wal-reuse"],
    D08: ["retired", "replacement", "first-recovery"],
  };
  if (!requires[plan.cut].every(kind => prior(fault, kind))) return missing("cut prerequisites");
  if (plan.cut === "D05" && !markers.length) return missing("missing effect");
  if (plan.cut === "D06" && !result) return missing("missing result");
  if (plan.cut === "D08" && !events.some(e => e.kind === "held" && e.source === "observer" &&
      e.simultaneous && e.scope === plan.scope && new Set(e.requests).size === plan.slots)) return missing("balance");
  return { verdict: "proven", cut: plan.cut, attempt: plan.attempt };
}
