import { describe, expect, test } from "bun:test"
import { ReadSelection } from "../src/tool/read-selection"

function selected(text: string, selection: { heading: string } | { pointer: string }) {
  const result = ReadSelection.select(text, selection)
  if (result.kind !== "selected") throw new Error(JSON.stringify(result))
  return { ...result, content: text.slice(result.span.start, result.span.end) }
}

function listed(text: string, format: "markdown" | "json") {
  const result = ReadSelection.outline(text, format)
  if (result.kind !== "outline") throw new Error(JSON.stringify(result))
  return result.candidates
}

describe("ReadSelection Markdown source spans", () => {
  test("keeps original CRLF, Unicode and child sections, ending at the next peer", () => {
    const text = "\ufeff# Intro 🌕\r\npréface\r\n\r\n## API\r\nbody\r\n### Child\r\nnested\r\n## Next\r\nend\r\n"
    const result = selected(text, { heading: "API" })
    expect(result.content).toBe("## API\r\nbody\r\n### Child\r\nnested\r\n")
    expect(result.span).toEqual({ start: text.indexOf("## API"), end: text.indexOf("## Next") })
    expect(result.line).toBe(4)
    expect(selected(text, { heading: "Intro 🌕" }).content).toBe(text.slice(1))
    expect(listed(text, "markdown").map((entry) => entry.depth)).toEqual([1, 2, 3, 2])
  })

  test("uses Setext paragraphs and ignores code, HTML, quote and list-contained headings", () => {
    const text = [
      "# Top", "", "multi", "line", "====", "selected", "",
      "~~~markdown", "# Fenced", "Setext", "------", "~~~", "",
      "    # Indented", "", "<div>", "# HTML", "</div>", "",
      "> # Quoted", "", "- item", "  ## In list", "", "# End", "",
    ].join("\n")
    const names = listed(text, "markdown").map((entry) => entry.name)
    expect(names).toEqual(["Top", "multi\nline", "End"])
    expect(selected(text, { heading: "multi\nline" }).content).toBe(text.slice(text.indexOf("multi"), text.indexOf("# End")))
    for (const heading of ["Fenced", "Setext", "Indented", "HTML", "Quoted", "In list"]) {
      expect(ReadSelection.select(text, { heading })).toMatchObject({ kind: "error", reason: "missing" })
    }
  })

  test("duplicate titles remain distinct candidates, including child sections", () => {
    const text = "# Parent\n## Same\nfirst\n### Child\nchild\n## Same\nsecond\n# End\n"
    const result = ReadSelection.select(text, { heading: "Same" })
    expect(result.kind).toBe("ambiguous")
    if (result.kind !== "ambiguous") throw new Error("Expected ambiguity")
    expect(result.total).toBe(2)
    expect(result.candidates.map((entry) => text.slice(entry.span.start, entry.span.end)))
      .toEqual(["## Same\nfirst\n### Child\nchild\n", "## Same\nsecond\n"])
    expect(result.candidates.map((entry) => entry.line)).toEqual([2, 6])
  })

  test("maps CR-only lines and duplicate link definitions without substring matching", () => {
    const text = '[x]: /first\r[x]: /second\r\r## Target\rbody\r\r## Target\ragain\r'
    const result = ReadSelection.select(text, { heading: "Target" })
    if (result.kind !== "ambiguous") throw new Error(JSON.stringify(result))
    expect(result.candidates.map((entry) => entry.span.start)).toEqual([text.indexOf("## Target"), text.lastIndexOf("## Target")])
    expect(result.candidates.map((entry) => entry.line)).toEqual([4, 7])
    expect(text.slice(result.candidates[0]!.span.start, result.candidates[0]!.span.end)).toBe("## Target\rbody\r\r")
  })

  test("matches literal title text, including inline markup, with exact case", () => {
    const text = "  ### **API** \x60v2\x60 ###\nbody\n\n# Next\n"
    expect(selected(text, { heading: "**API** \x60v2\x60" }).content).toBe("  ### **API** \x60v2\x60 ###\nbody\n\n")
    for (const heading of ["API v2", "**api** \x60v2\x60", "api-v2"]) {
      expect(ReadSelection.select(text, { heading })).toMatchObject({ kind: "error", reason: "missing" })
    }
    expect(listed("paragraph\n\n#not-heading\n####### seven\n", "markdown")).toEqual([])
  })

  test("handles an empty heading and an unclosed code fence without inventing headings", () => {
    expect(selected("##\nbody\n", { heading: "" }).content).toBe("##\nbody\n")
    const text = "# Real\n\n" + "\x60\x60\x60" + "\n# Hidden\n"
    expect(listed(text, "markdown").map((entry) => entry.name)).toEqual(["Real"])
    expect(listed("", "markdown")).toEqual([])
  })

  test("bounds nested Markdown and outline size before claiming completeness", () => {
    expect(ReadSelection.outline(Array.from({ length: 1001 }, (_, index) => "# H" + index).join("\n"), "markdown"))
      .toMatchObject({ kind: "error", reason: "limit" })
    expect(ReadSelection.outline("> ".repeat(140) + "# Deep\n", "markdown"))
      .toMatchObject({ kind: "error", reason: "limit" })
    expect(ReadSelection.outline("# " + "x".repeat(1025), "markdown"))
      .toMatchObject({ kind: "error", reason: "limit" })
    expect(ReadSelection.outline("\n".repeat(100001), "markdown"))
      .toMatchObject({ kind: "error", reason: "limit" })
  })
})

describe("ReadSelection JSON Pointer source spans", () => {
  test("root and explicit null preserve the lexical source, excluding outer whitespace", () => {
    const text = '\ufeff \r\n{ "null": null, "emoji": "🌕", "number": 1e+03 }\r\n'
    expect(selected(text, { pointer: "" }).content).toBe('{ "null": null, "emoji": "🌕", "number": 1e+03 }')
    expect(selected(text, { pointer: "/null" }).content).toBe("null")
    expect(selected(text, { pointer: "/number" }).content).toBe("1e+03")
    expect(selected(text, { pointer: "/emoji" }).content).toBe('"🌕"')
    expect(selected(text, { pointer: "/null" }).line).toBe(2)
  })

  test("decodes RFC 6901 escapes in order and addresses empty and escaped keys", () => {
    const text = '{"":0,"a/b":{"~key":[10,{"~1":"yes"}]},"a\\\\b":true,"quote\\"":"ok"}'
    expect(selected(text, { pointer: "/" }).content).toBe("0")
    expect(selected(text, { pointer: "/a~1b/~0key/1/~01" }).content).toBe('"yes"')
    expect(selected(text, { pointer: "/a\\b" }).content).toBe("true")
    expect(selected(text, { pointer: '/quote"' }).content).toBe('"ok"')
    for (const pointer of ["missing-slash", "/a~", "/~2", "#/a"]) {
      expect(ReadSelection.select(text, { pointer })).toMatchObject({ kind: "error", reason: "invalid" })
    }
  })

  test("uses strict array indexes while preserving object numeric keys", () => {
    const text = '{"a":["zero","one"],"01":"object"}'
    expect(selected(text, { pointer: "/a/0" }).content).toBe('"zero"')
    expect(selected(text, { pointer: "/01" }).content).toBe('"object"')
    for (const pointer of ["/a/01", "/a/-", "/a/-1", "/a/1.0", "/a/+1"]) {
      expect(ReadSelection.select(text, { pointer })).toMatchObject({ kind: "error", reason: "invalid" })
    }
    for (const pointer of ["/a/2", "/a/999999999999999999999999", "/absent", "/a/0/child"]) {
      expect(ReadSelection.select(text, { pointer })).toMatchObject({ kind: "error", reason: "missing" })
    }
  })

  test("does not conflate a missing value, an empty string, false, zero or null", () => {
    const text = '{"empty":"","false":false,"zero":0,"null":null}'
    expect(["empty", "false", "zero", "null"].map((key) => selected(text, { pointer: "/" + key }).content))
      .toEqual(['""', "false", "0", "null"])
    expect(ReadSelection.select(text, { pointer: "/missing" })).toMatchObject({ kind: "error", reason: "missing" })
    expect(selected("null", { pointer: "" }).content).toBe("null")
  })

  test("reports duplicate member ambiguity at any traversal step, including escaped keys", () => {
    const text = '{"a":{"child":1},"\\u0061":{"child":2},"x":3}'
    for (const pointer of ["/a", "/a/child"]) {
      const result = ReadSelection.select(text, { pointer })
      if (result.kind !== "ambiguous") throw new Error(JSON.stringify(result))
      expect(result.total).toBe(2)
      expect(result.candidates.map((entry) => text.slice(entry.span.start, entry.span.end))).toEqual(['{"child":1}', '{"child":2}'])
      expect(result.candidates.every((entry) => entry.select === undefined)).toBe(true)
    }
    expect(selected(text, { pointer: "/x" }).content).toBe("3")
  })

  test("retains object whitespace, escaped string spelling and Unicode source coordinates", () => {
    const text = '{\r\n "pré🌕":0,\r\n "target" : { "literal" : "\\u0041\\n", "a": [ 1, 2 ] }\r\n}'
    const result = selected(text, { pointer: "/target" })
    expect(result.content).toBe('{ "literal" : "\\u0041\\n", "a": [ 1, 2 ] }')
    expect(result.span.start).toBe(text.indexOf('{ "literal"'))
    expect(result.line).toBe(3)
    expect(selected(text, { pointer: "/target/literal" }).content).toBe('"\\u0041\\n"')
  })

  test("rejects malformed JSON instead of selecting from a recovered parser tree", () => {
    for (const text of ['{"a":1,}', '{"a":1} garbage', '{"a":/*x*/1}', '{"a":"\\q"}', '{"a":01}', '{"a":1', '{"a":1}{}', "[}", "}".repeat(20) + "[".repeat(140) + "0" + "]".repeat(140), ""]) {
      expect(ReadSelection.select(text, { pointer: "/a" })).toMatchObject({ kind: "error", reason: "invalid" })
    }
  })

  test("outlines immediate root entries with reversible pointer spellings", () => {
    const text = '{"a/b":{"nested":1},"~key":null,"":false,"a/b":2}'
    const entries = listed(text, "json")
    expect(entries.map((entry) => entry.name)).toEqual(["/a~1b", "/~0key", "/", "/a~1b"])
    expect(entries.map((entry) => text.slice(entry.span.start, entry.span.end))).toEqual(['{"nested":1}', "null", "false", "2"])
    expect(listed("[true,false]", "json").map((entry) => entry.select)).toEqual([{ pointer: "/0" }, { pointer: "/1" }])
    expect(listed("{}", "json")).toEqual([])
    expect(listed("null", "json")[0]?.select).toEqual({ pointer: "" })
  })

  test("bounds JSON depth, token count, outline entries and source acquisition size", () => {
    expect(selected("[".repeat(128) + "0" + "]".repeat(128), { pointer: "" }).content.startsWith("[")).toBe(true)
    expect(ReadSelection.select("[".repeat(129) + "0" + "]".repeat(129), { pointer: "" }))
      .toMatchObject({ kind: "error", reason: "limit" })
    expect(ReadSelection.select("[" + Array.from({ length: 50_001 }, () => "0").join(",") + "]", { pointer: "" }))
      .toMatchObject({ kind: "error", reason: "limit" })
    expect(ReadSelection.outline("[" + Array.from({ length: 1001 }, () => "0").join(",") + "]", "json"))
      .toMatchObject({ kind: "error", reason: "limit" })
    expect(ReadSelection.select(" ".repeat(4 * 1024 * 1024) + "0", { pointer: "" }))
      .toMatchObject({ kind: "error", reason: "limit" })
  })
})
