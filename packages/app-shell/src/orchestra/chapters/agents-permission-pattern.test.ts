import { describe, expect, test } from "bun:test"
import { Wildcard } from "@orchestra/core/util/wildcard"
import { permissionPatternMatches, permissionPatternsOverlap } from "./agents-permission-pattern"

const filePath =
  process.platform === "win32" ? "C:\\repo\\.orchestra\\agent\\review.md" : "/repo/.orchestra/agent/review.md"

describe("Agent permission patterns", () => {
  test("intersects families without treating either glob as a literal tool name", () => {
    const examples: [string, string, string | undefined][] = [
      ["docs_*", "*_search", "docs_search"],
      ["docs_*", "other_*", undefined],
      ["ab*", "*bc", "abc"],
      ["a?", "a", undefined],
      ["*", "", ""],
      ["?", "", undefined],
      ["??", "😀", "😀"],
      ["?", "😀", undefined],
      ["a*b", "a*c", undefined],
      ["a?c", "ab?", "abc"],
      ["literal:docs_*", "docs_search", undefined],
      ["literal:docs_*", "docs_?", "docs_*"],
      ["literal:a\\b", "a/b", "a\\b"],
      ["literal:a\\b", "literal:a/b", undefined],
      ["bash *", "bash", "bash"],
      ["literal:bash *", "bash", undefined],
    ]
    for (const [left, right, witness] of examples) {
      expect(permissionPatternsOverlap(left, right, filePath)).toBe(witness !== undefined)
      expect(permissionPatternsOverlap(right, left, filePath)).toBe(witness !== undefined)
      if (witness === undefined) continue
      // Check each concrete witness with the runtime implementation, not another test matcher.
      expect(Wildcard.match(witness, left)).toBe(true)
      expect(Wildcard.match(witness, right)).toBe(true)
    }
  })

  test("concrete tools follow the runtime's question marks, literal prefix, slashes and bare command rule", () => {
    for (const pattern of ["b?sh", "b*", "literal:b?sh", "literal:bash", "docs\\*", "bash *", "?", "*", "BASH"]) {
      for (const tool of ["bash", "b?sh", "docs/read", "docs\\read", "bash git", "", "\n", "😀"]) {
        expect(permissionPatternMatches(pattern, tool, filePath)).toBe(Wildcard.match(tool, pattern))
      }
    }
  })

  test("uses the server path for Windows folding while literal patterns stay case sensitive", () => {
    for (const filePath of ["C:\\repo\\.orchestra\\agent\\review.md", "\\\\host\\share\\agent\\review.md"]) {
      expect(permissionPatternsOverlap("bash", "B?SH", filePath)).toBe(true)
      expect(permissionPatternsOverlap("literal:bash", "B?SH", filePath)).toBe(true)
      expect(permissionPatternsOverlap("literal:bash", "literal:BASH", filePath)).toBe(false)
      expect(permissionPatternsOverlap("ß", "SS", filePath)).toBe(false)
    }
    expect(permissionPatternsOverlap("bash", "B?SH", "/repo/agent/review.md")).toBe(false)
    expect(permissionPatternsOverlap("bash", "B?SH", "/repo/C:/agent/review.md")).toBe(false)
  })
})
