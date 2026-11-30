// Run only against an independently qualified candidate and exact landing in the Linux Actions checkout.
// This gate binds the bounded SOL dependency, not the complete transitive dependency graph.
// bun modules/maestro/coordination/test/fixture/verify-sol-atlas-landing.ts PROJECT_ID CANDIDATE_COMMIT LANDED_COMMIT BASE_BLOB < native-atlas-read.json

import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { GitCli } from "@orchestra/core/git-cli"
import { Effect, Layer, Option, Schema } from "effect"
import { anchor, helper, hold, testAnchor, verifyAtlasClosure } from "./verify-sol-atlas-closure"

const GitOID = Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/))
const Expected = Schema.Struct({
  directory: Schema.NonEmptyString,
  projectID: Schema.NonEmptyString,
  candidateSource: GitOID,
  landedRevision: GitOID,
  baselineBlob: GitOID,
})

export const verifyAtlasLanding = Effect.fn("verifyAtlasLanding")(function* (
  git: GitCli.Interface,
  expected: Schema.Schema.Type<typeof Expected>,
  native: unknown,
) {
  if (Option.isNone(Schema.decodeUnknownOption(Expected)(expected))) return hold("invalid-landing-evidence")
  const run = (args: string[]) =>
    git
      .run(["--no-optional-locks", "--no-replace-objects", ...args], {
        cwd: expected.directory,
        extendEnv: false,
        env: {
          PATH: process.env.PATH ?? "/usr/bin:/bin",
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_TERMINAL_PROMPT: "0",
        },
      })
      .pipe(
        Effect.map((result) =>
          result.exitCode !== 0 || result.truncated || result.stderr.length ? undefined : result.text().trim(),
        ),
      )
  const revisions = [expected.candidateSource, expected.landedRevision]
  const commits = yield* Effect.forEach(revisions, (revision) => run(["cat-file", "-t", revision]))
  if (commits.some((type) => type !== "commit")) return hold("landing-commit-unavailable")
  const pair = (file: string) =>
    Effect.all([
      run(["rev-parse", "--verify", `${expected.candidateSource}:${file}`]),
      run(["rev-parse", "--verify", `${expected.landedRevision}:${file}`]),
    ])
  const blobs = yield* Effect.all({ source: pair(anchor), test: pair(testAnchor), helper: pair(helper) })
  const landedBlob = blobs.source[1]
  const qualifiedHelperBlob = blobs.helper[0]
  const landedHelperBlob = blobs.helper[1]
  if (
    !landedBlob ||
    !qualifiedHelperBlob ||
    !landedHelperBlob ||
    Object.values(blobs).some((pair) => pair.some((blob) => !blob || !Schema.is(GitOID)(blob)))
  )
    return hold("landing-blob-unavailable")
  const types = yield* Effect.forEach(Object.values(blobs).flat(), (blob) => run(["cat-file", "-t", blob ?? ""]))
  if (types.some((type) => type !== "blob")) return hold("landing-blob-unavailable")
  if (blobs.source[0] !== landedBlob) return hold("source-blob-is-not-qualified-blob")
  if (blobs.test[0] !== blobs.test[1]) return hold("test-blob-is-not-qualified-blob")
  if (qualifiedHelperBlob !== landedHelperBlob) return hold("helper-blob-is-not-qualified-blob")
  return verifyAtlasClosure(
    {
      projectID: expected.projectID,
      landedRevision: expected.landedRevision,
      baselineBlob: expected.baselineBlob,
      landedBlob,
      qualifiedHelperBlob,
      landedHelperBlob,
    },
    native,
  )
})

if (import.meta.main) {
  const [, , projectID = "", candidateSource = "", landedRevision = "", baselineBlob = ""] = Bun.argv
  const read = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(await Bun.stdin.text())
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const git = yield* GitCli.Service
      return yield* verifyAtlasLanding(
        git,
        {
          directory: process.cwd(),
          projectID,
          candidateSource,
          landedRevision,
          baselineBlob,
        },
        Option.getOrUndefined(read),
      )
    }).pipe(Effect.provide(AppNodeBuilder.build(GitCli.node) as Layer.Layer<GitCli.Service>)),
  )
  console.log(JSON.stringify(result))
  if (result.status === "HOLD") process.exitCode = 1
}
