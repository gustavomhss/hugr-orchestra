import { expect, test } from "bun:test"
import type { Diagnostic as VSCodeDiagnostic } from "vscode-languageserver-types"
import { Diagnostic } from "../src/lsp/diagnostic"

const range = { start: { line: 2, character: 4 }, end: { line: 2, character: 5 } }

test("pretty preserves the exact text of string, markdown and plaintext diagnostic messages", () => {
  const messages: VSCodeDiagnostic["message"][] = [
    "plain\nsecond line",
    { kind: "markdown", value: "**marked**\n`code`" },
    { kind: "plaintext", value: "literal **text**\nsecond line" },
    { kind: "plaintext", value: "" },
  ]
  const expected = ["plain\nsecond line", "**marked**\n`code`", "literal **text**\nsecond line", ""]
  for (const [index, message] of messages.entries()) {
    const diagnostic: VSCodeDiagnostic = { range, severity: 2, message }
    expect(Diagnostic.pretty(diagnostic)).toBe(`WARN [3:5] ${expected[index]}`)
  }
})

test("report retains multiline markup as text and includes only errors", () => {
  const issues: VSCodeDiagnostic[] = [
    { range, severity: 1, message: { kind: "markdown", value: "**error**\nsecond line" } },
    { range, severity: 2, message: { kind: "plaintext", value: "warning" } },
    { range, severity: 1, message: "legacy error" },
  ]
  expect(Diagnostic.report("a.ts", issues)).toBe(
    '<diagnostics file="a.ts">\nERROR [3:5] **error**\nsecond line\nERROR [3:5] legacy error\n</diagnostics>',
  )
})
