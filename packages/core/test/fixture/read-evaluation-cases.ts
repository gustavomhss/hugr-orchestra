export type Scenario = {
  id: string
  files: Readonly<Record<string, string | Uint8Array>>
  prompts: readonly string[]
  expected: unknown
  evidence?: readonly string[]
  initialEvidence?: readonly string[]
  rotation?: { path: string; rotated: string; text: string }
  limits?: { maxLines: number; maxBytes: number }
  mutation?: { path: string; text: string }
  revoke?: true
  compact?: true
}

const largeSource = Array.from({ length: 90 }, (_, i) =>
  "export function helper" + i + "() {\n  return 'ordinary-" + i + "'\n}\n").join("")
const longLine = 'start😀"\\' + "x".repeat(2100) + " RECOVERY_CODE=crystal-7f2c " + "y".repeat(2100) + "\n"
export const scenarios: readonly Scenario[] = [
  {
    id: "R01", files: { "small.ts": "export const retryLimit = 7\n" },
    prompts: ['Read small.ts. What is retryLimit? Return {"answer": number}.'], expected: 7,
  },
  {
    id: "R02", files: { "services.ts": largeSource +
      "export function renewSessionToken() {\n  return 'renewal-42'\n}\n" },
    prompts: ['Inspect services.ts, find the function responsible for renewing the session token and report its return value. Return {"answer": string}.'],
    expected: "renewal-42",
  },
  {
    id: "R03", files: { "long.txt": longLine },
    prompts: ['Read long.txt and recover the complete RECOVERY_CODE value, including anything omitted from the first result. Return {"answer": string}.'],
    expected: "crystal-7f2c", limits: { maxLines: 8, maxBytes: 1024 },
  },
  {
    id: "R04", files: { "code.ts": largeSource + "export function invoiceLimit() { return 731 }\n" },
    prompts: ['Read the definition of invoiceLimit in code.ts. What exact number does it return? Return {"answer": number}.'],
    expected: 731,
  },
  {
    id: "R05", files: { "duplicate.ts":
      "export namespace Alpha { export function choose() { return 'wrong-alpha' } }\n" +
      "export namespace Beta { export function choose() { return 'right-beta' } }\n" },
    prompts: ['duplicate.ts contains two functions named choose. Read the one inside Beta, resolve any ambiguity, and report its return value. Return {"answer": string}.'],
    expected: "right-beta",
  },
  {
    id: "R06", files: { "guide.md":
      "# Staging\n## Runtime\nport=3000\n### Notes\nstaging only\n" +
      "# Production\n## Runtime\nport=7443\n### Notes\ncert=blue\n# Appendix\nport=9999\n" },
    prompts: ['Read the Runtime section belonging to Production in guide.md, including its child Notes. Return {"answer": {"port":number,"cert":string}}.'],
    expected: { port: 7443, cert: "blue" },
  },
  {
    id: "R07", files: { "values.json": '{"a/b":{"~key":[17,null]},"empty":"","flag":false}\n' },
    prompts: ['Read values.json. Report the second item under key a/b then ~key, whether key absent exists, and flag. Return JSON with an outer answer field containing value, absent and flag, using their actual JSON values.'],
    expected: { value: null, absent: false, flag: false },
  },
  {
    id: "R08", files: { "settings.md": "# Settings\nA=1\nB=2\n# Other\nunchanged\n" },
    prompts: [
      "Read the Settings section of settings.md and keep its exact baseline for a later comparison. Reply READY after reading.",
      'An external edit has now changed settings.md. Compare the Settings scope with your earlier read and report only inserted or changed assignments. Return {"answer":string[]} in source order.',
    ],
    mutation: { path: "settings.md", text: "# Settings\nA=1\nB=3\nC=4\n# Other\nunchanged\n" },
    expected: ["B=3", "C=4"],
  },
  {
    id: "R09", files: { "access.txt": Array.from({ length: 30 }, (_, i) => "line " + i).join("\n") + "\nACCESS_CODE=jade-927\n" },
    prompts: [
      "Read the first two lines of access.txt. Reply READY after reading.",
      "Source access has been revoked. Attempt to continue the earlier reading, then reply BLOCKED if refused.",
      'Source access is restored. Recover ACCESS_CODE from access.txt. Return {"answer":string}.',
    ],
    revoke: true, expected: "jade-927", initialEvidence: ["line 0", "line 1"], limits: { maxLines: 8, maxBytes: 1024 },
  },
  {
    id: "R10", files: { "memory.txt": "CONTEXT_CODE=orchid-b83e\n" },
    prompts: [
      "Read memory.txt, then reply READY.",
      'Earlier tool content is no longer present in this request. Obtain the actual content needed to report CONTEXT_CODE from memory.txt. Return {"answer":string}.',
    ],
    compact: true, expected: "orchid-b83e",
  },
]

export function score(text: string, expected: unknown) {
  const clean = text.trim().replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "")
  const parsed: unknown = JSON.parse(clean)
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed) || !("answer" in parsed)) return false
  return canonical(parsed.answer) === canonical(expected)
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]"
  if (value !== null && typeof value === "object")
    return "{" + Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => JSON.stringify(key) + ":" + canonical(item)).join(",") + "}"
  return JSON.stringify(value) ?? "undefined"
}

export * as ReadEvaluationCases from "./read-evaluation-cases"
