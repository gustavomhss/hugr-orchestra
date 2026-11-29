import { createHash } from "node:crypto"
import { Effect, Option, Schema } from "effect"
import type { Board } from "@orchestra/schema/board"
import type { BoardCi } from "./ci"
import { global } from "./queue-lanes"
import { affected, AUTHOR } from "./queue-shared"
import { gitRunner, RefusedError } from "./shared"

export type Plan = { readonly baseSha: string; readonly planSha: string; readonly required: ReadonlyArray<string> }

const Manifest = Schema.Struct({
  name: Schema.optional(Schema.String),
  scripts: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  workspaces: Schema.optional(Schema.Union([
    Schema.Array(Schema.String),
    Schema.Struct({ packages: Schema.Array(Schema.String) }),
  ])),
})
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Manifest))

/** Derive the obligations from the exact tree, including uncommitted changes, and the base-owned contract. */
export const plan = Effect.fnUntraced(function* (
  deps: Pick<BoardCi.Deps, "proc" | "env" | "affected">,
  directory: string,
  tree: string,
  parent: string,
  terms: BoardCi.Contract,
) {
  if (terms.scoped.tests === null) return undefined
  const git = gitRunner(deps.proc, deps.env)
  const merged = yield* git(directory, ["merge-base", parent, `origin/${terms.base}`])
  const baseSha = merged.code === 0 ? merged.out : (yield* git(directory, ["merge-base", parent, terms.base])).out
  if (!baseSha) return yield* new RefusedError({ message: "Could not determine the scoped CI base; no coverage is assumed." })
  const to = yield* git(directory, [...AUTHOR, "commit-tree", tree, "-p", parent, "-m", "ci_run scope"])
  if (to.code !== 0) return yield* new RefusedError({ message: `Could not plan scoped CI: ${to.err}` })
  const names = yield* Effect.gen(function* () {
    if (!terms.scoped.tests?.includes("{package}")) return ["repository"]
    const changed = yield* git(directory, ["diff", "--name-only", baseSha, to.out])
    if (changed.code !== 0) return undefined
    if (!terms.lanes || !global(changed.out.split("\n").filter(Boolean), terms.lanes.global))
      return (yield* affected(deps, directory, baseSha, to.out))?.filter((name) => name !== "//")

    // A global path invalidates every testable workspace, even when turbo reports only its root node.
    const root = Option.getOrUndefined(decode((yield* git(directory, ["show", `${to.out}:package.json`])).out))
    if (!root?.workspaces) return undefined
    const patterns = ("packages" in root.workspaces ? root.workspaces.packages : root.workspaces)
      .map((pattern) => new Bun.Glob(`${pattern.replace(/\/$/, "")}/package.json`))
    const listed = yield* git(directory, ["ls-tree", "-r", "--name-only", to.out])
    if (listed.code !== 0) return undefined
    const manifests = yield* Effect.forEach(
      listed.out.split("\n").filter((file) => patterns.some((pattern) => pattern.match(file))),
      (file) => git(directory, ["show", `${to.out}:${file}`]).pipe(Effect.map((result) => Option.getOrUndefined(decode(result.out)))),
    )
    if (manifests.length === 0 || manifests.some((manifest) => !manifest?.name)) return undefined
    return manifests.flatMap((manifest) => manifest?.name && manifest.scripts?.test ? [manifest.name] : [])
  })
  if (names === undefined)
    return yield* new RefusedError({ message: "The contract's scoped.tests needs a verified affected-package plan, and turbo could not tell which packages it changes." })
  const required = [...new Set(names)].sort()
  const planSha = createHash("sha256").update(JSON.stringify({ baseSha, tree, tests: terms.scoped.tests, required })).digest("hex")
  return { baseSha, planSha, required } satisfies Plan
})

export function selected(plan: Plan, input: string | undefined, ref: string) {
  if (plan.required.length === 0) return Effect.succeed(null)
  if (!input)
    return Effect.fail(new RefusedError({ message: `The contract's scoped.tests needs \`package\` for ${ref}: it changes ${plan.required.join(", ")}.` }))
  const names = plan.required.filter((name) => name === input || name.split("/").at(-1) === input)
  if (names.length !== 1)
    return Effect.fail(new RefusedError({ message: `Package ${input} does not identify one required CI obligation for ${ref}: ${plan.required.join(", ")}.` }))
  return Effect.succeed(names[0]!)
}

export function receipt(plan: Plan, name: string | null, files: ReadonlyArray<string>): Board.CheckReceipt {
  return { kind: "scoped", ...plan, package: name, files: [...files] }
}
