export * as BoardSelector from "./selector"

import { Schema } from "effect"
import { ReadToolInput } from "@orchestra/schema/board"

const valid = Schema.is(ReadToolInput)

// Tool execution and Maestro's pre-call reservation must resolve the same identity.
// A summary, ambiguous selector or invalid read cannot establish a project stamp.
export function read(input: unknown) {
  if (!valid(input)) return
  if (input.card === undefined) {
    if (input.project === undefined) return
    return { project: input.project, issue: input.issue }
  }
  if (input.project !== undefined || input.issue !== undefined) return
  const [project, suffix] = input.card.split("-")
  const issue = Number(suffix)
  if (!Number.isSafeInteger(issue)) return
  return { project, issue }
}
