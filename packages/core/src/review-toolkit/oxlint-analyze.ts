export * as ReviewOxlintAnalyze from "./oxlint-analyze"

import { Effect } from "effect"
import { Probe } from "../research-toolkit/probe/types"
import { ReviewSarif } from "./sarif"
import { ReviewPackOxlint } from "./packs/oxlint"
import type { ReviewAnalyze } from "./analyze"
import { Failed } from "./analyze-contract"
import { ReviewEngagementEvidence } from "./engagement-evidence"

/** Native lint runs only against a host-owned projection, never the copied repository's project/config. */
export const run = Effect.fnUntraced(function* (
  pack: ReviewAnalyze.Pack,
  context: ReviewAnalyze.RunContext,
  hooks: ReviewAnalyze.OxlintHooks,
) {
  if (pack.output.format !== "sarif" || pack.template !== ReviewPackOxlint.templateId)
    return hooks.only(hooks.check(pack, "not-run", `template unknown: ${pack.template}`))
  const selection = hooks.drops(context.catalog, pack.id, ReviewPackOxlint.RULES)
  if (selection.status !== "ok") return hooks.only(hooks.check(pack, "not-run", selection.reason))
  const located = yield* ReviewPackOxlint.locate()
  if ("absent" in located) return hooks.only(hooks.check(pack, "not-run", located.absent))
  const scan = (copied: ReviewAnalyze.Copy, side: "head" | "base") => Effect.scoped(Effect.gen(function* () {
    if ("failed" in copied) return { status: "not-run" as const, reason: copied.failed }
    const snapshot = copied.snapshot
    const selected = yield* Effect.tryPromise({
      try: () => hooks.select(snapshot.root, context.input, side),
      catch: (error) => error,
    }).pipe(Effect.uninterruptible, Effect.catch((error) => Effect.succeed({ refused: hooks.unavailable(error) })))
    if ("refused" in selected) return { status: "not-run" as const, reason: selected.refused }
    if (!selected.files.length) {
      if (side === "head") return { status: "not-run" as const, reason: "no-input" }
      const uri = yield* context.write("raw/oxlint-base.sarif", JSON.stringify({ invoked: false, reason: "no-eligible-source-input" }))
      return { status: "ok" as const, results: [], uri, emptyBase: true as const }
    }
    const staging = yield* hooks.stage(snapshot.scratch)
    if (typeof staging !== "string") return staging
    const projected = yield* ReviewPackOxlint.prepare({ root: snapshot.root, files: selected.files, scratch: staging, excluded: selection.dropped }).pipe(
      Effect.catch((error) => Effect.succeed({ status: "not-run" as const, reason: hooks.unavailable(error) })),
    )
    if (projected.status !== "ok") return { status: "not-run" as const, reason: projected.reason }
    const built = ReviewPackOxlint.argv(located.executable, projected)
    if (built.status !== "ok") return { status: "not-run" as const, reason: built.reason }
    const evidence = context.input.evidence
    const prepared = evidence ? yield* ReviewEngagementEvidence.prepare({
      evidence, projected, executable: located.executable, argv: built.argv, side, timeoutMs: hooks.scanMs,
    }) : undefined
    if (prepared && prepared.status !== "ok") return prepared
    if (evidence && prepared) {
      yield* evidence.observe(prepared.event)
      if (!(yield* ReviewEngagementEvidence.stable(prepared)))
        return { status: "not-run" as const, reason: ReviewEngagementEvidence.MISMATCH }
    }
    const pathMap = yield* context.write(`raw/oxlint-${side}-paths.json`, prepared?.pathMap ?? JSON.stringify({
      version: "oxlint-projection-v1", paths: projected.paths,
    }))
    const ran = yield* hooks.confine({
      argv: built.argv, cwd: projected.root, write: [], env: ReviewPackOxlint.environment(projected.root),
      timeoutMs: hooks.scanMs, maxBytes: Probe.Limits.outputBytes,
      ...(prepared ? { acquire: false, beforeLaunch: ReviewEngagementEvidence.stable(prepared) } : {}),
    })
    if ("denied" in ran) return { status: "not-run" as const, reason: ran.denied }
    // A changed input/runtime around an actual child cannot be bound to the earlier preparation.
    if (prepared && !(yield* ReviewEngagementEvidence.stable(prepared)))
      return yield* new Failed({ reason: ReviewEngagementEvidence.MISMATCH })
    const uri = yield* context.write(`raw/oxlint-${side}.sarif`, ran.outcome.stdout.data)
    if (evidence && prepared) yield* evidence.observe({
      phase: "outcome", analysisID: evidence.analysisID, invocationID: prepared.event.invocationID,
      side, outcome: ran.outcome, stdoutURI: uri, pathMapURI: pathMap,
    })
    const settled = ReviewPackOxlint.settle(ran.outcome, { root: projected.root, paths: projected.paths, rules: projected.rules })
    if (settled.status !== "ok") return { status: settled.status, reason: `${settled.reason}; path map: ${pathMap}`, uri }
    return { status: "ok" as const, results: settled.results, uri, pathMap }
  }))
  const head = yield* scan(yield* context.head, "head")
  if (head.status !== "ok") return hooks.only(hooks.check(pack, head.status, head.reason, "uri" in head ? head.uri : undefined))
  const base = yield* scan(yield* context.base, "base")
  if (base.status !== "ok") return hooks.only(hooks.check(pack, base.status, `base: ${base.reason}`, "uri" in base ? base.uri : undefined))
  const lookup = hooks.lookup(context.catalog)
  const onChanged = (file: string, line: number, endLine?: number) =>
    (context.input.changed[file] ?? []).some((range) => line <= range.end && (endLine ?? line) >= range.start)
  const coverage = [
    "pathMap" in head ? `head path map: ${head.pathMap}` : undefined,
    "pathMap" in base ? `base path map: ${base.pathMap}` : undefined,
    "emptyBase" in base ? "base: no eligible source input; no base scanner invocation" : undefined,
  ].filter((entry) => entry !== undefined).join("; ")
  const headPage = ReviewSarif.bind(head.results, lookup, onChanged)
  if ("failed" in headPage) return hooks.only(hooks.check(pack, "acquisition-error", headPage.failed, head.uri))
  const basePage = ReviewSarif.bind(base.results, lookup)
  if ("failed" in basePage) return hooks.only(hooks.check(pack, "acquisition-error", `base: ${basePage.failed}`, "uri" in base ? base.uri : undefined))
  return {
    checks: [hooks.check(pack, head.results.length ? "fail" : "pass", coverage, head.uri)],
    head: headPage.items,
    base: basePage.items,
  } satisfies ReviewAnalyze.Outcome
})
