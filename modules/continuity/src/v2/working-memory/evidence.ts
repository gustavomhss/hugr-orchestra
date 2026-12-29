import { IDENTITY_ARGS, type ExactField, type ExactLocation, type Fields, type Item, type SourceRef, type SourceWitness, type WorkingMemoryArtifact } from "./types"
import { canonical, canonicalEqual, integer, keys, record, require, safeLiteral, safeText } from "./protocol"
import { boundarySource, evidenceSource, ownerSource, questionPair, resolveRef, sourceRef, type Context } from "./witness"

export const guarded = (item: Pick<Item, "section" | "fields">) => item.section === "objective" || item.section === "rules" ||
  item.section === "decisions" && (item.fields.by === "user" || item.fields.by === "agreed")
export const protectedItem = (item: Item) => guarded(item) || item.section === "values"
/** Rules and owner decisions require an explicit, checkpoint-bound retirement.
 * Objective and other protected evidence retain their existing contract. */
export const directedRetirement = (item: Item) => guarded(item) && item.section !== "objective"
export const retirementKey = (prior: WorkingMemoryArtifact) => Buffer.from(prior.seal, "hex").toString("base64url")
export const retirementAction = (prior: WorkingMemoryArtifact, id: string) => `Retire ${id} ${retirementKey(prior)}`
export function retirementQuestion(prior: WorkingMemoryArtifact, item: Item) {
  return {
    header: "Rivet",
    question: `${retirementAction(prior, item.id)}? ${item.fields.quote}`,
    options: [{ label: `Retire ${item.id}`, description: "Retire" }, { label: `Keep ${item.id}`, description: "Keep" }],
    multiple: false,
  }
}
/** A direct owner message must be the entire explicit action, not a sentence
 * extracted from unrelated prose. A native answer must instead match the
 * exact displayed single-choice question and its physically linked tool. The
 * prior seal binds the session, owner, checkpoint and current protected item. */
export function requireDirectedRetirement(prior: WorkingMemoryArtifact, item: Item, location: ExactLocation, context: Context) {
  const source = resolveRef(location.source, context)
  require(ownerSource(source, context.host.ownerKind), "protected-item")
  const prompt = retirementQuestion(prior, item)
  // Omitting multiple is the QuestionV2 single-choice default; no other
  // option, description, question or purported selection may stand in.
  const { multiple, ...defaultSingle } = prompt
  const expected = [canonical({ questions: [prompt] }), canonical({ questions: [defaultSingle] })]
  const matchesQuestion = (answer: SourceWitness) => {
    if (answer.kind !== "answer" || !ownerSource(answer, context.host.ownerKind)) return false
    const companion = context.witnesses.get(answer.answerOf!)
    return companion && questionPair(companion, answer) && companion.payloads?.length === 1 && expected.includes(companion.payloads[0])
  }
  require(source.kind === "answer" ? source.text === `Retire ${item.id}` && matchesQuestion(source) :
    source.text === retirementAction(prior, item.id), "protected-item")
  // A later exact directed Keep (including another question in the same
  // physical step) defeats the selected confirmation. Unrelated prose is
  // not interpreted as either approval or denial.
  require(!context.covered.some((answer) => answer.seq >= source.seq && answer.text === `Keep ${item.id}` && matchesQuestion(answer)), "protected-item")
}

function candidates(source: SourceWitness, field: ExactField, context: Context): { field: ExactLocation["field"]; text: string }[] {
  if (field === "quote") return ownerSource(source, context.host.ownerKind) ? [{ field: "text", text: source.text! }] : []
  if (source.kind !== "tool") return field === "value" && ownerSource(source, context.host.ownerKind) ? [{ field: "text", text: source.text! }] : []
  const results = source.status === "completed" ? [{ field: "output" as const, text: source.output! }] : [{ field: "error" as const, text: source.error! }]
  return field === "error" ? results : [...IDENTITY_ARGS.flatMap((key) => {
    const value = source.identity?.[key]
    return typeof value === "string" ? [{ field: key, text: value }] : []
  }), ...results]
}
/** Full sentence boundaries expose a dropped negation. No case/Unicode/whitespace rewriting. */
const lineBreak = (char: string) => /[\r\n\u2028\u2029]/u.test(char)
const space = (char: string) => /\s/u.test(char)
const sentenceEnd = (text: string, index: number) => lineBreak(text[index]) ||
  /[.!?]/u.test(text[index]) && (index === text.length - 1 || space(text[index + 1]))
/** Inspect only the sentence surrounding an actual match. No source-sized sentence table or
 * oversized substring. The existing 8192 UTF-8 byte field bound implies at most 8192 UTF-16 units. */
function sentenceAt(text: string, start: number, end: number): [number, number] {
  let from: number | undefined
  for (let index = start - 1; index >= 0 && !sentenceEnd(text, index); index--) {
    if (!space(text[index])) {
      from = index
      require(end - from <= 8192, "limit-exceeded")
    }
  }
  let to = start
  for (let index = start; index < text.length && !lineBreak(text[index]); index++) {
    if (!space(text[index])) {
      from ??= index
      to = index + 1
      require(to - from <= 8192, "limit-exceeded")
    }
    if (sentenceEnd(text, index)) break
  }
  require(from !== undefined && from <= start && end <= to, "invalid-evidence")
  return [from, to]
}
type Located = { text: string; location: ExactLocation }
/** Old exact literals come only from prior active displayed fields, not retained raw bodies.
 * A quote may expand a fragment only to its already-displayed whole quote. */
export function displayedExact(items: readonly Item[], field: ExactField, needle: string): Located[] {
  return items.flatMap((item) => Object.entries(item.exact).flatMap(([name, location]) => {
    const text = item.fields[name]
    return location && typeof text === "string" &&
      (field === "quote" ? name === "quote" && text.includes(needle) : text === needle) ? [{ text, location }] : []
  }))
}
/** Quote uniqueness means one complete eligible source sentence, not one repeated word within it.
 * A repeated exact error/value uses the first canonical source/field/offset, without ambiguity.
 * When a prior cutoff is supplied, only new spans or exact already-displayed anchors are eligible. */
export function locate(field: ExactField, needle: string, cited: readonly SourceRef[], context: Context, after: number | null = null,
  displayed: readonly Located[] = []): Located {
  let found: Located | undefined
  for (const ref of cited) {
    const source = resolveRef(ref, context)
    const old = after !== null && source.seq <= after
    for (const candidate of candidates(source, field, context)) {
      if (old) {
        // Do not search retained raw text for old guessed literals; permit the exact stored span only.
        const eligible = displayed.filter((entry) => canonicalEqual(entry.location.source, ref) && entry.location.field === candidate.field)
          .sort((left, right) => left.location.start - right.location.start || left.location.end - right.location.end)
        for (const entry of eligible) {
          validateExact(field, entry.text, entry.location, context, cited)
          if (field !== "quote") return entry
          require(!found || canonicalEqual(found.location, entry.location), "invalid-evidence")
          found = entry
        }
        continue
      }
      let index = candidate.text.indexOf(needle)
      while (index >= 0) {
        const [start, end] = field === "quote" ? sentenceAt(candidate.text, index, index + needle.length) : [index, index + needle.length]
        const text = candidate.text.slice(start, end)
        require(safeLiteral(text, field === "error"), "invalid-evidence")
        const location = { source: sourceRef(source), field: candidate.field, start, end }
        if (field !== "quote") return { text, location }
        require(!found || canonicalEqual(found.location, location), "invalid-evidence")
        found = { text, location }
        // All starts through end-needle.length would be in this already verified sentence.
        // Still inspect potential cross-boundary and later matches, without repeated scans of one sentence.
        index = candidate.text.indexOf(needle, Math.max(index + 1, end - needle.length + 1))
      }
    }
  }
  require(found, "invalid-evidence")
  return found
}
export function validateExact(field: ExactField, text: string, location: ExactLocation, context: Context, refs: readonly SourceRef[]) {
  require(record(location) && keys(location, ["source", "field", "start", "end"]) && integer(location.start) && integer(location.end) &&
    location.end > location.start && refs.some((ref) => canonicalEqual(ref, location.source)), "invalid-evidence")
  const source = resolveRef(location.source, context)
  const candidate = candidates(source, field, context).find((value) => value.field === location.field)
  require(candidate && safeLiteral(text, field === "error") && location.end - location.start === text.length &&
    location.end <= candidate.text.length && candidate.text.slice(location.start, location.end) === text, "invalid-evidence")
  if (field === "quote") {
    const [from, to] = sentenceAt(candidate.text, location.start, location.end)
    require(from === location.start && to === location.end, "invalid-evidence")
  }
}
/** Guarded items and retirement receipts cannot have accumulated mutable citations. Their complete
 * stored owner sentence must still uniquely locate to the same canonical witness, even on a reseal. */
export function validateGuardedQuote(text: string, location: ExactLocation, context: Context, refs: readonly SourceRef[], after: number | null = null) {
  validateExact("quote", text, location, context, refs)
  const selected = locate("quote", text, refs, context, after)
  require(selected.text === text && canonicalEqual(selected.location, location), "invalid-evidence")
}
export function checkMeaningShape(section: Item["section"], fields: Fields, src: readonly SourceRef[], context: Context) {
  if (guarded({ section, fields })) require(src.some((ref) => ownerSource(resolveRef(ref, context), context.host.ownerKind)), "invalid-evidence")
  if (section === "decisions" && guarded({ section, fields })) require(typeof fields.quote === "string", "invalid-evidence")
  if (section === "findings" && fields.status === "hypothesis") require(safeText(fields.check), "invalid-shape")
  if (section === "plan" && fields.status === "done") require(safeText(fields.detail), "invalid-shape")
  if (section === "findings" && fields.status === "confirmed" || section === "plan" && fields.status === "done")
    require(src.some((ref) => evidenceSource(ref, context)), "invalid-evidence")
}
/** A current item cannot be confirmed/done by referencing old evidence on an unrelated update. */
export function checkNewEvidence(section: Item["section"], fields: Fields, refs: readonly SourceRef[], after: number | null, context: Context) {
  if (section === "findings" && fields.status === "confirmed" || section === "plan" && fields.status === "done")
    require(refs.some((ref) => (after === null || ref.seq > after) && evidenceSource(ref, context)), "invalid-evidence")
}
export function checkNow(doing: string, next: string, refs: readonly SourceRef[], context: Context) {
  require(safeText(doing) && safeText(next) && refs.some((ref) => boundarySource(ref, context.host.boundary)), "invalid-now")
}
