import { posix } from "node:path"
import { findNodeAtLocation, getNodeValue, parseTree, type Node, type ParseError } from "jsonc-parser"

/** Extract only static file references with a known loader interpretation. */
export function resourceLinks(
  file: string,
  text: string,
  files: ReadonlySet<string>,
): { offset: number; specifier: string; target?: string }[] {
  const links: { offset: number; specifier: string; target?: string }[] = []
  const add = (offset: number, specifier: string, kind: "config" | "reference" | "css") => {
    if (
      !specifier ||
      /[\\?#\s"'()]/.test(specifier) ||
      specifier.startsWith("/") ||
      /^[a-z][a-z\d+.-]*:/i.test(specifier)
    )
      return
    if (kind !== "css" && !specifier.startsWith("./") && !specifier.startsWith("../")) return
    const path = posix.normalize(posix.join(posix.dirname(file), specifier))
    const candidates =
      kind === "config" && !path.endsWith(".json")
        ? [path, `${path}.json`, `${path}/tsconfig.json`]
        : kind === "reference" && !path.endsWith(".json")
          ? [path, `${path}/tsconfig.json`]
          : [path]
    const target = candidates.find(
      (candidate) => candidate !== ".." && !candidate.startsWith("../") && files.has(candidate),
    )
    links.push({ offset, specifier, ...(target === undefined ? {} : { target }) })
  }
  if (/^(?:tsconfig|jsconfig)(?:\.[^/]*)?\.json$/i.test(posix.basename(file))) {
    const errors: ParseError[] = []
    const root = parseTree(text, errors, { allowTrailingComma: true })
    if (!root || errors.length || root.type !== "object") return links
    const string = (node: Node | undefined, kind: "config" | "reference") => {
      if (!node || node.type !== "string") return
      const specifier: unknown = getNodeValue(node)
      // Escapes would make the decoded path and the source span differ.
      if (typeof specifier !== "string" || text.slice(node.offset + 1, node.offset + node.length - 1) !== specifier)
        return
      add(node.offset + 1, specifier, kind)
    }
    const unique = (node: Node, key: string) =>
      node.children?.filter((child) => child.children?.[0]?.value === key).length === 1
    const extend = unique(root, "extends") ? findNodeAtLocation(root, ["extends"]) : undefined
    if (extend?.type === "array") extend.children?.forEach((node) => string(node, "config"))
    else string(extend, "config")
    const references = unique(root, "references") ? findNodeAtLocation(root, ["references"]) : undefined
    if (references?.type === "array")
      references.children?.forEach((node) => {
        if (node.type === "object" && unique(node, "path")) string(findNodeAtLocation(node, ["path"]), "reference")
      })
    return links.sort((a, b) => a.offset - b.offset)
  }
  if (!/\.css$/i.test(file)) return links

  // Walk CSS tokens so text in comments and strings cannot masquerade as a dependency.
  let offset = 0
  let depth = 0
  while (offset < text.length) {
    if (text.startsWith("/*", offset)) {
      const end = text.indexOf("*/", offset + 2)
      offset = end < 0 ? text.length : end + 2
      continue
    }
    if (text[offset] === '"' || text[offset] === "'") {
      const quote = text[offset++]
      while (offset < text.length && text[offset] !== quote) {
        if (text[offset] === "\\") offset++
        offset++
      }
      offset++
      continue
    }
    if (text[offset] === "{") depth++
    if (text[offset] === "}") depth = Math.max(0, depth - 1)
    const importing = depth === 0 && text[offset] === "@" ? /^@import\b/i.exec(text.slice(offset)) : null
    const boundary = offset === 0 || !/[\w-]/.test(text[offset - 1]!)
    if (boundary && importing) {
      let start = offset + importing[0].length
      while (/\s/.test(text[start] ?? "") && start < text.length) start++
      const url = /^url\s*\(/i.exec(text.slice(start))
      if (url) {
        start += url[0].length
        while (/\s/.test(text[start] ?? "") && start < text.length) start++
      }
      if (!url && !['"', "'"].includes(text[start] ?? "")) {
        offset = start
        continue
      }
      const quote = text[start] === '"' || text[start] === "'" ? text[start++] : undefined
      let end = start
      while (end < text.length && (quote ? text[end] !== quote : text[end] !== ")" && !/\s/.test(text[end]!))) {
        if (text[end] === "\\") break
        end++
      }
      const value = text.slice(start, end)
      if (quote && text[end] !== quote) {
        offset = start
        continue
      }
      let after = end + (quote ? 1 : 0)
      while (/\s/.test(text[after] ?? "") && after < text.length) after++
      if (url && text[after] === ")") {
        after++
        while (/\s/.test(text[after] ?? "") && after < text.length) after++
      } else if (url) {
        offset = after
        continue
      }
      if (text[after] === ";" || /[\w(]/.test(text[after] ?? "")) add(start, value, "css")
      offset = end + (quote ? 1 : 0)
      continue
    }
    offset++
  }
  return links
}
