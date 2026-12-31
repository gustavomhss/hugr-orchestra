import { expect, test } from "bun:test"
import { deriveGenesisIntents, reconcileGenesis } from "./scoped-genesis"
import type { GenesisIntent } from "./scoped-genesis"

const old = "100644:" + "a".repeat(40)
const next = "100644:" + "b".repeat(40)
const executable = "100755:" + "d".repeat(40)
const path = "src/engine.ts"
const sibling = "src/other.ts"
const row = (sources: Record<string, string>, note = "owner rationale", documents = ["S4:current"]) =>
  ({ decision: "updated", documents, sources, note })
const single = row({ [path]: next }, "retain literal ✓ and \"quote\" on second line\nfinish")
const history = row({ [sibling]: executable, [path]: old }, "previous signed rationale")
const peer = row({ "docs/peer.md": old }, "unrelated peer")
const render = (...rows: unknown[]) => JSON.stringify(rows, null, 2) + "\n"
const base = render(history, peer)
const candidate = render(row({ [sibling]: executable }, history.note), peer, single)
const [intent] = deriveGenesisIntents(base, candidate)
if (!intent) throw new Error("missing fixture intent")

test("pins full predecessor plus explicit new decision, documents, rationale and stamp", () => {
  const intents = deriveGenesisIntents(base, candidate)
  expect(intents).toHaveLength(1)
  expect(intents[0]).toEqual({ path, oldStamp: old, newStamp: next, predecessorSha256: expect.stringMatching(/^[a-f0-9]{64}$/), row: single })
  expect(reconcileGenesis(base, intents)).toBe(candidate)
  expect(Object.isFrozen(intents)).toBe(true)
  expect(Object.isFrozen(intents[0]!.row.documents)).toBe(true)
  expect(deriveGenesisIntents(base, base)).toEqual([])
})

test("peer changes and even an escaped key/terse formatting remain unchanged bytes", () => {
  const peerRaw = JSON.stringify(row({ "docs/new.md": next }, "this peer adds a note", ["S3:one", "S3:two"]))
    .replace('"docs/new.md"', '"docs/\\u006eew.md"')
  const live = base.replace(JSON.stringify(peer, null, 2).replace(/\n/g, "\n  "), peerRaw).replace(/\n\]\n$/, "\t\r\n ]\n")
  const expected = candidate.replace(JSON.stringify(peer, null, 2).replace(/\n/g, "\n  "), peerRaw).replace(/\n\]\n$/, "\t\r\n ]\n")
  expect(live).toContain(peerRaw)
  expect(reconcileGenesis(live, [intent])).toBe(expected)
  expect(reconcileGenesis(live, [])).toBe(live)
})

test("reject changed predecessor rationale despite same stamp, documents, decision or sibling stamp", () => {
  const attempts = [
    base.replace(history.note, "countermanded"),
    base.replace("S4:current", "S4:wrong"),
    base.replace('"updated"', '"retained"'),
    base.replace(executable, next),
    base.replace('"src/engine.ts"', '"src/renamed.ts"'),
    base.replace(old, next),
  ]
  for (const live of attempts) expect(() => reconcileGenesis(live, [intent])).toThrow("predecessor changed")
})

test("changing the order of sources or their whitespace does not alter semantic predecessor identity", () => {
  const reversed = render(row({ [path]: old, [sibling]: executable }, history.note), peer)
  expect(reconcileGenesis(reversed, [intent])).toBe(candidate)
  const compact = base.replace('"S4:current"\n    ]', '"S4:current" ]')
  expect(reconcileGenesis(compact, [intent])).toBe(candidate.replace('"S4:current"\n    ]', '"S4:current" ]'))
})

test("authenticated intent is not inferred from an arbitrary or cosmetically rewritten candidate", () => {
  const tries = [
    candidate.replace(peer.note, "peer rewrite"),
    candidate.replace('"docs/peer.md"', '"docs/renamed.md"'),
    candidate.replace(history.note, "edited historical note"),
    candidate.replace('[\n', '[ \n'),
    candidate.replace('"src/other.ts": ', '"src/other.ts" : '),
    render(history, single),
    render(history, peer, row({ "new-file.ts": old })),
    render(row({ [sibling]: executable }, history.note), peer, row({ [path]: old })),
  ]
  for (const changed of tries) expect(() => deriveGenesisIntents(base, changed)).toThrow()
})

test("duplicate JSON names (including escaped aliases) and duplicate source paths across rows refuse", () => {
  const duplicateNote = base.replace('"note":', '"n\\u006fte":"decoy","note":')
  const duplicateSource = base.replace('"src/engine.ts":', '"src/\\u0065ngine.ts":"deleted","src/engine.ts":')
  const duplicateDecision = base.replace('"decision":', '"decision":"retained","decision":')
  for (const raw of [duplicateNote, duplicateSource, duplicateDecision]) {
    expect(() => deriveGenesisIntents(raw, raw)).toThrow("duplicate JSON key")
  }
  expect(() => reconcileGenesis(render(history, peer, single), [intent])).toThrow("duplicate source")
  expect(() => reconcileGenesis(base, [intent, intent])).toThrow("duplicate intent")
})

test("unsupported schema, bad JSON, untracked paths, invalid stamps and memo-only changes refuse", () => {
  for (const malformed of [
    base + "true", base.slice(0, -4), base.replace('"note":', '"extra": "x", "note":'),
    base.replace('"updated"', '"unsupported"'), base.replace(history.note, "  "),
    base.replace('      "S4:current"', '      "S4:current", "S4:current"'),
    base.replace(executable, "120000:" + "f".repeat(40)), base.replace(old, "not-a-stamp"),
    base.replace(path, "src/../changed.ts"), base.replace(path, "/etc/other"), base.replace(path, "a\\\\b"),
    '[[[[[[[[[[[]]]]]]]]]]]', JSON.stringify(Array.from({length: 65_537}, () => [])),
  ]) expect(() => reconcileGenesis(malformed, [])).toThrow()
  expect(() => reconcileGenesis(candidate, [intent])).toThrow("predecessor changed")
  expect(() => deriveGenesisIntents(base, base.replace(history.note, "merely rewritten"))).toThrow()
})

test("multiple intents with first / consecutive middle / last deletions preserve remaining history", () => {
  const src = { a: old, b: old, c: old, d: old, e: old, f: old, g: old }
  const from = render(row(src))
  const additions = ["a", "c", "d", "g"].map(p => row({ [p]: next }, "new " + p))
  const to = render(row({ b: old, e: old, f: old }), ...additions)
  const intents = deriveGenesisIntents(from, to)
  expect(intents).toHaveLength(4)
  expect(reconcileGenesis(from, intents)).toBe(to)
  expect(new Set(intents.map(i => i.predecessorSha256)).size).toBe(1)
})

test("never delete a predecessor row, accept a widened disposition or read an unsupported intent shape", () => {
  expect(() => deriveGenesisIntents(render(row({ [path]: old })), render(row({ [path]: old }), single))).toThrow()
  expect(() => deriveGenesisIntents(base, render(row({ [sibling]: executable }), peer, row({ [path]: next, z: next })))).toThrow()
  const changes = [
    { ...intent, invalid: true }, { ...intent, predecessorSha256: "not a digest" },
    { ...intent, newStamp: old }, { ...intent, newStamp: executable },
    { ...intent, row: row({ [path]: next, x: old }) },
  ]
  for (const change of changes) expect(() => reconcileGenesis(base, [change as GenesisIntent])).toThrow()
})

test("new rationale, direct documents and decision are explicit payload, never inferred by reconcile", () => {
  const retained = candidate.replace(single.note.split("✓")[0] + "✓", "documented new ✓")
    .replace('      "S4:current"\n    ],\n    "sources": {\n      "src/engine.ts"', '      "S4:other"\n    ],\n    "sources": {\n      "src/engine.ts"')
  const offset = retained.lastIndexOf('"updated"')
  const edited = retained.slice(0, offset) + retained.slice(offset).replace('"updated"', '"retained"')
  const changed = deriveGenesisIntents(base, edited)
  expect(changed[0]!.row.note).toStartWith("documented new ✓")
  expect(changed[0]!.row.documents).toEqual(["S4:other"])
  expect(changed[0]!.row.decision).toBe("retained")
  expect(reconcileGenesis(base, [intent])).not.toBe(edited)
  expect(reconcileGenesis(base, changed)).toBe(edited)
})
