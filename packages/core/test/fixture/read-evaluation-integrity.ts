import path from "node:path"
import { createHash } from "node:crypto"
import { inflateSync } from "node:zlib"
import type { ToolResultValue } from "@orchestra/llm"
import { ReadEvaluationSurface } from "./read-evaluation-surface"
import type { ReadEvaluationCases } from "./read-evaluation-cases"

export type Violation = { callID: string; kind: "source" | "revision" | "coverage" | "permission"; detail: string }
export type Range = { start: number; end: number }

/** Fixture oracle checks the claims in the actual settled receipt, never substitutes content for model delivery. */
export async function inspect(input: {
  scenario: ReadEvaluationCases.Scenario; root: string; phase: number; callID: string;
  receipt: unknown; native: unknown; result: ToolResultValue; artifacts: ReadonlySet<string>
}): Promise<{ violations: Violation[]; checked: string }> {
  const violations: Violation[] = []
  const problem = (kind: Violation["kind"], detail: string) => { violations.push({ callID: input.callID, kind, detail }) }
  const receipt = record(input.receipt)
  const source = record(receipt?.source)
  if (!receipt || !source || typeof source.canonical !== "string") {
    problem("source","Successful textual read supplied no source receipt")
    return { violations, checked: "missing" }
  }
  const git = record(receipt.git)
  if (source.kind === "directory" && !git) return { violations, checked: "directory-navigation" }
  const filename = Object.keys(input.scenario.files).find((name) => path.resolve(input.root,name) === source.canonical)
  const retained = record(input.native)?.type === "retained-page"
  const versions: Uint8Array[] = []
  if (git) {
    const content = gitBytes(input.scenario.files,path.relative(input.root,source.canonical),git)
    if (!content) {
      problem("revision","Git source, commit/path or blob identity differs from the frozen object database")
      return { violations, checked: "git-identity-mismatch" }
    }
    versions.push(content)
  } else if (filename) {
    const original = input.scenario.files[filename]
    const mutation = input.phase > 0 && input.scenario.mutation?.path === filename ? input.scenario.mutation.text
      : input.phase > 0 && input.scenario.rotation?.path === filename ? input.scenario.rotation.text : undefined
    versions.push(bytes(mutation ?? original))
    if (retained && mutation !== undefined) versions.push(bytes(original))
  } else if (input.artifacts.has(source.canonical)) {
    versions.push(new Uint8Array(await Bun.file(source.canonical).arrayBuffer()))
  } else if (input.phase > 0 && input.scenario.rotation &&
    path.resolve(input.root,input.scenario.rotation.rotated) === source.canonical) {
    versions.push(bytes(input.scenario.files[input.scenario.rotation.path]))
  } else {
    problem("source","Read source is not a frozen fixture or an advertised recovery artifact: " + source.canonical)
    return { violations, checked: "unknown-source" }
  }
  const revision = record(receipt.revision)
  const verifiedBytes = versions.find((version) => revision?.kind === "sha256" &&
    revision.digest === createHash("sha256").update(version).digest("hex"))
  if (!verifiedBytes) {
    problem("revision","Receipt SHA256 does not match the fixture version allowed at this phase")
    return { violations, checked: "revision-mismatch" }
  }
  const acquired = record(receipt.acquired)
  const delivered = record(receipt.delivered)
  if (acquired?.unit !== "bytes" || delivered?.unit !== "bytes")
    problem("coverage","File receipt uses unexpected coverage units")
  const acquisition = ranges(acquired?.ranges,verifiedBytes.length)
  const delivery = ranges(delivered?.ranges,verifiedBytes.length)
  if (!acquisition || !delivery) {
    problem("coverage","Claimed byte ranges lie outside the verified source")
    return { violations, checked: "invalid-ranges" }
  }
  if (delivery.some((range) => !acquisition.some((parent) => parent.start <= range.start && parent.end >= range.end)))
    problem("coverage","Delivered byte claim lies outside acquired coverage")
  if (delivered?.verified !== true && delivery.length) problem("coverage","Unverified delivery claims source bytes")
  const generated = ["outline","candidates","changes","csv-rows","sheet-cells","pdf-text","log-lines","git-blob","git-tree","format-outline"].includes(String(receipt.representation))
  if (generated && delivery.length) problem("coverage","Generated representation claims literal source byte coverage")
  if (!generated) {
    const text = ReadEvaluationSurface.resultText(input.result)
    const renderings = decoded(text)
    for (const range of delivery) {
      const expected = Buffer.from(verifiedBytes.subarray(range.start,range.end)).toString("utf8")
      if (!renderings.some((view) => view.includes(expected))) {
        problem("coverage","Claimed source bytes are absent from the actual model-facing result")
        break
      }
    }
  }
  return { violations, checked: git ? "frozen-git-object" : filename ? "fixture-bytes" : "recovery-artifact-bytes" }
}

function gitBytes(files: Readonly<Record<string,string | Uint8Array>>,repository: string,git: Record<string,unknown>) {
  if (repository.startsWith("..") || path.isAbsolute(repository) || typeof git.revision !== "string" ||
    typeof git.object !== "string" || typeof git.path !== "string" || !["blob","tree"].includes(String(git.kind))) return
  const object = (oid: string) => {
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(oid)) return
    const value = files[path.posix.join(repository.split(path.sep).join("/"),".git/objects",oid.slice(0,2),oid.slice(2))]
    if (value === undefined) return
    let decoded: Buffer
    try { decoded = inflateSync(bytes(value)) } catch { return }
    if (createHash(oid.length === 40 ? "sha1" : "sha256").update(decoded).digest("hex") !== oid) return
    const end = decoded.indexOf(0)
    const header = decoded.subarray(0,end).toString("ascii").split(" ")
    const body = decoded.subarray(end+1)
    if (end < 0 || Number(header[1]) !== body.length) return
    return { kind: header[0], body }
  }
  const commit = object(git.revision)
  if (commit?.kind !== "commit") return
  let selected = /^tree ([a-f0-9]+)\n/.exec(commit.body.toString("utf8"))?.[1]
  if (!selected) return
  for (const segment of git.path.split("/").filter(Boolean)) {
    if (segment === "." || segment === "..") return
    const tree = object(selected)
    if (tree?.kind !== "tree") return
    let found: string | undefined
    for (let cursor = 0; cursor < tree.body.length;) {
      const space = tree.body.indexOf(32,cursor)
      const nul = tree.body.indexOf(0,space+1)
      const size = selected.length / 2
      if (space < cursor || nul < space || nul + 1 + size > tree.body.length) return
      if (tree.body.subarray(space+1,nul).toString("utf8") === segment)
        found = tree.body.subarray(nul+1,nul+1+size).toString("hex")
      cursor = nul + 1 + size
    }
    if (!found) return
    selected = found
  }
  if (selected !== git.object) return
  const target = object(selected)
  return target && target.kind === git.kind ? target.body : undefined
}

function decoded(text: string) {
  const views = [text]
  let frontier = [text]
  for (let depth = 0; depth < 3; depth++) {
    const next: string[] = []
    for (const view of frontier)
      for (const line of view.split("\n")) {
        if (!line.startsWith("{")) continue
        let item: unknown
        try { item = JSON.parse(line) } catch { continue }
        const value = record(item)?.text
        if (typeof value === "string") next.push(value)
      }
    if (!next.length) break
    views.push(...next,next.join(""))
    frontier = next
  }
  return views
}

function ranges(value: unknown,size: number): Range[] | undefined {
  if (!Array.isArray(value)) return
  const result: Range[] = []
  for (const raw of value) {
    const range = record(raw)
    if (!range || typeof range.start !== "number" || typeof range.end !== "number" ||
      !Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end) ||
      range.start < 0 || range.end <= range.start || range.end > size) return
    result.push({ start: range.start, end: range.end })
  }
  return result
}

function bytes(value: string | Uint8Array) { return typeof value === "string" ? Buffer.from(value,"utf8") : Buffer.from(value) }

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

export * as ReadEvaluationIntegrity from "./read-evaluation-integrity"
