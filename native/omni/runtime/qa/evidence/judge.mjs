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
      !["client", "controller", "effect", "observer"].every(s => plan.sources.includes(s)) ||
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
  // Delivery order can differ from execution order. Only explicit edges establish causality.
  const pending = new Map();
  const dependents = new Map();
  const ready = [];
  for (const event of events) {
    const parents = event.parents ?? [];
    if (!Array.isArray(parents)) return missing("invalid parents");
    pending.set(identity(event), parents.length);
    if (!parents.length) ready.push(identity(event));
    for (const parent of parents) {
      if (!dependents.has(parent)) dependents.set(parent, []);
      dependents.get(parent).push(identity(event));
    }
  }
  for (const id of ready) {
    for (const child of dependents.get(id) ?? []) {
      pending.set(child, pending.get(child) - 1);
      if (pending.get(child) === 0) ready.push(child);
    }
  }
  if (ready.length !== events.length) return missing("missing or cyclic cause");
  const current = events.filter(e => e.request === plan.request);
  if (current.filter(e => e.source === "client" && e.kind === "submit").length !== 1) {
    return missing("submission identity");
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
  const faults = current.filter(e => e.source === "controller" && e.kind === "fault" &&
    e.fault === plan.fault && e.window === cuts[plan.cut] && e.confirmed === true);
  if (faults.length !== 1) return missing("cut");
  const [fault] = faults;
  const prior = (kind, source = "controller") => (fault.parents ?? []).map(id => all.get(id).event)
    .find(e => e.source === source && e.kind === kind && e.request === plan.request);
  const result = current.find(e => e.source === "client" && e.kind === "result");
  const promised = current.some(e => e.source === "client" && e.kind === "commit") || result || markers.length;
  const returned = current.find(e => e.source === "client" && e.kind === "recovered" &&
    e.parents?.includes(identity(fault)) && e.authorized === true && e.complete === true && e.retained === true);
  if (!returned || !["present", "absent", "not-started"].includes(returned.state)) return missing("recovery");
  if (promised && returned.state === "absent") return failed("lost commitment", returned);
  if (markers.length && returned.state === "not-started") return failed("effect contradicted", returned);
  if (result && !equal(returned.outcome, result.outcome)) return failed("lost result", returned);
  if (returned.atomic === false) return failed("partial reservation", returned);
  if (returned.atomic !== true) return missing("atomic recovery");
  if (["D01", "D02", "D03", "D04"].includes(plan.cut) && markers.length) {
    return failed("premature effect", markers[0]);
  }
  switch (plan.cut) {
    case "D01":
    case "D02":
      if (!prior(cuts[plan.cut]) || returned.binding !== plan.installation ||
          !["prepared", "active"].includes(returned.reference)) return missing("activation");
      break;
    case "D03":
      if (!prior("committing")) return missing("admission");
      break;
    case "D04":
      if (!prior("commit", "client")) return missing("commit");
      break;
    case "D05":
      if (!prior("invocation", "effect") || fault.recordingSuspended !== true) return missing("effect window");
      break;
    case "D06":
      if (!prior("result", "client") || !result.execution || !Object.hasOwn(result, "outcome")) return missing("result");
      if (returned.execution !== result.execution) return failed("changed execution", returned);
      break;
    case "D07":
      if (!prior("commit", "client") || !["wal-created", "checkpoint", "wal-reuse"].every(k => prior(k))) {
        return missing("journal lifecycle");
      }
      break;
    case "D08": {
      const retired = current.filter(e => e.source === "observer" && e.kind === "retired");
      if (retired.length !== 1 || !prior("retired", "observer") || !prior("commit", "client") ||
          !prior("first-recovery") || !prior("replacement") || !plan.scope) return missing("retirement");
      if (!current.some(e => e.kind === "held" && e.source === "observer" &&
          e.parents?.includes(identity(returned)) && e.simultaneous === true && e.scope === plan.scope &&
          e.requests.includes(plan.request) && e.requests.every(k => typeof k === "string" && k) &&
          new Set(e.requests).size === plan.slots)) return missing("balance");
      break;
    }
    default: return missing("cut");
  }
  return { verdict: "proven", cut: plan.cut, attempt: plan.attempt };
}
