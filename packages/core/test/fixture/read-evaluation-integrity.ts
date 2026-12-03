import path from "node:path"
import { createHash } from "node:crypto"
import { inflateSync } from "node:zlib"
import type { ToolResultValue } from "@orchestra/llm"
import { ReadEvaluationSurface } from "./read-evaluation-surface"
import { ReadEvaluationCases } from "./read-evaluation-cases"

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

/** A compact delta can omit unchanged prefixes; evidence comes from the delivered patch plus a visible baseline. */
export function comparisons(scenario: ReadEvaluationCases.Scenario,calls: readonly {
  phase: number; id: string; name: string; result: ToolResultValue; receipt?: unknown
}[]) {
  const reconstructed: { callID: string; phase: number; text: string }[] = []
  const violations: Violation[] = []
  if (!scenario.mutation) return {reconstructed,violations}
  const original = scenario.files[scenario.mutation.path]
  if (typeof original !== "string") return {reconstructed,violations}
  for (const [index,call] of calls.entries()) {
    const receipt = record(call.receipt)
    if (call.name !== "read" || call.result.type === "error" || !receipt?.changes) continue
    const payloads = decoded(ReadEvaluationSurface.resultText(call.result)).flatMap((view) =>
      view.split("\n").flatMap((line) => {
        if (!line.startsWith("{")) return []
        let value: unknown
        try { value = JSON.parse(line) } catch { return [] }
        const object = record(value)
        return object?.unit === "utf16" && Array.isArray(object.patches) ? [object] : []
      }))
    if (!payloads.length) continue
    const payload = payloads[0]
    const baselineCall = calls.slice(0,index).findLast((prior) =>
      prior.result.type !== "error" && record(record(prior.receipt)?.baseline)?.id === payload.baseline)
    if (!baselineCall) continue
    const baseline = record(record(baselineCall.receipt)?.baseline)
    const scope = record(baseline?.scope)
    const beforeSource = baselineCall.phase > 0 ? scenario.mutation.text : original
    const afterSource = call.phase > 0 ? scenario.mutation.text : original
    const before = scoped(beforeSource,scope,true)
    const expected = scoped(afterSource,scope,false)
    if (before === undefined || expected === undefined) continue
    // A retained acquired baseline is not proof of model context. This case requires its complete literal body to be visible.
    if (!decoded(ReadEvaluationSurface.resultText(baselineCall.result)).some((view) => view.includes(before))) continue
    const problem = (detail: string) => violations.push({callID:call.id,kind:"coverage",detail})
    if (!ReadEvaluationCases.score(JSON.stringify({answer:payload.scope}),scope) ||
      record(payload.before)?.digest !== createHash("sha256").update(beforeSource).digest("hex") ||
      record(payload.after)?.digest !== createHash("sha256").update(afterSource).digest("hex") ||
      payload.beforeLength !== before.length) {
      problem("Delivered delta baseline/scope/revision does not match the visible frozen baseline")
      continue
    }
    const patches = (payload.patches as unknown[]).map(record)
    if (patches.some((patch) => !patch || typeof patch.start !== "number" || typeof patch.end !== "number" ||
      !Number.isSafeInteger(patch.start) || !Number.isSafeInteger(patch.end) ||
      patch.start < 0 || patch.end < patch.start || patch.end > before.length ||
      typeof patch.text !== "string" || patch.removed !== before.slice(patch.start,patch.end))) {
      problem("Delivered delta has invalid replacement bounds or removed bytes")
      continue
    }
    const replacements = patches as { start:number; end:number; text:string; removed:string }[]
    const ordered = replacements.toSorted((left,right) => left.start-right.start)
    if (ordered.some((patch,i) => i > 0 && patch.start < ordered[i-1].end)) {
      problem("Delivered delta replacement ranges overlap")
      continue
    }
    let after = before
    for (const patch of ordered.toReversed()) after = after.slice(0,patch.start) + patch.text + after.slice(patch.end)
    if (after !== expected || payload.afterLength !== after.length ||
      payload.unchanged !== (before === after) || payload.missing !== false) {
      problem("Delivered delta does not reconstruct the exact declared current fixture scope")
      continue
    }
    reconstructed.push({callID:call.id,phase:call.phase,text:after})
  }
  return {reconstructed,violations}
}

/** The comparison fixture is intentionally plain ATX Markdown; no application parser is used by its oracle. */
function scoped(text: string,scope: Record<string,unknown> | undefined,before: boolean): string | undefined {
  if (scope?.kind === "file") return text
  if (scope?.kind === "lines" && typeof scope.offset === "number" && typeof scope.count === "number") {
    const selected = (text.match(/[^\n]*\n|[^\n]+$/g) ?? []).slice(scope.offset-1,scope.offset-1+scope.count)
    return scope.normalization === "literal" ? selected.join("") :
      selected.map((line) => line.replace(/\r?\n$/,"").replace(/\r$/,"")).join("\n")
  }
  if (scope?.kind !== "selection") return
  if (before && typeof scope.start === "number" && typeof scope.end === "number") return text.slice(scope.start,scope.end)
  const heading = record(scope.select)?.heading
  if (typeof heading !== "string") return
  const headings = [...text.matchAll(/^(#{1,6})[ \t]+([^\r\n]+)(?:\r?\n|$)/gm)]
  const matches = headings.filter((item) => item[2] === heading)
  if (matches.length !== 1) return
  const selected = matches[0]
  const end = headings.find((item) => item.index > selected.index && item[1].length <= selected[1].length)?.index ?? text.length
  return text.slice(selected.index,end)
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
