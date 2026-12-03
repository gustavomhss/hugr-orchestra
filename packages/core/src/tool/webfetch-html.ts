import { Parser } from "htmlparser2"
import TurndownService from "turndown"
import type { Input } from "./webfetch-runtime"

type Format = (typeof Input.Type)["format"]

export const convert = (content: string, contentType: string, format: Format) => {
  if (!contentType.includes("text/html")) return content
  if (format === "markdown") return convertHTMLToMarkdown(content)
  if (format === "text") return extractTextFromHTML(content)
  return content
}


export function extractTextFromHTML(html: string) {
  let text = ""
  let skipDepth = 0
  const parser = new Parser({
    onopentag(name) {
      if (skipDepth > 0 || ["script", "style", "noscript", "iframe", "object", "embed"].includes(name)) skipDepth++
    },
    ontext(input) {
      if (skipDepth === 0) text += input
    },
    onclosetag() {
      if (skipDepth > 0) skipDepth--
    },
  })
  parser.write(html)
  parser.end()
  return text.trim()
}

export function convertHTMLToMarkdown(html: string) {
  assertHTMLNestingBounded(html)
  const turndown = new TurndownService({
    headingStyle: "atx",
    hr: "---",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    emDelimiter: "*",
  })
  turndown.remove(["script", "style", "meta", "link"])
  return turndown.turndown(html)
}

function assertHTMLNestingBounded(html: string) {
  let depth = 0
  const parser = new Parser({
    onopentag() {
      depth++
      if (depth > 512) throw new Error("HTML nesting exceeds conversion limit")
    },
    onclosetag() {
      depth--
    },
  })
  parser.write(html)
  parser.end()
}
