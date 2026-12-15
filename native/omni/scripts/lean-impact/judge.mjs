// K4 v3, mandatory alongside the unmodified 22 technical comparisons per cell.
import assert from "node:assert/strict";

export const flows = Object.freeze(["series", "parallel", "fresh-search-cli"]);
export const warm = 30;
export const count = 1000;
export const phases = Object.freeze(["control", "margin", "official"]);

export function* schedule() {
  for (let i = 0; i < warm + count; i++) {
    for (let j = 0; j < flows.length; j++) {
      yield { pair: i - warm, flow: flows[(i + j) % flows.length],
        order: i % 2 ? ["probe", "node"] : ["node", "probe"] };
    }
  }
}

function duration(ns) {
  // Leave exact integer headroom for injection, both products and the difference.
  assert(Number.isSafeInteger(ns) && ns > 0 && ns <= Math.floor(Number.MAX_SAFE_INTEGER / 32),
    "invalid elapsed nanoseconds");
  return ns;
}

export function compare(node, probe, phase) {
  assert(phases.includes(phase));
  assert.equal(node.length, count);
  assert.equal(probe.length, count);
  const ordered = (values) => Array.from(values, duration).sort((a, b) => a - b);
  const base = ordered(node), measured = ordered(probe);
  return [500, 950].map((rank) => {
    const nodeNs = base[rank - 1], probeNs = measured[rank - 1];
    const marginTenthsNs = 11 * nodeNs - 10 * probeNs;
    return { rank, nodeNs, probeNs, marginTenthsNs, pass: phase === "margin" ? marginTenthsNs > 0 : marginTenthsNs >= 0 };
  });
}

export function judgeLean(rows, phase) {
  assert(phases.includes(phase));
  assert.equal(rows.length, flows.length * (warm + count));
  const values = new Map(flows.map((flow) => [flow, { node: [], probe: [] }]));
  let index = 0;
  for (const step of schedule()) {
    const row = rows[index++];
    const { node, probe, ...rest } = row;
    assert.deepEqual(rest, { ...step, phase, backend: phase === "control" ? "node" : "omni", matched: true },
      "incomplete, divergent or out-of-order pair " + index);
    for (const [key, ns] of Object.entries({ node, probe })) {
      duration(ns);
      if (step.pair >= 0) values.get(step.flow)[key].push(ns);
    }
  }
  const results = {};
  for (const [flow, { node, probe }] of values) {
    const metrics = compare(node, probe, phase);
    const ok = metrics.every((m) => m.pass);
    if (phase !== "control") {
      results[flow] = { metrics, pass: ok };
      continue;
    }
    // Shift a copy of the reference, never the observed A/A probe or the candidate.
    const delayNs = Math.ceil(metrics[1].nodeNs / 5);
    const negative = compare(node, node.map((ns) => ns + delayNs), "control");
    const detected = negative.every((m) => !m.pass && m.probeNs - m.nodeNs === delayNs);
    results[flow] = { metrics, baselinePass: ok, delayNs, negative, detected, pass: ok && detected };
  }
  return { phase, results, pass: flows.every((flow) => results[flow].pass) };
}
