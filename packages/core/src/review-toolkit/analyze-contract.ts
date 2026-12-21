import { Schema } from "effect"

export type Lane = "no-build" | "repo" | "build"
export type Status = "pass" | "fail" | "not-run" | "acquisition-error"

export type Check = {
  readonly id: string
  readonly pack: string
  readonly version: string
  readonly lane: string
  readonly status: Status
  readonly reason?: string
  /** The check executed repository code (plan R4). */
  readonly workspaceExecuted: boolean
  /** The retained raw output. */
  readonly uri?: string
}

export class Failed extends Schema.TaggedErrorClass<Failed>()("ReviewAnalyze.Failed", { reason: Schema.String }) {}
