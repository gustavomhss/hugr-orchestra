import { expect, test } from "bun:test"
import { Flag, rivetDecisionContext } from "../src/flag/flag"

const values = [undefined, "", "off", "shadow", "facts", "invalid", "0", "1", "true", "FACTS", " facts", "shadow "] as const
const keys = ["ORCHESTRA_RIVET_DECISION_CONTEXT", "ORCHESTRA_FRONTIER", "ORCHESTRA_EXPERIMENTAL"] as const
const set = (key: typeof keys[number], value: string | undefined) => {
  if (value === undefined) delete process.env[key]
  else process.env[key] = value
}

test("Rivet host decision context and legacy alias are exact, default-off and conflict-safe on every access", () => {
  const before = keys.map((key) => process.env[key])
  try {
    for (const experimental of [undefined, "", "1", "true"]) {
      set("ORCHESTRA_EXPERIMENTAL", experimental)
      for (const canonical of values) for (const legacy of values) {
        set("ORCHESTRA_RIVET_DECISION_CONTEXT", canonical)
        set("ORCHESTRA_FRONTIER", legacy)
        // A positive mode is allowed iff that exact value is supplied by at
        // least one flag and the other is either absent or byte-identical.
        const expected = (["shadow", "facts"] as const).find((mode) =>
          (canonical === mode && (legacy === undefined || legacy === mode)) ||
          (legacy === mode && (canonical === undefined || canonical === mode))) ?? "off"
        expect(rivetDecisionContext(canonical, legacy)).toBe(expected)
        expect(Flag.ORCHESTRA_RIVET_DECISION_CONTEXT).toBe(expected)
        expect(Flag.ORCHESTRA_FRONTIER).toBe(expected)
      }
    }
  } finally {
    keys.forEach((key, index) => set(key, before[index]))
  }
})
